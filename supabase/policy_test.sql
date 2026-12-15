-- RLS policy test: runs as the owner and as a stranger inside one DO block and ends with RAISE, so everything rolls back.
-- Run:  supabase db query --linked --project-ref lvnzcwjxreamelewdwql -f supabase/policy_test.sql   -> the "error" text is the report.
do $t$
declare
  owner_id uuid := 'e02c11f2-0c87-44ff-a15a-f17e8c94e0f8';  -- anh.trinh@phoenix-dx.com (member)
  other_id uuid := '40d96a6f-4523-4507-a11d-a9f706ae764d';  -- a stranger (not a member; zintaen@gmail.com is a member)
  id_future text := 't_future_' || owner_id::text;
  id_late text := 't_late_' || owner_id::text;
  id_too_old text := 't_too_old_' || owner_id::text;
  id_old text := 't_old_' || owner_id::text;
  id_other text := 't_other_' || other_id::text;
  id_squat text := 'mega645_2099-01-01_' || owner_id::text;
  rep text := ''; n int; ok boolean;
begin
  -- profiles reference auth.users: give the two test ids an Auth row (rolled back with everything else)
  insert into auth.users (id, email) values (owner_id, 'policy-owner@example.com'), (other_id, 'policy-stranger@example.com') on conflict do nothing;
  -- act as the owner
  perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'email', 'anh.trinh@phoenix-dx.com', 'email_verified', true, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values (id_future, 'mega645', 'x', current_date, 0, now() + interval '2 hours', '{"nums":[1,2,3,4,5,6]}', 'test');
  rep := rep || E'\n1 owner buy before close: OK';
  insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values (id_late, 'mega645', 'x_late', current_date, 0, now() - interval '1 hour', '{"nums":[1,2,3,4,5,6]}', 'test');
  rep := rep || E'\n2a owner retroactive buy within 30d: OK';
  begin
    insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values (id_too_old, 'mega645', 'x_old', current_date - 31, 0, now() - interval '31 days', '{"nums":[1,2,3,4,5,6]}', 'test');
    rep := rep || E'\n2b owner buy older than 30d: FAIL (accepted)';
  exception when others then rep := rep || E'\n2b owner buy older than 30d: refused (' || sqlerrm || ')'; end;
  update vietlott_tickets set pick = '{"nums":[2,3,4,5,6,7]}' where id = id_future; get diagnostics n = row_count;
  rep := rep || E'\n3a owner edits pick before close: ' || case when n = 1 then 'OK' else 'FAIL' end;
  update vietlott_tickets set pick = '{"nums":[3,4,5,6,7,8]}' where id = id_late; get diagnostics n = row_count;
  rep := rep || E'\n3b owner edits pick on late ticket: ' || case when n = 1 then 'OK' else 'FAIL' end;
  insert into vietlott_draw_sources (game, draw_id, source, numbers, draw_date) values ('mega645', 999999, 'manual', '[1,2,3,4,5,6]', current_date);
  rep := rep || E'\n5 owner (member) inserts manual source: OK';
  -- act as an unverified member
  perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'email', 'anh.trinh@phoenix-dx.com', 'email_verified', false, 'role', 'authenticated')::text, true);
  begin
    insert into vietlott_draw_sources (game, draw_id, source, numbers, draw_date) values ('mega645', 999997, 'manual', '[1,2,3,4,5,6]', current_date);
    rep := rep || E'\n6 unverified member inserts manual source: FAIL (accepted)';
  exception when others then rep := rep || E'\n6 unverified member inserts manual source: refused (' || sqlerrm || ')'; end;
  perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'email', 'anh.trinh@phoenix-dx.com', 'email_verified', true, 'role', 'authenticated')::text, true);
  -- a pre-cutoff ticket planted by the service role (confirmed before close_at, now past close_at): pick is locked & undo is refused, while actual_won stays editable
  reset role;
  insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, confirmed_at, pick, method, owner)
  values (id_old, 'mega645', 'x', current_date, 0, now() - interval '1 hour', now() - interval '3 hours', '{"nums":[1,2,3,4,5,6]}', 'test', owner_id);
  set local role authenticated;
  begin
    update vietlott_tickets set pick = '{"nums":[9,9,9,9,9,9]}' where id = id_old;
    rep := rep || E'\n3c owner edits locked pick after close: FAIL (accepted)';
  exception when others then rep := rep || E'\n3c owner edits locked pick after close: refused (' || sqlerrm || ')'; end;
  update vietlott_tickets set actual_won = 5 where id = id_old; get diagnostics n = row_count;
  rep := rep || E'\n4 owner edits actual_won after close: ' || case when n = 1 then 'OK' else 'FAIL' end;
  delete from vietlott_tickets where id = id_old; get diagnostics n = row_count;
  rep := rep || E'\n7a owner undo locked ticket after close: ' || case when n = 0 then 'refused (0 rows)' else 'FAIL' end;
  delete from vietlott_tickets where id = id_late; get diagnostics n = row_count;
  rep := rep || E'\n7b owner undo late ticket: ' || case when n = 1 then 'OK' else 'FAIL' end;
  delete from vietlott_tickets where id = id_future; get diagnostics n = row_count;
  rep := rep || E'\n8 owner undo before close: ' || case when n = 1 then 'OK' else 'FAIL' end;
  -- act as a stranger (signed in, not a member)
  perform set_config('request.jwt.claims', json_build_object('sub', other_id, 'email', 'stranger@example.com', 'role', 'authenticated')::text, true);
  select count(*) > 0 into ok from vietlott_draws; rep := rep || E'\n9 stranger sees draws: ' || case when ok then 'OK' else 'FAIL' end;
  select count(*) > 0 into ok from vietlott_sync_runs; rep := rep || E'\n10 stranger sees sync_runs: ' || case when ok then 'OK' else 'FAIL' end;
  select count(*) into n from vietlott_tickets; rep := rep || E'\n11 stranger sees owner tickets: ' || case when n = 0 then 'none (OK)' else 'FAIL ' || n end;
  select count(*) into n from vietlott_settings; rep := rep || E'\n12 stranger sees owner settings: ' || case when n = 0 then 'none (OK)' else 'FAIL ' || n end;
  begin
    insert into vietlott_draw_sources (game, draw_id, source, numbers, draw_date) values ('mega645', 999998, 'manual', '[1,2,3,4,5,6]', current_date);
    rep := rep || E'\n13 stranger inserts manual source: FAIL (accepted)';
  exception when others then rep := rep || E'\n13 stranger inserts manual source: refused (' || sqlerrm || ')'; end;
  insert into vietlott_settings (email) values ('zintaen@gmail.com'); rep := rep || E'\n14 stranger creates own settings: OK';
  rep := rep || E'\n15a exposed vietlott_admin_owners view removed: ' || case when to_regclass('public.vietlott_admin_owners') is null then 'OK' else 'FAIL' end;
  begin
    perform * from vietlott_get_admin_owners();
    rep := rep || E'\n15b stranger calls vietlott_get_admin_owners: FAIL (accepted)';
  exception when others then rep := rep || E'\n15b stranger calls vietlott_get_admin_owners: refused (' || sqlerrm || ')'; end;
  begin
    perform * from vietlott_alert_log limit 1;
    rep := rep || E'\n15c stranger queries vietlott_alert_log: FAIL (accepted)';
  exception when others then rep := rep || E'\n15c stranger queries vietlott_alert_log: refused (' || sqlerrm || ')'; end;
  begin
    insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values (id_squat, 'mega645', '2099-01-01', current_date + 1, 0, now() + interval '2 hours', '{"nums":[1,2,3,4,5,6]}', 'test');
    rep := rep || E'\n15d stranger squats owner ticket ID: FAIL (accepted)';
  exception when others then rep := rep || E'\n15d stranger squats owner ticket ID: refused (' || sqlerrm || ')'; end;
  begin
    insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values ('bad_' || other_id::text, 'bogus_game', 'x', current_date, 0, now() + interval '2 hours', '{"nums":[1,2,3,4,5,6]}', 'test');
    rep := rep || E'\n15e invalid game constraint enforced: FAIL (accepted)';
  exception when others then rep := rep || E'\n15e invalid game constraint enforced: refused (' || sqlerrm || ')'; end;
  begin
    update vietlott_settings set reminder_min = 99999 where owner = other_id;
    rep := rep || E'\n15f invalid reminder_min constraint enforced: FAIL (accepted)';
  exception when others then rep := rep || E'\n15f invalid reminder_min constraint enforced: refused (' || sqlerrm || ')'; end;
  begin
    insert into vietlott_push (endpoint, owner, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/test-endpoint', other_id, 'short', 'short');
    rep := rep || E'\n15g invalid push keys length constraint enforced: FAIL (accepted)';
  exception when others then rep := rep || E'\n15g invalid push keys length constraint enforced: refused (' || sqlerrm || ')'; end;
  insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values (id_other, 'mega645', 'x', current_date, 0, now() + interval '2 hours', '{"nums":[1,2,3,4,5,6]}', 'test');
  select count(*) into n from vietlott_tickets; rep := rep || E'\n16 stranger sees own tickets: ' || case when n = 1 then 'OK' else 'FAIL ' || n end;
  -- back to the owner: the stranger's ticket must be invisible
  perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'email', 'anh.trinh@phoenix-dx.com', 'email_verified', true, 'role', 'authenticated')::text, true);
  select count(*) into n from vietlott_tickets where id = id_other; rep := rep || E'\n17 owner sees stranger ticket: ' || case when n = 0 then 'none (OK)' else 'FAIL' end;
  -- single-player privacy: cross-user RPCs are blocked and duplicate personal names ("Tên") do not collide
  perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'email', 'anh.trinh@phoenix-dx.com', 'email_verified', true, 'role', 'authenticated')::text, true);
  insert into vietlott_profiles (owner, nickname, share_wins) values (owner_id, 'Minh', false)
    on conflict (owner) do update set nickname = excluded.nickname, share_wins = false;
  perform set_config('request.jwt.claims', json_build_object('sub', other_id, 'email', 'stranger@example.com', 'role', 'authenticated')::text, true);
  insert into vietlott_profiles (owner, nickname, share_wins) values (other_id, 'Minh', false)
    on conflict (owner) do update set nickname = excluded.nickname, share_wins = false;
  begin
    perform vietlott_community(current_date);
    rep := rep || E'\n18a stranger calls vietlott_community: FAIL (accepted)';
  exception when others then rep := rep || E'\n18a stranger calls vietlott_community: refused (' || sqlerrm || ')'; end;
  begin
    perform vietlott_feed(10);
    rep := rep || E'\n18b stranger calls vietlott_feed: FAIL (accepted)';
  exception when others then rep := rep || E'\n18b stranger calls vietlott_feed: refused (' || sqlerrm || ')'; end;
  -- Xóa tài khoản: the stranger deletes their own account; their rows and Auth user go, the owner's stay
  perform set_config('request.jwt.claims', json_build_object('sub', other_id, 'email', 'stranger@example.com', 'role', 'authenticated')::text, true);
  perform vietlott_delete_me();
  reset role;
  ok := not exists (select 1 from auth.users where id = other_id) and not exists (select 1 from vietlott_tickets where owner = other_id)
        and not exists (select 1 from vietlott_favorite_picks where owner = other_id)
        and not exists (select 1 from vietlott_settings where owner = other_id) and exists (select 1 from vietlott_tickets where owner = owner_id);
  rep := rep || E'\n19 stranger deletes own account (rows and Auth user), owner untouched: ' || case when ok then 'OK' else 'FAIL' end;
  set local role anon;
  begin
    perform vietlott_delete_me();
    rep := rep || E'\n20a anon calls delete_me: FAIL (accepted)';
  exception when others then rep := rep || E'\n20a anon calls delete_me: refused (' || sqlerrm || ')'; end;
  begin
    perform vietlott_is_member();
    rep := rep || E'\n20b anon calls vietlott_is_member: FAIL (accepted)';
  exception when others then rep := rep || E'\n20b anon calls vietlott_is_member: refused (' || sqlerrm || ')'; end;
  begin
    perform * from vietlott_get_admin_owners();
    rep := rep || E'\n20c anon calls vietlott_get_admin_owners: FAIL (accepted)';
  exception when others then rep := rep || E'\n20c anon calls vietlott_get_admin_owners: refused (' || sqlerrm || ')'; end;
  begin
    perform * from vietlott_alert_log limit 1;
    rep := rep || E'\n20d anon queries vietlott_alert_log: FAIL (accepted)';
  exception when others then rep := rep || E'\n20d anon queries vietlott_alert_log: refused (' || sqlerrm || ')'; end;
  select count(*) into n from vietlott_sync_runs where summary ? 'alerts';
  rep := rep || E'\n21 public vietlott_sync_runs scrubbed of alerts PII: ' || case when n = 0 then 'OK' else 'FAIL ' || n end;
  reset role;
  raise exception 'ROLLED BACK. Results:%', rep;
end $t$;
