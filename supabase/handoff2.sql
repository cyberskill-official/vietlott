-- Handoff 2 (applied 2026-11-09; also appended to schema.sql): public read for guests, Cả nhà aggregates, feed + 🎉, pools.
-- Community numbers only leave the database through the security-definer functions below, as aggregates: never an owner,
-- a ticket id or an email.

-- Guests (anon) see public data: draws, their sources, crawl runs. Tickets, settings, history, settlements stay private.
create policy "vietlott anon read draws" on vietlott_draws for select to anon using (true);
create policy "vietlott anon read sources" on vietlott_draw_sources for select to anon using (true);
create policy "vietlott anon read runs" on vietlott_sync_runs for select to anon using (true);

-- Nickname + opt-in for the feed. Own row only; others' nicknames are read only through the functions below.
create table vietlott_profiles (
  owner      uuid primary key default auth.uid() references auth.users on delete cascade,
  nickname   text check (length(nickname) between 2 and 24),
  share_wins boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index vietlott_profiles_nickname_ci on vietlott_profiles (lower(nickname));  -- "An" and "an" are the same nickname
alter table vietlott_profiles enable row level security;
create policy "vietlott own profile" on vietlott_profiles for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- One 🎉 per signed-in person per feed item (key from vietlott_feed).
create table vietlott_reactions (
  key   text not null check (length(key) <= 80),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  primary key (key, owner)
);
alter table vietlott_reactions enable row level security;
create policy "vietlott own reactions" on vietlott_reactions for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- Pools: a shared ledger of contributed tickets. The app only records; members pay each other themselves.
create table vietlott_pools (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 40),
  owner       uuid not null default auth.uid() references auth.users on delete cascade,
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_at  timestamptz not null default now()
);
create table vietlott_pool_members (
  pool_id   uuid not null references vietlott_pools on delete cascade,
  owner     uuid not null default auth.uid() references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (pool_id, owner)
);
alter table vietlott_pools enable row level security;
alter table vietlott_pool_members enable row level security;
-- Membership lookup without RLS recursion; used as `pool_id in (select ...)`, a subplan evaluated once per statement.
create function vietlott_my_pool_ids() returns setof uuid language sql stable security definer set search_path = '' as
$$ select pool_id from public.vietlott_pool_members where owner = auth.uid() $$;
create policy "vietlott pools read" on vietlott_pools for select to authenticated using (id in (select vietlott_my_pool_ids()));
create policy "vietlott pool members read" on vietlott_pool_members for select to authenticated using (pool_id in (select vietlott_my_pool_ids()));
create policy "vietlott pool members leave" on vietlott_pool_members for delete to authenticated using (owner = (select auth.uid()));
-- Leaving takes back my contributions to tickets still on sale (I could no longer see the pool to undo them); closed ones stay in its ledger.
create function vietlott_pool_left() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.vietlott_tickets set pool_id = null
  where owner = old.owner and pool_id = old.pool_id and now() < public.vietlott_close_at(game, draw_at);
  return old;
