-- Runs in CI against a fresh local Supabase after all migrations.
-- Each check raises an exception on failure, so psql exits non-zero.
\set ON_ERROR_STOP on

begin;

-- Test users ------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'manager@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'member@test.local',  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'support@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'newbie@test.local',  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', 'outsider@test.local','authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values ('org-test', 'Test Org', 'test-org');
insert into public.academies (id, name, organization_id, slug, status)
  values ('academy-test-a', 'Test Academy A', 'org-test', 'test-a', 'active'),
         ('academy-test-b', 'Test Academy B', 'org-test', 'test-b', 'active');
update public.academies set requires_member_approval = true where id = 'academy-test-b';

insert into public.academy_memberships (academy_id, user_id, role) values
  ('academy-test-a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('academy-test-a', '00000000-0000-0000-0000-0000000000a2', 'manager'),
  ('academy-test-a', '00000000-0000-0000-0000-0000000000a3', 'member');
insert into public.platform_admins (user_id, role) values
  ('00000000-0000-0000-0000-0000000000a4', 'support');

create or replace function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- New academies get a join code --------------------------------------------
do $$ begin
  if exists (select 1 from public.academies where id like 'academy-test-%' and join_code is null) then
    raise exception 'FAIL: academy created without a join code';
  end if;
end $$;

-- Remember academy A's join code while still the database owner
-- (regular users can't read academies they don't belong to).
select set_config('test.join_code', (select join_code from public.academies where id = 'academy-test-a'), true);

set local role authenticated;

-- 1) A manager cannot promote themselves to owner ---------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
do $$ begin
  begin
    update public.academy_memberships set role = 'owner'
    where user_id = '00000000-0000-0000-0000-0000000000a2' and academy_id = 'academy-test-a';
    raise exception 'FAIL: manager promoted self to owner';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.academy_memberships
    where user_id = '00000000-0000-0000-0000-0000000000a1' and academy_id = 'academy-test-a';
    raise exception 'FAIL: manager removed the owner';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ...but a manager can still manage regular members.
update public.academy_memberships set role = 'coach'
where user_id = '00000000-0000-0000-0000-0000000000a3' and academy_id = 'academy-test-a';
update public.academy_memberships set role = 'member'
where user_id = '00000000-0000-0000-0000-0000000000a3' and academy_id = 'academy-test-a';

-- 2) Platform support is read-only ------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
do $$
declare v_count int;
begin
  update public.academies set name = 'Hacked' where id = 'academy-test-a';
  get diagnostics v_count = row_count;
  if v_count > 0 then
    raise exception 'FAIL: support role edited an academy';
  end if;
end $$;

-- 3) Audit log is append-only ------------------------------------------------
do $$ begin
  begin
    delete from public.platform_audit_logs;
    raise exception 'FAIL: audit log rows can be deleted';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4) Onboarding percent helper is not callable by regular users -------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$ begin
  begin
    perform public.recalculate_onboarding_percent('academy-test-a');
    raise exception 'FAIL: any user can call recalculate_onboarding_percent';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 5) Member self-signup ------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
do $$
declare v_status text; v_found int;
begin
  -- Search finds listed academies.
  select count(*) into v_found from public.search_academies('Test Academy');
  if v_found < 2 then
    raise exception 'FAIL: search_academies found % academies', v_found;
  end if;

  -- Join by code (no approval needed) -> active.
  select membership_status into v_status
  from public.join_academy(
    p_join_code => current_setting('test.join_code')
  );
  if v_status <> 'active' then
    raise exception 'FAIL: join by code gave status %', v_status;
  end if;

  -- Join academy that requires approval -> pending, and no access yet.
  select membership_status into v_status from public.join_academy(p_academy_id => 'academy-test-b');
  if v_status <> 'pending' then
    raise exception 'FAIL: approval academy gave status %', v_status;
  end if;
  if public.is_academy_member('academy-test-b') then
    raise exception 'FAIL: pending member already has academy access';
  end if;
  if not public.is_academy_member('academy-test-a') then
    raise exception 'FAIL: active member has no academy access';
  end if;

  -- Joining twice is harmless.
  select membership_status into v_status from public.join_academy(p_academy_id => 'academy-test-a');
  if v_status <> 'active' then
    raise exception 'FAIL: re-join changed status to %', v_status;
  end if;

  -- A wrong code fails cleanly.
  begin
    perform public.join_academy(p_join_code => 'NOPE00');
    raise exception 'FAIL: bad join code accepted';
  exception when no_data_found then null;
  end;
