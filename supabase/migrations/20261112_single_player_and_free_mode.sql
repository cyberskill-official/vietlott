-- Migration: Single-player privacy & personal display name ("Tên") (2026-11-12)
-- Safe to run standalone in Supabase SQL Editor or CI (100% idempotent).
-- 1. Revoke public/anon/authenticated RPC access to cross-user community/feed functions so users never see other accounts' existence or wins.
-- 2. Drop case-insensitive unique index on vietlott_profiles.nickname so duplicate personal names ("Tên") never collide or leak existence.
-- 3. Relax personal display name ("Tên") length constraint to 1..50 characters and turn off share_wins.

do $$ begin
  revoke execute on function public.vietlott_community(date) from public, anon, authenticated;
exception when undefined_function then null; end $$;

do $$ begin
  revoke execute on function public.vietlott_feed(int) from public, anon, authenticated;
exception when undefined_function then null; end $$;

drop index if exists public.vietlott_profiles_nickname_ci;

alter table public.vietlott_profiles drop constraint if exists vietlott_profiles_nickname_check;
alter table public.vietlott_profiles drop constraint if exists vietlott_profiles_name_len;
alter table public.vietlott_profiles
  add constraint vietlott_profiles_name_len
  check (nickname is null or char_length(btrim(nickname)) between 1 and 50);

update public.vietlott_profiles set share_wins = false where share_wins is true;
