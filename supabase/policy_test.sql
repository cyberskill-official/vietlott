-- RLS policy test: runs as the owner and as a stranger inside one DO block and ends with RAISE, so everything rolls back.
-- Run:  supabase db query --linked --project-ref lvnzcwjxreamelewdwql -f supabase/policy_test.sql   -> the "error" text is the report (24 checks).
do $t$
declare
  owner_id uuid := 'e02c11f2-0c87-44ff-a15a-f17e8c94e0f8';  -- anh.trinh@phoenix-dx.com (member)
  other_id uuid := '40d96a6f-4523-4507-a11d-a9f706ae764d';  -- a stranger (not a member; zintaen@gmail.com is a member)
  rep text := ''; n int; ok boolean; v_pool uuid; v_code text;
  procedure_as text;
begin
  -- pools and profiles reference auth.users: give the two test ids an Auth row (rolled back with everything else)
  insert into auth.users (id, email) values (owner_id, 'policy-owner@example.com'), (other_id, 'policy-stranger@example.com') on conflict do nothing;
  -- act as the owner
  perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'email', 'anh.trinh@phoenix-dx.com', 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values ('t_future', 'mega645', 'x', current_date, 0, now() + interval '2 hours', '{"nums":[1,2,3,4,5,6]}', 'test');
  rep := rep || E'\n1 owner buy before close: OK';
  begin
    insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values ('t_past', 'mega645', 'x', current_date, 0, now() - interval '1 hour', '{"nums":[1,2,3,4,5,6]}', 'test');
    rep := rep || E'\n2 owner buy after close: FAIL (accepted)';
  exception when others then rep := rep || E'\n2 owner buy after close: refused (' || sqlerrm || ')'; end;
  begin
    update vietlott_tickets set pick = '{"nums":[9,9,9,9,9,9]}' where id = 't_future';
    rep := rep || E'\n3 owner edits pick: FAIL (accepted)';
  exception when others then rep := rep || E'\n3 owner edits pick: refused (' || sqlerrm || ')'; end;
  update vietlott_tickets set actual_won = 5 where id = 't_future'; get diagnostics n = row_count;
  rep := rep || E'\n4 owner edits actual_won: ' || case when n = 1 then 'OK' else 'FAIL' end;
  insert into vietlott_draw_sources (game, draw_id, source, numbers, draw_date) values ('mega645', 999999, 'manual', '[1,2,3,4,5,6]', current_date);
  rep := rep || E'\n5 owner (member) inserts manual source: OK';
  -- a past ticket planted by the service role, then the owner tries to undo it
  reset role;
  insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method, owner) values ('t_old', 'mega645', 'x', current_date, 0, now() - interval '1 hour', '{"nums":[1,2,3,4,5,6]}', 'test', owner_id);
  set local role authenticated;
  delete from vietlott_tickets where id = 't_old'; get diagnostics n = row_count;
  rep := rep || E'\n6 owner undo after close: ' || case when n = 0 then 'refused (0 rows)' else 'FAIL' end;
  delete from vietlott_tickets where id = 't_future'; get diagnostics n = row_count;
  rep := rep || E'\n7 owner undo before close: ' || case when n = 1 then 'OK' else 'FAIL' end;
  -- act as a stranger (signed in, not a member)
  perform set_config('request.jwt.claims', json_build_object('sub', other_id, 'email', 'stranger@example.com', 'role', 'authenticated')::text, true);
  select count(*) > 0 into ok from vietlott_draws; rep := rep || E'\n8 stranger sees draws: ' || case when ok then 'OK' else 'FAIL' end;
  select count(*) > 0 into ok from vietlott_sync_runs; rep := rep || E'\n9 stranger sees sync_runs: ' || case when ok then 'OK' else 'FAIL' end;
  select count(*) into n from vietlott_tickets; rep := rep || E'\n10 stranger sees owner tickets: ' || case when n = 0 then 'none (OK)' else 'FAIL ' || n end;
  select count(*) into n from vietlott_settings; rep := rep || E'\n11 stranger sees owner settings: ' || case when n = 0 then 'none (OK)' else 'FAIL ' || n end;
  begin
    insert into vietlott_draw_sources (game, draw_id, source, numbers, draw_date) values ('mega645', 999998, 'manual', '[1,2,3,4,5,6]', current_date);
    rep := rep || E'\n12 stranger inserts manual source: FAIL (accepted)';
  exception when others then rep := rep || E'\n12 stranger inserts manual source: refused (' || sqlerrm || ')'; end;
  insert into vietlott_settings (email) values ('zintaen@gmail.com'); rep := rep || E'\n13 stranger creates own settings: OK';
  insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values ('t_other', 'mega645', 'x', current_date, 0, now() + interval '2 hours', '{"nums":[1,2,3,4,5,6]}', 'test');
  select count(*) into n from vietlott_tickets; rep := rep || E'\n14 stranger sees own tickets: ' || case when n = 1 then 'OK' else 'FAIL ' || n end;
  -- back to the owner: the stranger's ticket must be invisible
  perform set_config('request.jwt.claims', json_build_object('sub', owner_id, 'email', 'anh.trinh@phoenix-dx.com', 'role', 'authenticated')::text, true);
  select count(*) into n from vietlott_tickets where id = 't_other'; rep := rep || E'\n15 owner sees stranger ticket: ' || case when n = 0 then 'none (OK)' else 'FAIL' end;
  -- handoff 2: pools (owner creates one and contributes an open ticket)
  v_pool := vietlott_create_pool('policy test'); select invite_code into v_code from vietlott_pools where id = v_pool;
  insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method) values ('t_pool', 'mega645', 'y', current_date, 0, now() + interval '2 hours', '{"nums":[1,2,3,4,5,6]}', 'test');
  update vietlott_tickets set pool_id = v_pool where id = 't_pool'; get diagnostics n = row_count;
  rep := rep || E'\n16 owner contributes open ticket to own pool: ' || case when n = 1 then 'OK' else 'FAIL' end;
  reset role;
  insert into vietlott_tickets (id, game, draw_key, draw_date, draw_ti, draw_at, pick, method, owner) values ('t_pool_old', 'mega645', 'z', current_date, 0, now() - interval '1 hour', '{"nums":[1,2,3,4,5,6]}', 'test', owner_id);
  set local role authenticated;
  begin
    update vietlott_tickets set pool_id = v_pool where id = 't_pool_old';
    rep := rep || E'\n17 owner contributes after close: FAIL (accepted)';
  exception when others then rep := rep || E'\n17 owner contributes after close: refused (' || sqlerrm || ')'; end;
  -- the stranger, not in the pool
  perform set_config('request.jwt.claims', json_build_object('sub', other_id, 'email', 'stranger@example.com', 'role', 'authenticated')::text, true);
  select count(*) into n from vietlott_pools; rep := rep || E'\n18 stranger sees pool / its tickets: ' || case when n = 0 and (select count(*) from vietlott_pool_tickets(v_pool)) = 0 then 'none (OK)' else 'FAIL' end;
  begin
    update vietlott_tickets set pool_id = v_pool where id = 't_other';
    rep := rep || E'\n19 stranger contributes to a pool not joined: FAIL (accepted)';
  exception when others then rep := rep || E'\n19 stranger contributes to a pool not joined: refused (' || sqlerrm || ')'; end;
  begin
    insert into vietlott_pool_members (pool_id) values (v_pool);
    rep := rep || E'\n20 stranger inserts a member row directly: FAIL (accepted)';
  exception when others then rep := rep || E'\n20 stranger inserts a member row directly: refused (' || sqlerrm || ')'; end;
  perform vietlott_join_pool(lower(v_code));
  select count(*) into n from vietlott_pool_tickets(v_pool);
  rep := rep || E'\n21 stranger joins by code, sees contributed tickets only: ' || case when n = 1 and (select count(*) from vietlott_pool_roster(v_pool)) = 2 then 'OK' else 'FAIL ' || n end;
  update vietlott_tickets set pool_id = v_pool where id = 't_other';
  delete from vietlott_pool_members where pool_id = v_pool and owner = other_id;
  select count(*) into n from vietlott_tickets where id = 't_other' and pool_id is null;
  rep := rep || E'\n22 leaving takes back an open contribution: ' || case when n = 1 then 'OK' else 'FAIL' end;
  ok := (vietlott_community(current_date) ->> 'spent_total') is null;
  rep := rep || E'\n23 money totals hidden below 3 players: ' || case when ok then 'OK' else 'FAIL' end;
  reset role;
  set local role anon;
  begin
    perform vietlott_pool_tickets(v_pool);
    rep := rep || E'\n24 anon calls pool_tickets: FAIL (accepted)';
  exception when others then rep := rep || E'\n24 anon calls pool_tickets: refused (' || sqlerrm || ')'; end;
  reset role;
  raise exception 'ROLLED BACK. Results:%', rep;
end $t$;
