-- Vietlott Fortune — Supabase schema (Postgres 15+). Lives in the shared "playground" project, so every object is prefixed vietlott_.
-- Conventions: all timestamps are timestamptz (store UTC); draw_at is the official draw time in Asia/Ho_Chi_Minh (+07:00).
-- Games: power655, mega645, lotto535, max3d, max3dpro, bingo18. Max 3D+ has NO rows of its own: it settles on max3d draws.

do $$ begin
  create type vietlott_game_code as enum ('power655','mega645','lotto535','max3d','max3dpro','bingo18');
exception when duplicate_object then null; end $$;
do $$ begin
  create type vietlott_verify_status as enum ('official','verified','single','conflict','mirror');
exception when duplicate_object then null; end $$;
alter type vietlott_verify_status add value if not exists 'mirror';
-- 'mirror' (added later with: alter type vietlott_verify_status add value 'mirror'): only GitHub mirrors agree, no web source yet; provisional like 'single'.
do $$ begin
  create type vietlott_ticket_status as enum ('open','unverified','provisional','settled','conflict');
exception when duplicate_object then null; end $$;

-- One row per draw. "numbers" is the canonical result:
--   power655: [n1..n6 (sorted), special]   mega645: [n1..n6 (sorted)]   lotto535: [n1..n5 (sorted), special 1-12]
--   max3d/max3dpro: 20 three-digit strings in official order [DB1,DB2,G1x4,G2x6,G3x8]   bingo18: [d1,d2,d3]
create table if not exists vietlott_draws (
  game        vietlott_game_code   not null,
  draw_id     integer     not null,
  draw_date   date        not null,
  draw_time   time        not null,          -- 18:00 / 13:00 / 21:00 / Bingo18 06:00 + 6-min steps
  draw_at     timestamptz not null,
  numbers     jsonb       not null,
  status      vietlott_verify_status not null default 'single',
  note        text,
  prizes      jsonb,                         -- optional: actual per-tier amounts/winners (Lotto split draws, jackpots)
  jackpot     bigint,                        -- optional: jackpot value for this draw (VND)
  updated_at  timestamptz not null default now(),
  primary key (game, draw_id)
);
create index if not exists vietlott_draws_game_date on vietlott_draws (game, draw_date, draw_time);

-- Every source observation, never deleted: the audit trail behind "status".
create table if not exists vietlott_draw_sources (
  game        vietlott_game_code   not null,
  draw_id     integer     not null,
  source      text        not null,          -- 'gh:vietvudanh', 'gh:thanhnhu', 'gh:Cyndaquil322', 'html:xskt', 'official:vietlott.vn', 'manual'
  numbers     jsonb       not null,
  draw_date   date        not null,
  fetched_at  timestamptz not null default now(),
  payload_hash text,
  primary key (game, draw_id, source)
);

-- A purchase confirmation. Only rows here count toward cost; "skipped" planned slots are DERIVED, never stored.
create table if not exists vietlott_tickets (
  id           text primary key,              -- `${game}_${key}` e.g. 'lotto535_2026-11-09T21', 'bingo18_195219'
  game         text not null,                 -- includes 'max3dplus'
  draw_key     text not null,                 -- 'YYYY-MM-DD' | 'YYYY-MM-DDT21' | bingo draw id as text
  draw_date    date not null,
  draw_ti      smallint not null default 0,   -- Lotto 5/35: 0 = 13:00, 1 = 21:00
  draw_id      integer,                       -- expected id at purchase time; reconcile by date/time, not by id
  draw_at      timestamptz not null,
  pick         jsonb not null,                -- {nums:[..]} | {nums:[..],special:n} | {num:'516'} | {a:'156',b:'036'} | {bet:{type:'one',num:5}}
  method       text not null,
  stake        integer not null default 10000,
  confirmed_at timestamptz not null default now(),
  actual_won   bigint,                        -- user-entered net amount received (after tax); null = use rule-based
  note         text,
  owner        uuid not null default auth.uid()
);
create index if not exists vietlott_tickets_owner_date on vietlott_tickets (owner, draw_date desc);

-- Materialised settlement (recomputed by the crawler after every verified draw).
create table if not exists vietlott_settlements (
  ticket_id    text primary key references vietlott_tickets(id) on delete cascade,
  status       vietlott_ticket_status not null,
  prize_label  text,
  prize_rule   bigint,                        -- amount from the prize table (null for jackpot / split draws)
  prize_after_tax bigint,
  draw_status  vietlott_verify_status,
  settled_at   timestamptz not null default now()
);

