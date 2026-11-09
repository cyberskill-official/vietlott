-- Fee + multi-stake (applied 2026-11-09). Max 3D family sells in multiples of 10.000 đ (prizes scale, see crawler settle);
-- payment fee (MoMo 3%) is per ticket so changing the setting never rewrites past costs.
alter table vietlott_tickets add column fee integer not null default 0 check (fee >= 0);
alter table vietlott_tickets add constraint vietlott_tickets_stake_10k check (stake > 0 and stake % 10000 = 0);
alter table vietlott_settings add column fee_pct real not null default 0 check (fee_pct >= 0 and fee_pct < 100);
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
