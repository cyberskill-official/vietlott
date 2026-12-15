-- Migration: Security, Privacy & Hardening (2026-12-15)
-- Safe to run standalone in Supabase SQL Editor or CI (100% idempotent).
-- 1. Drop exposed vietlott_admin_owners view (auth_users_exposed / security_definer_view) and replace with
--    service_role-only RPC vietlott_get_admin_owners() requiring u.email_confirmed_at IS NOT NULL.
-- 2. Move crawl alert dedup history (owner UUIDs, winning ticket IDs, claim state) out of public vietlott_sync_runs
--    into private service_role-only table public.vietlott_alert_log and scrub existing summary->'alerts'.
-- 3. Add service_role-only crawl lock (vietlott_crawl_lock + acquire/release RPCs) and atomic sync_runs patch RPC.
-- 4. Add domain CHECK constraints (tickets, settings, push) and owner-suffix ticket ID policy against ID squatting.
-- 5. Fix mutable search_path on helper SQL functions, revoke superfluous anon/client EXECUTE, and index FK owner columns.

-- 1. Replace exposed view with service_role-only RPC requiring confirmed Auth email
drop view if exists public.vietlott_admin_owners;

create or replace function public.vietlott_get_admin_owners()
returns table (owner uuid, email text)
language sql stable security definer set search_path = ''
as $$
  select u.id as owner, coalesce(u.email, m.email)::text as email
  from public.vietlott_members m
  left join auth.users u
    on lower(u.email) = lower(m.email)
   and u.email_confirmed_at is not null
$$;

revoke all on function public.vietlott_get_admin_owners() from public, anon, authenticated;
grant execute on function public.vietlott_get_admin_owners() to service_role;

-- 2. Private alert dedup log (no anon/authenticated access) + scrub public sync_runs->alerts
create table if not exists public.vietlott_alert_log (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  kind       text not null default 'crawl' check (kind in ('crawl', 'remind')),
  alerts     jsonb not null default '{}'::jsonb
);
create index if not exists vietlott_alert_log_kind_id_idx on public.vietlott_alert_log (kind, id desc);
alter table public.vietlott_alert_log enable row level security;
revoke all on public.vietlott_alert_log from public, anon, authenticated;
grant all on public.vietlott_alert_log to service_role;
revoke all on sequence public.vietlott_alert_log_id_seq from public, anon, authenticated;
grant usage, select on sequence public.vietlott_alert_log_id_seq to service_role;

do $$ begin
  if not exists (select 1 from public.vietlott_alert_log where kind = 'crawl') then
    insert into public.vietlott_alert_log (created_at, kind, alerts)
    select ran_at, 'crawl', summary->'alerts'
    from (
      select id, ran_at, summary
      from public.vietlott_sync_runs
      where summary ? 'alerts'
      order by id desc
      limit 200
    ) recent
    order by id asc;
  end if;
end $$;

update public.vietlott_sync_runs
set summary = summary - 'alerts'
where summary ? 'alerts';

-- 3. Service-role crawl lock & atomic sync_runs patch RPC
create table if not exists public.vietlott_crawl_lock (
  name         text primary key,
  holder       text not null,
  locked_until timestamptz not null
);
alter table public.vietlott_crawl_lock enable row level security;
revoke all on public.vietlott_crawl_lock from public, anon, authenticated;
grant all on public.vietlott_crawl_lock to service_role;

