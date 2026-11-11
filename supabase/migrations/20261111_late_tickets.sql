-- Migration: Ghi bù vé quên bấm (2026-11-11)
-- Safe to run standalone in Supabase SQL Editor (idempotent).
-- Allows authenticated users to record tickets retroactively within 30 days for their private ledger,
-- while keeping community shared wins in vietlott_feed strictly restricted to pre-cutoff confirmations.

drop policy if exists "vietlott tickets buy" on public.vietlott_tickets;
create policy "vietlott tickets buy" on public.vietlott_tickets for insert to authenticated
  with check (owner = (select auth.uid()) and draw_at > now() - interval '30 days' and draw_at < now() + interval '45 days');

create or replace function public.vietlott_feed(p_limit int) returns jsonb language sql stable security definer set search_path = '' as $$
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

revoke execute on function public.vietlott_feed(int) from public;
grant execute on function public.vietlott_feed(int) to anon, authenticated;