-- Single-row user settings (mirrors the artifact's settings/main document).
create table if not exists vietlott_settings (
  owner        uuid primary key default auth.uid(),
  salt         text not null default 'VF-2026',
  budget       integer not null default 1000000,
  buy_time     time not null default '17:30',
  email        text,
  avoid_popular boolean not null default true,
  start_date   date,
  reminder_min integer not null default 15,
  plan         jsonb not null default '{"bingo18":{"on":true,"target":null},"max3d":{"on":true,"target":null},"max3dpro":{"on":true,"target":null},"power655":{"on":true,"target":null},"mega645":{"on":true,"target":null},"lotto535":{"on":true,"target":null},"max3dplus":{"on":false,"target":null}}'
);

-- Crawler run log (also keeps the free project from pausing: one write per day).
create table if not exists vietlott_sync_runs (
  id          bigserial primary key,
  ran_at      timestamptz not null default now(),
  summary     jsonb not null
);

-- Any signed-in account may use the app (Auth is shared with the other apps in this project; an account there sees only
-- public draws and its own rows here). Entering manual results changes shared data (everyone's consensus), so it is limited
-- to the allowlist below. Add a member:  insert into vietlott_members values ('x@y');
create table if not exists vietlott_members (email text primary key);
alter table vietlott_members enable row level security;   -- no policies: read only through vietlott_is_member()
create or replace function vietlott_is_member() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce((auth.jwt() ->> 'email_verified')::boolean, false) = true and exists (select 1 from public.vietlott_members where email = coalesce(auth.jwt() ->> 'email', '')) $$;

-- Administrative owner lookup RPC (service_role only): joins auth.users with vietlott_members
-- requiring verified Auth email (email_confirmed_at is not null).
drop view if exists public.vietlott_admin_owners;
create or replace function public.vietlott_get_admin_owners()
returns table (owner uuid, email text)
language sql stable security definer set search_path = '' as
$$
  select u.id as owner, coalesce(u.email, m.email)::text as email
  from public.vietlott_members m
  left join auth.users u
    on lower(u.email) = lower(m.email)
   and u.email_confirmed_at is not null
$$;
revoke all on function public.vietlott_get_admin_owners() from public, anon, authenticated;
grant execute on function public.vietlott_get_admin_owners() to service_role;

-- Row-level security. The crawler uses the service-role key (bypasses RLS) from CI only.
alter table vietlott_draws enable row level security;
alter table vietlott_draw_sources enable row level security;
alter table vietlott_tickets enable row level security;
alter table vietlott_settlements enable row level security;
alter table vietlott_settings enable row level security;
alter table vietlott_sync_runs enable row level security;
drop policy if exists "vietlott read draws" on vietlott_draws;
create policy "vietlott read draws" on vietlott_draws for select to authenticated using (true);
drop policy if exists "vietlott read sources" on vietlott_draw_sources;
create policy "vietlott read sources" on vietlott_draw_sources for select to authenticated using (true);
drop policy if exists "vietlott read runs" on vietlott_sync_runs;
create policy "vietlott read runs" on vietlott_sync_runs for select to authenticated using (true);
-- Tickets: buy/undo only before sale closes; afterwards only actual_won/note are editable .
create or replace function vietlott_close_at(g text, at timestamptz) returns timestamptz language sql immutable as
$$ select at - case g when 'lotto535' then interval '30 minutes' when 'bingo18' then interval '1 minute' else interval '15 minutes' end $$;
drop policy if exists "vietlott tickets read" on vietlott_tickets;
create policy "vietlott tickets read" on vietlott_tickets for select to authenticated using (owner = (select auth.uid()));
drop policy if exists "vietlott tickets buy" on vietlott_tickets;
create policy "vietlott tickets buy" on vietlott_tickets for insert to authenticated
  with check (owner = (select auth.uid()) and now() < vietlott_close_at(game, draw_at));
drop policy if exists "vietlott tickets undo" on vietlott_tickets;
create policy "vietlott tickets undo" on vietlott_tickets for delete to authenticated
  using (owner = (select auth.uid()) and now() < vietlott_close_at(game, draw_at));
drop policy if exists "vietlott tickets edit" on vietlott_tickets;
create policy "vietlott tickets edit" on vietlott_tickets for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
revoke update on vietlott_tickets from authenticated, anon;
grant update (actual_won, note) on vietlott_tickets to authenticated;
drop policy if exists "vietlott own settlements" on vietlott_settlements;
create policy "vietlott own settlements" on vietlott_settlements for select to authenticated
  using (exists (select 1 from vietlott_tickets t where t.id = ticket_id and t.owner = (select auth.uid())));
drop policy if exists "vietlott own settings" on vietlott_settings;
create policy "vietlott own settings" on vietlott_settings for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
-- Manual results entered in the UI go through draw_sources (insert only; the crawler re-derives status on its next run):
drop policy if exists "vietlott manual sources" on vietlott_draw_sources;
create policy "vietlott manual sources" on vietlott_draw_sources for insert to authenticated
  with check ((select vietlott_is_member()) and source in ('official:vietlott.vn','official:vietlott-sms','manual','press'));

-- Plan settings as they were in force per month, so a budget/plan change never re-plans a past month.
-- One row per save (effective from that VN date); the planner uses, for month M, the latest row dated on or before M's last day.
create table if not exists vietlott_settings_history (
  owner          uuid not null default auth.uid(),
  effective_from date not null,
  settings       jsonb not null,            -- {budget, buyTime, plan}
  saved_at       timestamptz not null default now(),
  primary key (owner, effective_from)
);
alter table vietlott_settings_history enable row level security;
drop policy if exists "vietlott own settings history" on vietlott_settings_history;
create policy "vietlott own settings history" on vietlott_settings_history for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- ==== Handoff 2 (applied 2026-11-09) ====
-- Handoff 2 (applied 2026-11-09; also appended to schema.sql): public read for guests, Cả nhà aggregates, feed + 🎉, pools.
-- Community numbers only leave the database through the security-definer functions below, as aggregates: never an owner,
-- a ticket id or an email.

-- Guests (anon) see public data: draws, their sources, crawl runs. Tickets, settings, history, settlements stay private.
drop policy if exists "vietlott anon read draws" on vietlott_draws;
create policy "vietlott anon read draws" on vietlott_draws for select to anon using (true);
drop policy if exists "vietlott anon read sources" on vietlott_draw_sources;
create policy "vietlott anon read sources" on vietlott_draw_sources for select to anon using (true);
drop policy if exists "vietlott anon read runs" on vietlott_sync_runs;
create policy "vietlott anon read runs" on vietlott_sync_runs for select to anon using (true);

-- Nickname + opt-in for the feed. Own row only; others' nicknames are read only through the functions below.
create table if not exists vietlott_profiles (
  owner      uuid primary key default auth.uid() references auth.users on delete cascade,
  nickname   text check (length(nickname) between 2 and 24),
  share_wins boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists vietlott_profiles_nickname_ci on vietlott_profiles (lower(nickname));  -- "An" and "an" are the same nickname
alter table vietlott_profiles enable row level security;
drop policy if exists "vietlott own profile" on vietlott_profiles;
create policy "vietlott own profile" on vietlott_profiles for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- One 🎉 per signed-in person per feed item (key from vietlott_feed).
create table if not exists vietlott_reactions (
  key   text not null check (length(key) <= 80),
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  primary key (key, owner)
);
alter table vietlott_reactions enable row level security;
drop policy if exists "vietlott own reactions" on vietlott_reactions;
create policy "vietlott own reactions" on vietlott_reactions for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- Pools: a shared ledger of contributed tickets. The app only records; members pay each other themselves.
create table if not exists vietlott_pools (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 40),
  owner       uuid not null default auth.uid() references auth.users on delete cascade,
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_at  timestamptz not null default now()
);
create table if not exists vietlott_pool_members (
  pool_id   uuid not null references vietlott_pools on delete cascade,
  owner     uuid not null default auth.uid() references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (pool_id, owner)
);
alter table vietlott_pools enable row level security;
alter table vietlott_pool_members enable row level security;
-- Membership lookup without RLS recursion; used as `pool_id in (select ...)`, a subplan evaluated once per statement.
create or replace function vietlott_my_pool_ids() returns setof uuid language sql stable security definer set search_path = '' as
$$ select pool_id from public.vietlott_pool_members where owner = auth.uid() $$;
drop policy if exists "vietlott pools read" on vietlott_pools;
create policy "vietlott pools read" on vietlott_pools for select to authenticated using (id in (select vietlott_my_pool_ids()));
drop policy if exists "vietlott pool members read" on vietlott_pool_members;
create policy "vietlott pool members read" on vietlott_pool_members for select to authenticated using (pool_id in (select vietlott_my_pool_ids()));
drop policy if exists "vietlott pool members leave" on vietlott_pool_members;
create policy "vietlott pool members leave" on vietlott_pool_members for delete to authenticated using (owner = (select auth.uid()));
-- Leaving takes back my contributions to tickets still on sale (I could no longer see the pool to undo them); closed ones stay in its ledger.
create or replace function vietlott_pool_left() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.vietlott_tickets set pool_id = null
  where owner = old.owner and pool_id = old.pool_id and now() < public.vietlott_close_at(game, draw_at);
  return old;
end $$;
drop trigger if exists vietlott_pool_left on vietlott_pool_members;
create trigger vietlott_pool_left after delete on vietlott_pool_members for each row execute function vietlott_pool_left();
-- No insert policies: creating (pool + creator's membership) and joining (by invite code) go through these functions.
create or replace function vietlott_create_pool(p_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập'; end if;
  insert into public.vietlott_pools (name, owner) values (trim(p_name), auth.uid()) returning id into v;
  insert into public.vietlott_pool_members (pool_id, owner) values (v, auth.uid());
  return v;
end $$;
create or replace function vietlott_join_pool(code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập'; end if;
  select id into v from public.vietlott_pools where invite_code = upper(trim(code));
  if v is null then raise exception 'Mã mời không đúng'; end if;
  insert into public.vietlott_pool_members (pool_id, owner) values (v, auth.uid()) on conflict do nothing;
  return v;
end $$;

-- A ticket can be contributed to one of my pools; set/unset only before sale closes (actual_won/note stay editable after).
alter table vietlott_tickets add column if not exists pool_id uuid references vietlott_pools on delete set null;
grant update (actual_won, note, pool_id) on vietlott_tickets to authenticated;
alter policy "vietlott tickets buy" on vietlott_tickets
  with check (owner = (select auth.uid()) and now() < vietlott_close_at(game, draw_at) and (pool_id is null or pool_id in (select vietlott_my_pool_ids())));
-- RLS cannot compare old and new values, so changing pool_id (before close, into one of my pools) is checked by a trigger;
-- a ticket keeps its pool after its owner leaves, and actual_won/note stay editable.
create or replace function vietlott_pool_lock() returns trigger language plpgsql as $$
begin
  if new.pool_id is distinct from old.pool_id then
    if now() >= public.vietlott_close_at(old.game, old.draw_at) then raise exception 'Đã qua giờ khóa, không đổi hội của vé được'; end if;
    if new.pool_id is not null and new.pool_id not in (select public.vietlott_my_pool_ids()) then raise exception 'Bạn không ở trong hội này'; end if;
  end if;
  return new;
end $$;
drop trigger if exists vietlott_pool_lock on vietlott_tickets;
create trigger vietlott_pool_lock before update on vietlott_tickets for each row execute function vietlott_pool_lock();

-- Amount a settled/provisional ticket brought in: same rule as the ledger (lib/pool.ts gotOf).
create or replace function vietlott_got(s public.vietlott_settlements, t public.vietlott_tickets) returns bigint language sql immutable as
$$ select case when s.status in ('settled','provisional') then
     case when s.prize_rule is null then coalesce(t.actual_won, 0) else coalesce(t.actual_won, s.prize_after_tax, 0) end else 0 end $$;

-- Pool tickets for members: only tickets contributed to that pool. member = a per-pool hash (stable, not the owner id).
create or replace function vietlott_pool_tickets(p_pool uuid) returns table (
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
create or replace function vietlott_community(p_date date) returns jsonb language sql stable security definer set search_path = '' as $$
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
create or replace function vietlott_feed(p_limit int) returns jsonb language sql stable security definer set search_path = '' as $$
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
create or replace function vietlott_pool_roster(p_pool uuid) returns table (nickname text, mine boolean, joined_at timestamptz)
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

-- ==== Fee + multi-stake (applied 2026-11-09) ====
-- Fee + multi-stake (applied 2026-11-09). Max 3D family sells in multiples of 10.000 đ (prizes scale, see crawler settle);
-- payment fee (MoMo 3%) is per ticket so changing the setting never rewrites past costs.
alter table vietlott_tickets add column if not exists fee integer not null default 0 check (fee >= 0);
alter table vietlott_tickets drop constraint if exists vietlott_tickets_stake_10k;
alter table vietlott_tickets add constraint vietlott_tickets_stake_10k check (stake > 0 and stake % 10000 = 0);
alter table vietlott_settings add column if not exists fee_pct real not null default 0 check (fee_pct >= 0 and fee_pct < 100);
-- Cả nhà money totals include the fee.
create or replace function vietlott_community(p_date date) returns jsonb language sql stable security definer set search_path = '' as $$
  with t as (select * from public.vietlott_tickets),
  open_t as (select * from t where draw_date = p_date and draw_at > now()),
  nums as (select game, (jsonb_array_elements(pick->'nums'))::int n from open_t where game in ('power655','mega645','lotto535')),
  d3 as (select game, left(x, 1)::int b from open_t, jsonb_array_elements_text(jsonb_build_array(pick->'num', pick->'a', pick->'b')) x
         where game in ('max3d','max3dplus','max3dpro') and x is not null),
  month_t as (select owner, sum(stake + fee) spent from t where date_trunc('month', draw_date) = date_trunc('month', p_date) group by owner),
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
    'spent_total', case when (select n from players) >= 3 then (select coalesce(sum(stake + fee), 0) from t) end,
    'spent_settled', case when (select n from players) >= 3 then (select coalesce(sum(t.stake + t.fee), 0) from t join public.vietlott_settlements s on s.ticket_id = t.id where s.status in ('settled','provisional')) end,
    'returned_total', case when (select n from players) >= 3 then (select coalesce(sum(public.vietlott_got(s, t)), 0) from t join public.vietlott_settlements s on s.ticket_id = t.id where s.status in ('settled','provisional')) end,
    'on_budget', case when (select n from players) >= 3 then (select jsonb_build_object('n', count(*) filter (where m.spent <= coalesce(st.budget, 0)), 'of', count(*))
       from month_t m left join public.vietlott_settings st on st.owner = m.owner) end
  )
$$;

-- ==== Plan by return (applied 2026-11-09) ====
-- Plan by expected return (applied 2026-11-09): at most jackpot_cap % of the monthly budget on Power 6/55 + Mega 6/45 tickets.
alter table vietlott_settings add column if not exists jackpot_cap smallint not null default 30 check (jackpot_cap between 0 and 100);


-- ==== Hội removed (applied 2026-11-09) ====
-- Hội removed from the app (11/2026). Apply only after the frontend without Hội is live (the old one reads these tables).
-- The ticket insert policy refers to vietlott_my_pool_ids(), so it is rewritten first.
alter policy "vietlott tickets buy" on vietlott_tickets
  with check (owner = (select auth.uid()) and now() < vietlott_close_at(game, draw_at));
drop trigger if exists vietlott_pool_lock on vietlott_tickets;
drop function if exists vietlott_pool_lock();
drop function if exists vietlott_pool_tickets(uuid);
drop function if exists vietlott_pool_roster(uuid);
alter table vietlott_tickets drop column if exists pool_id;
drop function if exists vietlott_create_pool(text);
drop function if exists vietlott_join_pool(text);
drop trigger if exists vietlott_pool_left on vietlott_pool_members;
drop function if exists vietlott_pool_left();
drop table if exists vietlott_pool_members;
drop table if exists vietlott_pools;
drop function if exists vietlott_my_pool_ids();

-- ==== Settings fee column restored (applied 2026-11-10) ====
-- Payment fee preference (e.g. MoMo 3%) is restored so budget planner and calendar reflect fee overhead accurately.
alter table vietlott_settings drop column if exists jackpot_cap;
alter table vietlott_settings add column if not exists fee_pct real not null default 0 check (fee_pct >= 0 and fee_pct <= 100);

-- ==== Tạm nghỉ (applied 2026-11-10) ====
-- A break chosen in Thiết lập: no tickets suggested and no buying alerts before this VN date (wins are still emailed).
alter table vietlott_settings add column if not exists pause_until date;

-- ==== Web push (applied 2026-11-10) ====
-- One row per device that turned on "Thông báo trên điện thoại"; the crawler (service role) sends to it and deletes
-- subscriptions the browser dropped.
create table if not exists vietlott_push (
  endpoint   text primary key check (
    endpoint ~* '^https://([a-zA-Z0-9-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)(:[0-9]+)?([/?].*)?$'
  ),
  owner      uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
alter table vietlott_push enable row level security;
alter table vietlott_push drop constraint if exists vietlott_push_endpoint_check;
alter table vietlott_push add constraint vietlott_push_endpoint_check check (
  endpoint ~* '^https://([a-zA-Z0-9-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)(:[0-9]+)?([/?].*)?$'
);
drop policy if exists "vietlott push own" on vietlott_push;
create policy "vietlott push own" on vietlott_push for all to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- ==== Xóa tài khoản (applied 2026-11-10) ====
-- Thiết lập → Xóa tài khoản: the signed-in player deletes their own data and their Auth user at once. Tickets (settlements
-- cascade), settings and settings history have no foreign key to auth.users, so they go first; profiles, reactions and
-- push subscriptions cascade from the user. Auth is shared with the project's other apps, so this ends that login too.
create or replace function vietlott_delete_me() returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  delete from public.vietlott_tickets where owner = me;
  delete from public.vietlott_favorite_picks where owner = me;
  delete from public.vietlott_settings_history where owner = me;
  delete from public.vietlott_settings where owner = me;
  delete from auth.users where id = me;
end $$;
revoke execute on function vietlott_delete_me() from public, anon;
grant execute on function vietlott_delete_me() to authenticated;

-- ==== Lịch tự cập nhật (applied 2026-11-10) ====
-- Thiết lập → "Lịch tự cập nhật": a calendar app subscribes to /lich/<token>.ics (app/lich/[token]/route.ts). The token
-- is a random uuid the player sets (or changes, to cut off an old link) on their own settings row; null = off. The route
-- has only the anon key, so it reads through this function, which returns that one player's plan settings and the
-- newest crawl's jackpots and number signal, and the salt its picks are derived from, so the calendar lists the same
-- numbers as Lịch chơi (no owner id, email or tickets).
alter table vietlott_settings add column if not exists calendar_token uuid unique;
create or replace function vietlott_calendar(p_token uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('buy_time', s.buy_time, 'reminder_min', s.reminder_min, 'pause_until', s.pause_until, 'budget', s.budget, 'plan', s.plan,
    'fee_pct', coalesce(s.fee_pct, 0),
    'salt', s.salt, 'avoid_popular', s.avoid_popular,
    'signal', (select r.summary->'signal' from public.vietlott_sync_runs r where r.summary ? 'signal' order by r.id desc limit 1),
    'run', (select jsonb_build_object('at', r.ran_at, 'jackpots', r.summary->'jackpots', 'market', r.summary->'market', 'signal', r.summary->'signal')
            from public.vietlott_sync_runs r where r.summary ? 'jackpots' order by r.id desc limit 1))
  from public.vietlott_settings s where p_token is not null and s.calendar_token = p_token
$$;
revoke execute on function vietlott_calendar(uuid) from public;
grant execute on function vietlott_calendar(uuid) to anon, authenticated;

-- ==== Favorite picks (applied 2026-11-10) ====
-- Cloud-synchronized favorite number picks for authenticated players.
-- Up to 20 picks per lottery game per user.
create table if not exists vietlott_favorite_picks (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  game       text not null,
  label      text,
  pick       jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists vietlott_favorite_picks_owner_game on vietlott_favorite_picks (owner, game, created_at desc);
alter table vietlott_favorite_picks enable row level security;
drop policy if exists "vietlott own favorite picks" on vietlott_favorite_picks;
create policy "vietlott own favorite picks" on vietlott_favorite_picks for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- ==== Ghi bù vé quên bấm (applied 2026-11-11) ====
-- Players who bought a real ticket (especially Bingo18 every 6 minutes) and forgot to tap "Tôi đã mua" before cutoff can record
-- it retroactively within 30 days for their private ledger. Public shared wins in vietlott_feed still require confirmed_at < close_at
-- so retroactive entries cannot spoof community wins; delete/undo after cutoff remains blocked.
drop policy if exists "vietlott tickets buy" on vietlott_tickets;
create policy "vietlott tickets buy" on vietlott_tickets for insert to authenticated
  with check (owner = (select auth.uid()) and draw_at > now() - interval '30 days' and draw_at < now() + interval '45 days');

create or replace function vietlott_feed(p_limit int) returns jsonb language sql stable security definer set search_path = '' as $$
  with wins as (
    select t.game || ':' || coalesce(t.draw_id::text, t.draw_key) || ':' || left(md5(t.owner::text || 'vietlott-feed'), 10) key,
           'win' kind, p.nickname, t.game, t.draw_id, max(s.prize_label) prize_label, sum(coalesce(t.actual_won, s.prize_after_tax, 0)) amount, max(t.draw_at) at, null::jsonb numbers
    from public.vietlott_tickets t join public.vietlott_settlements s on s.ticket_id = t.id join public.vietlott_profiles p on p.owner = t.owner
    where p.share_wins and p.nickname is not null
      and t.confirmed_at < public.vietlott_close_at(t.game, t.draw_at)
      and s.status in ('settled','provisional') and (s.prize_after_tax > 0 or t.actual_won > 0)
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

-- ==== Sửa/xóa vé ghi bù & Realtime kết quả (applied 2026-11-11) ====
-- Tickets confirmed before cutoff remain immutable after close_at (except actual_won/note).
-- Tickets recorded retroactively after cutoff (confirmed_at >= close_at) may be edited or deleted if entered with a typo.
drop policy if exists "vietlott tickets undo" on public.vietlott_tickets;
create policy "vietlott tickets undo" on public.vietlott_tickets for delete to authenticated
  using (
    owner = (select auth.uid())
    and (now() < public.vietlott_close_at(game, draw_at) or confirmed_at >= public.vietlott_close_at(game, draw_at))
  );

grant update (actual_won, note, pick, stake, fee, method, draw_id, draw_date, draw_ti, draw_key, draw_at) on public.vietlott_tickets to authenticated;

create or replace function public.vietlott_ticket_edit_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.owner := old.owner;
  new.confirmed_at := old.confirmed_at;
  if old.confirmed_at < public.vietlott_close_at(old.game, old.draw_at)
     and now() >= public.vietlott_close_at(old.game, old.draw_at) then
    if new.pick is distinct from old.pick
       or new.stake is distinct from old.stake
       or new.fee is distinct from old.fee
       or new.method is distinct from old.method
       or new.draw_id is distinct from old.draw_id
       or new.draw_date is distinct from old.draw_date
       or new.draw_ti is distinct from old.draw_ti
       or new.draw_key is distinct from old.draw_key
       or new.draw_at is distinct from old.draw_at then
      raise exception 'Vé xác nhận trước giờ đóng sổ đã khóa; chỉ có thể cập nhật tiền thực nhận hoặc ghi chú.';
    end if;
  end if;
  if new.pick is distinct from old.pick
     or new.stake is distinct from old.stake
     or new.draw_id is distinct from old.draw_id
     or new.draw_date is distinct from old.draw_date
     or new.draw_ti is distinct from old.draw_ti then
    delete from public.vietlott_settlements where ticket_id = old.id;
  end if;
  return new;
end $$;

drop trigger if exists vietlott_ticket_edit_guard on public.vietlott_tickets;
create trigger vietlott_ticket_edit_guard before update on public.vietlott_tickets
  for each row execute function public.vietlott_ticket_edit_guard();

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.vietlott_draws;
    exception when duplicate_object then null; end;
    begin
      alter publication supabase_realtime add table public.vietlott_settlements;
    exception when duplicate_object then null; end;
  end if;
end $$;

-- ==== Chế độ cá nhân riêng tư & Tên hiển thị (applied 2026-11-12) ====
-- Revoke cross-user community/feed RPCs and allow non-unique personal display names ("Tên", 1..50 chars).
revoke execute on function public.vietlott_community(date), public.vietlott_feed(int) from public, anon, authenticated;
drop index if exists public.vietlott_profiles_nickname_ci;
alter table public.vietlott_profiles drop constraint if exists vietlott_profiles_nickname_check;
alter table public.vietlott_profiles drop constraint if exists vietlott_profiles_name_len;
alter table public.vietlott_profiles
  add constraint vietlott_profiles_name_len
  check (nickname is null or char_length(btrim(nickname)) between 1 and 50);
-- ==== Security, Privacy & Hardening (applied 2026-12-15) ====
-- Private alert log (no anon/authenticated access), crawl lock, atomic sync_runs patch RPC, CHECK constraints,
-- owner-scoped ticket ID insert policy, immutable search_path fixes, and FK indexes.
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

update public.vietlott_sync_runs set summary = summary - 'alerts' where summary ? 'alerts';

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