end $$;
create trigger vietlott_pool_left after delete on vietlott_pool_members for each row execute function vietlott_pool_left();
-- No insert policies: creating (pool + creator's membership) and joining (by invite code) go through these functions.
create function vietlott_create_pool(p_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập'; end if;
  insert into public.vietlott_pools (name, owner) values (trim(p_name), auth.uid()) returning id into v;
  insert into public.vietlott_pool_members (pool_id, owner) values (v, auth.uid());
  return v;
end $$;
create function vietlott_join_pool(code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập'; end if;
  select id into v from public.vietlott_pools where invite_code = upper(trim(code));
  if v is null then raise exception 'Mã mời không đúng'; end if;
  insert into public.vietlott_pool_members (pool_id, owner) values (v, auth.uid()) on conflict do nothing;
  return v;
end $$;

-- A ticket can be contributed to one of my pools; set/unset only before sale closes (actual_won/note stay editable after).
alter table vietlott_tickets add column pool_id uuid references vietlott_pools on delete set null;
grant update (actual_won, note, pool_id) on vietlott_tickets to authenticated;
alter policy "vietlott tickets buy" on vietlott_tickets
  with check (owner = (select auth.uid()) and now() < vietlott_close_at(game, draw_at) and (pool_id is null or pool_id in (select vietlott_my_pool_ids())));
-- RLS cannot compare old and new values, so changing pool_id (before close, into one of my pools) is checked by a trigger;
-- a ticket keeps its pool after its owner leaves, and actual_won/note stay editable.
create function vietlott_pool_lock() returns trigger language plpgsql as $$
begin
  if new.pool_id is distinct from old.pool_id then
    if now() >= public.vietlott_close_at(old.game, old.draw_at) then raise exception 'Đã qua giờ khóa, không đổi hội của vé được'; end if;
    if new.pool_id is not null and new.pool_id not in (select public.vietlott_my_pool_ids()) then raise exception 'Bạn không ở trong hội này'; end if;
  end if;
  return new;
end $$;
create trigger vietlott_pool_lock before update on vietlott_tickets for each row execute function vietlott_pool_lock();

-- Amount a settled/provisional ticket brought in: same rule as the ledger (lib/pool.ts gotOf).
create function vietlott_got(s public.vietlott_settlements, t public.vietlott_tickets) returns bigint language sql immutable as
$$ select case when s.status in ('settled','provisional') then
     case when s.prize_rule is null then coalesce(t.actual_won, 0) else coalesce(t.actual_won, s.prize_after_tax, 0) end else 0 end $$;

-- Pool tickets for members: only tickets contributed to that pool. member = a per-pool hash (stable, not the owner id).
create function vietlott_pool_tickets(p_pool uuid) returns table (
  member text, mine boolean, nickname text, game text, draw_id integer, draw_key text, draw_at timestamptz, numbers jsonb,
  stake integer, status text, prize_label text, prize_after_tax bigint, actual_won bigint, got bigint
) language sql stable security definer set search_path = '' as $$
  select left(md5(t.owner::text || p_pool::text), 12), t.owner = auth.uid(), coalesce(p.nickname, 'ẩn danh'), t.game, t.draw_id, t.draw_key,
         t.draw_at, t.pick, t.stake, coalesce(s.status::text, case when t.draw_at > now() then 'open' else 'unverified' end),
         s.prize_label, s.prize_after_tax, t.actual_won, coalesce(public.vietlott_got(s, t), 0)
  from public.vietlott_tickets t
  left join public.vietlott_settlements s on s.ticket_id = t.id
  left join public.vietlott_profiles p on p.owner = t.owner
  where t.pool_id = p_pool
    and exists (select 1 from public.vietlott_pool_members m where m.pool_id = p_pool and m.owner = auth.uid())
  order by t.draw_at desc
$$;

-- Cả nhà: aggregates for one VN date. Money totals are withheld until at least 3 people have bought: with 1 they are one person's,
-- with 2 each could subtract their own and read the other's.
-- lines/covered: tickets for that date's draws not yet drawn; numbers never come with a person.
create function vietlott_community(p_date date) returns jsonb language sql stable security definer set search_path = '' as $$
  with t as (select * from public.vietlott_tickets),
  open_t as (select * from t where draw_date = p_date and draw_at > now()),
  nums as (select game, (jsonb_array_elements(pick->'nums'))::int n from open_t where game in ('power655','mega645','lotto535')),
  d3 as (select game, left(x, 1)::int b from open_t, jsonb_array_elements_text(jsonb_build_array(pick->'num', pick->'a', pick->'b')) x
         where game in ('max3d','max3dplus','max3dpro') and x is not null),
  month_t as (select owner, sum(stake) spent from t where date_trunc('month', draw_date) = date_trunc('month', p_date) group by owner),
  players as (select count(distinct owner) n from t)
  select jsonb_build_object(
    'members', (select count(*) from public.vietlott_settings),
    'players', (select n from players),
    'active_today', (select count(distinct owner) from t where (confirmed_at at time zone 'Asia/Ho_Chi_Minh')::date = p_date),
    'tickets_today', (select count(*) from t where (confirmed_at at time zone 'Asia/Ho_Chi_Minh')::date = p_date),
    'lines_today', coalesce((select jsonb_object_agg(game, x) from (
       select g.game, jsonb_build_object('lines', count(distinct g.pick), 'tickets', count(*),
         'covered', case
           when g.game in ('power655','mega645') then (select coalesce(jsonb_agg(distinct n order by n), '[]') from nums where nums.game = g.game)
           when g.game = 'lotto535' then jsonb_build_object(
             'nums', (select coalesce(jsonb_agg(distinct n order by n), '[]') from nums where nums.game = 'lotto535'),
             'special', (select coalesce(jsonb_agg(distinct (pick->>'special')::int order by (pick->>'special')::int), '[]') from open_t where game = 'lotto535' and pick ? 'special'))
           when g.game = 'bingo18' then (select jsonb_agg((select count(*) from open_t o where o.game = 'bingo18' and (o.pick->'bet'->>'num')::int = k)) from generate_series(1, 6) k)
           else (select jsonb_agg((select count(*) from d3 where d3.game = g.game and d3.b = k)) from generate_series(0, 9) k) end) x
       from open_t g group by g.game) z), '{}'),
    'spent_total', case when (select n from players) >= 3 then (select coalesce(sum(stake), 0) from t) end,
    'spent_settled', case when (select n from players) >= 3 then (select coalesce(sum(t.stake), 0) from t join public.vietlott_settlements s on s.ticket_id = t.id where s.status in ('settled','provisional')) end,
    'returned_total', case when (select n from players) >= 3 then (select coalesce(sum(public.vietlott_got(s, t)), 0) from t join public.vietlott_settlements s on s.ticket_id = t.id where s.status in ('settled','provisional')) end,
    'on_budget', case when (select n from players) >= 3 then (select jsonb_build_object('n', count(*) filter (where m.spent <= coalesce(st.budget, 0)), 'of', count(*))
       from month_t m left join public.vietlott_settings st on st.owner = m.owner) end
  )
$$;

-- Feed: shared wins (opt-in, nickname set) plus recent jackpot-game results so it is never empty. Newest first.
-- key: game:draw:hash(owner) for wins, draw:game:id for results. 🎉 count and whether I reacted come along.
create function vietlott_feed(p_limit int) returns jsonb language sql stable security definer set search_path = '' as $$
  with wins as (
    select t.game || ':' || coalesce(t.draw_id::text, t.draw_key) || ':' || left(md5(t.owner::text || 'vietlott-feed'), 10) key,
           'win' kind, p.nickname, t.game, t.draw_id, max(s.prize_label) prize_label, sum(coalesce(t.actual_won, s.prize_after_tax, 0)) amount, max(t.draw_at) at, null::jsonb numbers
    from public.vietlott_tickets t join public.vietlott_settlements s on s.ticket_id = t.id join public.vietlott_profiles p on p.owner = t.owner
    where p.share_wins and p.nickname is not null and s.status in ('settled','provisional') and (s.prize_after_tax > 0 or t.actual_won > 0)
    group by 1, 2, 3, 4, 5
  ), results as (
    select 'draw:' || d.game || ':' || d.draw_id, 'draw', null, d.game::text, d.draw_id, null, d.jackpot, d.draw_at, d.numbers
    from public.vietlott_draws d
    where d.game in ('power655','mega645','lotto535') and d.status <> 'conflict' and d.draw_at > now() - interval '4 days'
  ), items as (select * from wins union all select * from results order by at desc limit least(greatest(p_limit, 1), 50))
  select coalesce(jsonb_agg(jsonb_build_object('key', i.key, 'kind', i.kind, 'nickname', i.nickname, 'game', i.game, 'draw_id', i.draw_id,
    'prize_label', i.prize_label, 'amount', i.amount, 'at', i.at, 'numbers', i.numbers,
    'cheers', (select count(*) from public.vietlott_reactions r where r.key = i.key),
    'mine', exists (select 1 from public.vietlott_reactions r where r.key = i.key and r.owner = auth.uid())) order by i.at desc), '[]')
  from items i
$$;

revoke execute on function vietlott_community(date), vietlott_feed(int) from public;
grant execute on function vietlott_community(date), vietlott_feed(int) to anon, authenticated;
revoke execute on function vietlott_create_pool(text), vietlott_join_pool(text), vietlott_pool_tickets(uuid), vietlott_my_pool_ids() from public, anon;
grant execute on function vietlott_create_pool(text), vietlott_join_pool(text), vietlott_pool_tickets(uuid), vietlott_my_pool_ids() to authenticated;

-- Members of one of my pools, by nickname (no owner ids).
create function vietlott_pool_roster(p_pool uuid) returns table (nickname text, mine boolean, joined_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select coalesce(p.nickname, 'ẩn danh'), m.owner = auth.uid(), m.joined_at
  from public.vietlott_pool_members m left join public.vietlott_profiles p on p.owner = m.owner
  where m.pool_id = p_pool and exists (select 1 from public.vietlott_pool_members x where x.pool_id = p_pool and x.owner = auth.uid())
  order by m.joined_at
$$;
revoke execute on function vietlott_pool_roster(uuid) from public, anon;
grant execute on function vietlott_pool_roster(uuid) to authenticated;

-- New accounts get their own salt (the old default gave everyone the same picks, so a household could never cover more than
-- one line). Existing rows keep theirs: their picks do not change.
alter table vietlott_settings alter column salt set default 'VF-' || upper(substr(md5(gen_random_uuid()::text), 1, 8));