create or replace function public.vietlott_acquire_crawl_lock(
  p_name text,
  p_holder text,
  p_ttl_sec integer default 600
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_holder text;
  v_ttl integer := greatest(30, least(coalesce(p_ttl_sec, 600), 3600));
begin
  insert into public.vietlott_crawl_lock (name, holder, locked_until)
  values (p_name, p_holder, now() + make_interval(secs => v_ttl))
  on conflict (name) do update
    set holder = excluded.holder,
        locked_until = excluded.locked_until
    where public.vietlott_crawl_lock.locked_until < now()
       or public.vietlott_crawl_lock.holder = excluded.holder
  returning holder into v_holder;
  return coalesce(v_holder = p_holder, false);
end $$;

create or replace function public.vietlott_release_crawl_lock(
  p_name text,
  p_holder text
) returns void
language sql security definer set search_path = ''
as $$
  delete from public.vietlott_crawl_lock
  where name = p_name and holder = p_holder;
$$;

create or replace function public.vietlott_patch_latest_sync_run(
  p_patch jsonb default '{}'::jsonb,
  p_signal_patch jsonb default null,
  p_signal_strip text[] default null
) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
  v_sig jsonb;
begin
  select id, coalesce(summary->'signal', '{}'::jsonb)
  into v_id, v_sig
  from public.vietlott_sync_runs
  order by id desc
  limit 1
  for update;

  if v_id is null then
    return null;
  end if;

  if p_signal_strip is not null then
    for i in coalesce(array_lower(p_signal_strip, 1), 1)..coalesce(array_upper(p_signal_strip, 1), 0) loop
      v_sig := v_sig - p_signal_strip[i];
    end loop;
  end if;
  if p_signal_patch is not null then
    v_sig := v_sig || p_signal_patch;
  end if;

  update public.vietlott_sync_runs
  set summary = (summary || coalesce(p_patch, '{}'::jsonb))
    || case when p_signal_patch is not null or p_signal_strip is not null
            then jsonb_build_object('signal', v_sig)
            else '{}'::jsonb end
  where id = v_id;

  return v_id;
end $$;

revoke all on function public.vietlott_acquire_crawl_lock(text, text, integer) from public, anon, authenticated;
grant execute on function public.vietlott_acquire_crawl_lock(text, text, integer) to service_role;
revoke all on function public.vietlott_release_crawl_lock(text, text) from public, anon, authenticated;
grant execute on function public.vietlott_release_crawl_lock(text, text) to service_role;
revoke all on function public.vietlott_patch_latest_sync_run(jsonb, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.vietlott_patch_latest_sync_run(jsonb, jsonb, text[]) to service_role;

-- 4. Fix mutable search_path + harden function execution privileges + index FK columns
create or replace function public.vietlott_close_at(g text, at timestamptz) returns timestamptz
language sql immutable set search_path = '' as
$$ select at - case g when 'lotto535' then interval '30 minutes' when 'bingo18' then interval '1 minute' else interval '15 minutes' end $$;

create or replace function public.vietlott_got(s public.vietlott_settlements, t public.vietlott_tickets) returns bigint
language sql immutable set search_path = '' as
$$ select case when s.status in ('settled','provisional') then
     case when s.prize_rule is null then coalesce(t.actual_won, 0) else coalesce(t.actual_won, s.prize_after_tax, 0) end else 0 end $$;

revoke execute on function public.vietlott_is_member() from public, anon;
grant execute on function public.vietlott_is_member() to authenticated, service_role;
revoke execute on function public.vietlott_ticket_edit_guard() from public, anon, authenticated;

create index if not exists vietlott_push_owner_idx on public.vietlott_push (owner);
create index if not exists vietlott_reactions_owner_idx on public.vietlott_reactions (owner);

-- 5. Domain CHECK constraints & owner-scoped ticket ID policy
alter table public.vietlott_tickets drop constraint if exists vietlott_tickets_game_check;
alter table public.vietlott_tickets
  add constraint vietlott_tickets_game_check
  check (game in ('power655','mega645','lotto535','max3d','max3dplus','max3dpro','bingo18'));

alter table public.vietlott_tickets drop constraint if exists vietlott_tickets_draw_ti_check;
alter table public.vietlott_tickets
  add constraint vietlott_tickets_draw_ti_check
  check (draw_ti >= 0);

alter table public.vietlott_settings drop constraint if exists vietlott_settings_reminder_min_check;
alter table public.vietlott_settings
  add constraint vietlott_settings_reminder_min_check
  check (reminder_min between 0 and 1440);

alter table public.vietlott_settings drop constraint if exists vietlott_settings_budget_check;
alter table public.vietlott_settings
  add constraint vietlott_settings_budget_check
  check (budget between 0 and 1000000000);

alter table public.vietlott_push drop constraint if exists vietlott_push_keys_len_check;
alter table public.vietlott_push
  add constraint vietlott_push_keys_len_check
  check (length(p256dh) between 20 and 200 and length(auth) between 10 and 100);

drop policy if exists "vietlott tickets buy" on public.vietlott_tickets;
create policy "vietlott tickets buy" on public.vietlott_tickets for insert to authenticated
  with check (
    owner = (select auth.uid())
    and right(id, length((select auth.uid())::text) + 1) = '_' || (select auth.uid())::text
    and draw_at > now() - interval '30 days'
    and draw_at < now() + interval '45 days'
  );
