-- Vietlott Fortune — Supabase schema (Postgres 15+). Lives in the shared "playground" project, so every object is prefixed vietlott_.
-- Conventions: all timestamps are timestamptz (store UTC); draw_at is the official draw time in Asia/Ho_Chi_Minh (+07:00).
-- Games: power655, mega645, lotto535, max3d, max3dpro, bingo18. Max 3D+ has NO rows of its own: it settles on max3d draws.

create type vietlott_game_code as enum ('power655','mega645','lotto535','max3d','max3dpro','bingo18');
create type vietlott_verify_status as enum ('official','verified','single','conflict','mirror');
-- 'mirror' (added later with: alter type vietlott_verify_status add value 'mirror'): only GitHub mirrors agree, no web source yet; provisional like 'single'.
create type vietlott_ticket_status as enum ('open','unverified','provisional','settled','conflict');

-- One row per draw. "numbers" is the canonical result:
--   power655: [n1..n6 (sorted), special]   mega645: [n1..n6 (sorted)]   lotto535: [n1..n5 (sorted), special 1-12]
--   max3d/max3dpro: 20 three-digit strings in official order [DB1,DB2,G1x4,G2x6,G3x8]   bingo18: [d1,d2,d3]
create table vietlott_draws (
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
create index vietlott_draws_game_date on vietlott_draws (game, draw_date, draw_time);

-- Every source observation, never deleted: the audit trail behind "status".
create table vietlott_draw_sources (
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
create table vietlott_tickets (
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
create index vietlott_tickets_owner_date on vietlott_tickets (owner, draw_date desc);

-- Materialised settlement (recomputed by the crawler after every verified draw).
create table vietlott_settlements (
  ticket_id    text primary key references vietlott_tickets(id) on delete cascade,
  status       vietlott_ticket_status not null,
  prize_label  text,
  prize_rule   bigint,                        -- amount from the prize table (null for jackpot / split draws)
  prize_after_tax bigint,
  draw_status  vietlott_verify_status,
  settled_at   timestamptz not null default now()
);

-- Single-row user settings (mirrors the artifact's settings/main document).
create table vietlott_settings (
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
create table vietlott_sync_runs (
  id          bigserial primary key,
  ran_at      timestamptz not null default now(),
  summary     jsonb not null
);

-- Any signed-in account may use the app (Auth is shared with the other apps in this project; an account there sees only
-- public draws and its own rows here). Entering manual results changes shared data (everyone's consensus), so it is limited
-- to the allowlist below. Add a member:  insert into vietlott_members values ('x@y');
create table vietlott_members (email text primary key);
insert into vietlott_members values ('anh.trinh@phoenix-dx.com'), ('zintaen@gmail.com');
alter table vietlott_members enable row level security;   -- no policies: read only through vietlott_is_member()
create function vietlott_is_member() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.vietlott_members where email = coalesce(auth.jwt() ->> 'email', '')) $$;

-- Row-level security. The crawler uses the service-role key (bypasses RLS) from CI only.
alter table vietlott_draws enable row level security;
alter table vietlott_draw_sources enable row level security;
alter table vietlott_tickets enable row level security;
alter table vietlott_settlements enable row level security;
alter table vietlott_settings enable row level security;
alter table vietlott_sync_runs enable row level security;
create policy "vietlott read draws" on vietlott_draws for select to authenticated using (true);
create policy "vietlott read sources" on vietlott_draw_sources for select to authenticated using (true);
create policy "vietlott read runs" on vietlott_sync_runs for select to authenticated using (true);
-- Tickets: buy/undo only before sale closes; afterwards only actual_won/note are editable (handoff §7).
create or replace function vietlott_close_at(g text, at timestamptz) returns timestamptz language sql immutable as
$$ select at - case g when 'lotto535' then interval '30 minutes' when 'bingo18' then interval '1 minute' else interval '15 minutes' end $$;
create policy "vietlott tickets read" on vietlott_tickets for select to authenticated using (owner = (select auth.uid()));
create policy "vietlott tickets buy" on vietlott_tickets for insert to authenticated
  with check (owner = (select auth.uid()) and now() < vietlott_close_at(game, draw_at));
create policy "vietlott tickets undo" on vietlott_tickets for delete to authenticated
  using (owner = (select auth.uid()) and now() < vietlott_close_at(game, draw_at));
create policy "vietlott tickets edit" on vietlott_tickets for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
revoke update on vietlott_tickets from authenticated, anon;
grant update (actual_won, note) on vietlott_tickets to authenticated;
create policy "vietlott own settlements" on vietlott_settlements for select to authenticated
  using (exists (select 1 from vietlott_tickets t where t.id = ticket_id and t.owner = (select auth.uid())));
create policy "vietlott own settings" on vietlott_settings for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
-- Manual results entered in the UI go through draw_sources (insert only; the crawler re-derives status on its next run):
create policy "vietlott manual sources" on vietlott_draw_sources for insert to authenticated
  with check ((select vietlott_is_member()) and source in ('official:vietlott.vn','official:vietlott-sms','manual','press'));

-- Plan settings as they were in force per month, so a budget/plan change never re-plans a past month.
-- One row per save (effective from that VN date); the planner uses, for month M, the latest row dated on or before M's last day.
create table vietlott_settings_history (
  owner          uuid not null default auth.uid(),
  effective_from date not null,
  settings       jsonb not null,            -- {budget, buyTime, plan}
  saved_at       timestamptz not null default now(),
  primary key (owner, effective_from)
);
alter table vietlott_settings_history enable row level security;
create policy "vietlott own settings history" on vietlott_settings_history for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