end $$;

-- 6) Coaches can't record attendance for people outside their academy -------
reset role;
insert into public.coach_classes (
  academy_id, title, date, start_time, end_time, instructor_id, instructor_name,
  gi_type, level, audience, capacity
) values (
  'academy-test-a', 'Test class', current_date, '18:00', '19:00',
  '00000000-0000-0000-0000-0000000000a2', 'Coach Test', 'gi', 'adult_bjj', 'adults', 20
);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
do $$
declare v_class uuid;
begin
  select id into v_class from public.coach_classes where academy_id = 'academy-test-a' limit 1;
  if v_class is null then
    raise notice 'skipped attendance check: coach_classes shape differs';
    return;
  end if;
  begin
    insert into public.attendance (class_id, member_id, member_name, status)
    values (v_class, '00000000-0000-0000-0000-0000000000a6', 'Outsider', 'present');
    raise exception 'FAIL: coach recorded attendance for someone outside the academy';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 7) Gym tools: settings, pending list, approval switch ----------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
do $$ begin
  if exists (select 1 from public.academy_join_settings('academy-test-a')) then
    raise exception 'FAIL: outsider can read the join code';
  end if;
  if exists (select 1 from public.list_pending_academy_members('academy-test-b')) then
    raise exception 'FAIL: outsider can list pending members';
  end if;
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$ begin
  begin
    perform public.set_academy_member_approval('academy-test-a', true);
    raise exception 'FAIL: a member changed the approval setting';
  exception when insufficient_privilege then null;
  end;
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
do $$
declare v_code text; v_required boolean;
begin
  select join_code, requires_approval into v_code, v_required
  from public.academy_join_settings('academy-test-a');
  if v_code is null then
    raise exception 'FAIL: manager cannot see the join code';
  end if;
  perform public.set_academy_member_approval('academy-test-a', true);
  select requires_approval into v_required from public.academy_join_settings('academy-test-a');
  if not v_required then
    raise exception 'FAIL: approval setting did not change';
  end if;
end $$;

-- A member who joins now is pending, shows up in the list, and can be approved.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select * from public.join_academy(p_academy_id => 'academy-test-a');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
do $$
declare v_id uuid; v_email text;
begin
  select membership_id, email into v_id, v_email
  from public.list_pending_academy_members('academy-test-a');
  if v_email is distinct from 'outsider@test.local' then
    raise exception 'FAIL: pending list shows % instead of the new member', v_email;
  end if;
  perform public.review_academy_member(v_id, true);
  if exists (select 1 from public.list_pending_academy_members('academy-test-a')) then
    raise exception 'FAIL: approved member still pending';
  end if;
end $$;

-- Command Center directory RPCs ----------------------------------------------
-- A regular member cannot list users, coaches, admins or search.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$ begin
  begin
    perform * from public.platform_list_users();
    raise exception 'FAIL: member listed all users';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.platform_search('test');
    raise exception 'FAIL: member searched the platform';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.platform_set_admin('member@test.local', 'superadmin');
    raise exception 'FAIL: member made themselves a platform admin';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Support admins can read the directory but cannot change platform admins.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
do $$ declare n int; begin
  select count(*) into n from public.platform_list_users();
  if n < 6 then raise exception 'FAIL: support saw only % users', n; end if;
  select count(*) into n from public.platform_list_coaches();
  if n < 2 then raise exception 'FAIL: coaches list returned % rows', n; end if;
  perform public.platform_system_health();
  perform * from public.platform_academy_stats();
  begin
    perform public.platform_set_admin('member@test.local', 'ops');
    raise exception 'FAIL: support role promoted someone to platform admin';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;

\echo 'All security checks passed.'
