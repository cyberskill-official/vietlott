-- Hội removed from the app (11/2026). Apply only after the frontend without Hội is live (the old one reads these tables).
-- The ticket insert policy refers to vietlott_my_pool_ids(), so it is rewritten first.
alter policy "vietlott tickets buy" on vietlott_tickets
  with check (owner = (select auth.uid()) and now() < vietlott_close_at(game, draw_at));
drop trigger if exists vietlott_pool_lock on vietlott_tickets;
drop function if exists vietlott_pool_lock();
alter table vietlott_tickets drop column if exists pool_id;
drop function if exists vietlott_pool_tickets(uuid);
drop function if exists vietlott_pool_roster(uuid);
drop function if exists vietlott_create_pool(text);
drop function if exists vietlott_join_pool(text);
drop trigger if exists vietlott_pool_left on vietlott_pool_members;
drop function if exists vietlott_pool_left();
drop table if exists vietlott_pool_members;
drop table if exists vietlott_pools;
drop function if exists vietlott_my_pool_ids();
