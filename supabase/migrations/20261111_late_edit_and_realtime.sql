-- Migration: Sửa/xóa vé ghi bù & Realtime kết quả (2026-11-11)
-- Safe to run standalone in Supabase SQL Editor (100% idempotent).
-- 1. Allows editing or deleting retroactively recorded ("ghi bù") tickets while keeping pre-cutoff tickets locked after close_at.
-- 2. Clears stale settlements automatically when a ticket's numbers/stake/draw change.
-- 3. Enables Supabase Realtime on vietlott_draws and vietlott_settlements for instant client updates.

drop policy if exists "vietlott tickets buy" on public.vietlott_tickets;
create policy "vietlott tickets buy" on public.vietlott_tickets for insert to authenticated
  with check (owner = (select auth.uid()) and draw_at > now() - interval '30 days' and draw_at < now() + interval '45 days');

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
