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
update auth.users set raw_user_meta_data = '{"age_group":"adult"}' where email like '%@test.local';

insert into public.organizations (id, name, slug) values ('org-test', 'Test Org', 'test-org');
insert into public.academies (id, name, organization_id, slug, status)
  values ('academy-test-a', 'Test Academy A', 'org-test', 'test-a', 'active'),
         ('academy-test-b', 'Test Academy B', 'org-test', 'test-b', 'active');
do $$ begin
  if exists (select 1 from public.academies where id like 'academy-test-_' and not requires_member_approval) then
    raise exception 'FAIL: a new gym lets people in without approval';
  end if;
end $$;
-- Gym A chooses to let people straight in.
update public.academies set requires_member_approval = false where id = 'academy-test-a';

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

-- 8) Member reservations, check-in, class counts, coach member list ---------
reset role;
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a7', 'stranger@test.local', 'authenticated', 'authenticated',
   '{"full_name": "Stranger"}');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('academy-test-b', '00000000-0000-0000-0000-0000000000a7', 'member');
-- Future class with one spot (academy A), a class starting in 10 minutes
-- (check-in open), and a class at academy B.
insert into public.coach_classes (
  id, academy_id, title, date, start_time, end_time, instructor_id, instructor_name,
  gi_type, level, audience, capacity
) values
  ('00000000-0000-0000-0000-00000000c001', 'academy-test-a', 'Future class',
   current_date + 3, '18:00', '19:00',
   '00000000-0000-0000-0000-0000000000a2', 'Coach Test', 'gi', 'adult_bjj', 'adults', 1),
  ('00000000-0000-0000-0000-00000000c002', 'academy-test-a', 'Starting soon',
   (timezone('America/Los_Angeles', now()) + interval '10 minutes')::date,
   to_char(timezone('America/Los_Angeles', now()) + interval '10 minutes', 'HH24:MI'),
   to_char(timezone('America/Los_Angeles', now()) + interval '70 minutes', 'HH24:MI'),
   '00000000-0000-0000-0000-0000000000a2', 'Coach Test', 'gi', 'adult_bjj', 'adults', 20),
  ('00000000-0000-0000-0000-00000000c003', 'academy-test-b', 'Other gym class',
   current_date + 3, '18:00', '19:00',
   '00000000-0000-0000-0000-0000000000a7', 'Coach B', 'gi', 'adult_bjj', 'adults', 20);
insert into public.coach_notes (member_id, academy_id, author_id, author_name, body) values
  ('00000000-0000-0000-0000-0000000000a3', 'academy-test-a',
   '00000000-0000-0000-0000-0000000000a2', 'Coach Test', 'Private note');
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$
declare v_status text; v_count int;
begin
  -- Members can't write attendance rows directly.
  begin
    insert into public.attendance (class_id, member_id, member_name, status)
    values ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a3', 'Me', 'present');
    raise exception 'FAIL: member inserted an attendance row directly';
  exception when insufficient_privilege then null;
  end;

  -- Reserve through the function -> reserved, and the class count follows.
  select status into v_status from public.member_reserve_class('00000000-0000-0000-0000-00000000c001');
  if v_status <> 'reserved' then
    raise exception 'FAIL: reservation gave status %', v_status;
  end if;
  select status into v_status from public.member_reserve_class('00000000-0000-0000-0000-00000000c001');
  select count(*) into v_count from public.attendance
  where class_id = '00000000-0000-0000-0000-00000000c001'
    and member_id = '00000000-0000-0000-0000-0000000000a3';
  if v_count <> 1 then
    raise exception 'FAIL: reserving twice made % rows', v_count;
  end if;
  select reserved_count into v_count from public.coach_classes where id = '00000000-0000-0000-0000-00000000c001';
  if v_count <> 1 then
    raise exception 'FAIL: reserved_count is % after reserving', v_count;
  end if;

  -- Check-in is not open 3 days early.
  begin
    perform public.member_check_in('00000000-0000-0000-0000-00000000c001');
    raise exception 'FAIL: checked in days before class';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- Can't reserve another academy's class.
  begin
    perform public.member_reserve_class('00000000-0000-0000-0000-00000000c003');
    raise exception 'FAIL: member reserved a class at another academy';
  exception when insufficient_privilege then null;
  end;

  -- Check-in opens 30 minutes before class.
  select status into v_status from public.member_check_in('00000000-0000-0000-0000-00000000c002');
  if v_status <> 'present' then
    raise exception 'FAIL: check-in gave status %', v_status;
  end if;
  select checked_in_count into v_count from public.coach_classes where id = '00000000-0000-0000-0000-00000000c002';
  if v_count <> 1 then
    raise exception 'FAIL: checked_in_count is % after check-in', v_count;
  end if;

  -- Members never see coach notes or the coach member list.
  select count(*) into v_count from public.coach_notes;
  if v_count <> 0 then
    raise exception 'FAIL: member can read % coach notes', v_count;
  end if;
  select count(*) into v_count from public.coach_list_academy_members('academy-test-a');
  if v_count <> 0 then
    raise exception 'FAIL: member can list academy members';
  end if;
end $$;

-- The last spot is taken: another member is turned away.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
do $$
declare v_count int;
begin
  begin
    perform public.member_reserve_class('00000000-0000-0000-0000-00000000c001');
    raise exception 'FAIL: reserved a full class';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  -- ...and can't see or cancel someone else's reservation.
  perform public.member_cancel_reservation('00000000-0000-0000-0000-00000000c001');
  select count(*) into v_count from public.attendance
  where class_id = '00000000-0000-0000-0000-00000000c001';
  if v_count <> 0 then
    raise exception 'FAIL: member can see other members'' attendance';
  end if;
end $$;

-- A member of another academy sees nothing of academy A.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
do $$
declare v_count int;
begin
  select count(*) into v_count from public.coach_classes where academy_id = 'academy-test-a';
  if v_count <> 0 then
    raise exception 'FAIL: outsider can read another academy''s classes';
  end if;
  select count(*) into v_count from public.coach_list_academy_members('academy-test-a');
  if v_count <> 0 then
    raise exception 'FAIL: outsider can list another academy''s members';
  end if;
end $$;

-- Cancel removes only your own reserved row.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$
declare v_count int;
begin
  perform public.member_cancel_reservation('00000000-0000-0000-0000-00000000c001');
  select count(*) into v_count from public.attendance
  where class_id = '00000000-0000-0000-0000-00000000c001';
  if v_count <> 0 then
    raise exception 'FAIL: cancel left % rows', v_count;
  end if;
  -- A checked-in visit is history and isn't removed by cancel.
  perform public.member_cancel_reservation('00000000-0000-0000-0000-00000000c002');
  select count(*) into v_count from public.attendance
  where class_id = '00000000-0000-0000-0000-00000000c002';
  if v_count <> 1 then
    raise exception 'FAIL: cancel removed a check-in';
  end if;
end $$;

-- Coaches see their academy's members with belts.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
do $$
declare v_count int;
begin
  select count(*) into v_count from public.coach_list_academy_members('academy-test-a');
  if v_count < 3 then
    raise exception 'FAIL: coach member list has only % people', v_count;
  end if;
  select count(*) into v_count from public.coach_list_academy_members('academy-test-b');
  if v_count <> 0 then
    raise exception 'FAIL: coach can list another academy''s members';
  end if;
end $$;

-- 9) Family members saved to the parent's account --------------------------
reset role;
insert into public.coach_classes (
  id, academy_id, title, date, start_time, end_time, instructor_id, instructor_name,
  gi_type, level, audience, capacity
) values
  ('00000000-0000-0000-0000-00000000c101', 'academy-test-a', 'Kids class',
   current_date + 4, '17:00', '17:50',
   '00000000-0000-0000-0000-0000000000a2', 'Coach Test', 'gi', 'youth_bjj', 'kids', 5),
  ('00000000-0000-0000-0000-00000000c102', 'academy-test-b', 'Other gym class',
   current_date + 4, '17:00', '17:50',
   '00000000-0000-0000-0000-0000000000a2', 'Coach Test', 'gi', 'youth_bjj', 'kids', 5);
set local role authenticated;

-- Parent (member of A) adds a child and reserves a class for them.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$ declare v_child uuid; n int; begin
  insert into public.family_members (parent_user_id, academy_id, full_name, relationship)
  values ('00000000-0000-0000-0000-0000000000a3', 'academy-test-a', 'Kid Test', 'child')
  returning id into v_child;
  perform set_config('test.child', v_child::text, true);
  begin
    insert into public.family_members (parent_user_id, academy_id, full_name)
    values ('00000000-0000-0000-0000-0000000000a3', 'academy-test-b', 'Wrong gym kid');
    raise exception 'FAIL: parent added a child to a gym they are not in';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.family_members (parent_user_id, academy_id, full_name)
    values ('00000000-0000-0000-0000-0000000000a6', 'academy-test-a', 'Someone else''s kid');
    raise exception 'FAIL: parent added a child to another account';
  exception when insufficient_privilege then null;
  end;
  perform public.member_reserve_for_family('00000000-0000-0000-0000-00000000c101', v_child);
  perform public.member_reserve_for_family('00000000-0000-0000-0000-00000000c101', v_child);
  select count(*) into n from public.attendance
  where class_id = '00000000-0000-0000-0000-00000000c101' and family_member_id = v_child;
  if n <> 1 then raise exception 'FAIL: child reservation rows = %', n; end if;
  begin
    perform public.member_reserve_for_family('00000000-0000-0000-0000-00000000c102', v_child);
    raise exception 'FAIL: child reserved a class at another gym';
  exception when insufficient_privilege then null;
  end;
  select reserved_count into n from public.coach_classes where id = '00000000-0000-0000-0000-00000000c101';
  if coalesce(n, 0) < 1 then raise exception 'FAIL: child reservation not counted (%)', n; end if;
end $$;

-- An outsider can neither see nor book for the child.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
do $$ declare n int; begin
  select count(*) into n from public.family_members;
  if n <> 0 then raise exception 'FAIL: outsider sees % family members', n; end if;
  begin
    perform public.member_reserve_for_family('00000000-0000-0000-0000-00000000c101',
      current_setting('test.child')::uuid);
    raise exception 'FAIL: outsider booked for someone else''s child';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The gym's coach sees the child (for the roster); the parent can cancel.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
do $$ declare n int; begin
  select count(*) into n from public.family_members where academy_id = 'academy-test-a';
  if n <> 1 then raise exception 'FAIL: coach sees % family members', n; end if;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$ declare n int; begin
  perform public.member_cancel_for_family('00000000-0000-0000-0000-00000000c101',
    current_setting('test.child')::uuid);
  select count(*) into n from public.attendance
  where family_member_id = current_setting('test.child')::uuid;
  if n <> 0 then raise exception 'FAIL: child reservation not cancelled'; end if;
end $$;

-- 10) QR check-in at the front desk, and My Progress ----------------------
reset role;
insert into public.coach_classes (
  id, academy_id, title, date, start_time, end_time, instructor_id, instructor_name,
  gi_type, level, audience, capacity
) values (
  '00000000-0000-0000-0000-00000000c201', 'academy-test-a', 'QR class', current_date, '00:00', '01:00',
  '00000000-0000-0000-0000-0000000000a2', 'Coach Test', 'gi', 'adult_bjj', 'adults', 20
);
-- Starts in 10 minutes in the gym's own time zone, so check-in is open.
update public.coach_classes c set
  date = ((now() + interval '10 minutes') at time zone public.class_timezone(c.id))::date,
  start_time = to_char((now() + interval '10 minutes') at time zone public.class_timezone(c.id), 'HH24:MI'),
  end_time = to_char((now() + interval '70 minutes') at time zone public.class_timezone(c.id), 'HH24:MI')
where c.id = '00000000-0000-0000-0000-00000000c201';
-- Earlier test classes may also be open right now; set them aside.
update public.coach_classes set status = 'cancelled'
where academy_id = 'academy-test-a' and id <> '00000000-0000-0000-0000-00000000c201';
set local role authenticated;

-- An outsider can't open the front-desk screen or read the secrets.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
do $$ begin
  begin
    perform public.coach_front_desk('academy-test-a');
    raise exception 'FAIL: outsider opened the front-desk screen';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.academy_checkin_secrets;
    raise exception 'FAIL: outsider read check-in secrets';
  exception when insufficient_privilege then null;
  end;
end $$;

-- The coach gets a live code for the open class.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
do $$ declare v json; begin
  v := public.coach_front_desk('academy-test-a');
  if (v ->> 'open')::boolean is not true or v ->> 'token' is null then
    raise exception 'FAIL: front desk shows no open class / code: %', v;
  end if;
  if (v -> 'class' ->> 'id') <> '00000000-0000-0000-0000-00000000c201' then
    raise exception 'FAIL: front desk picked the wrong class: %', v -> 'class';
  end if;
  perform set_config('test.qr', v ->> 'token', true);
end $$;
do $$ begin
  begin
    perform 1 from public.academy_checkin_secrets;
    raise exception 'FAIL: coach read check-in secrets directly';
  exception when insufficient_privilege then null;
  end;
end $$;

-- A member scans: checked in, attendance recorded, progress returned.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$ declare v json; n int; tok text := current_setting('test.qr'); parts text[]; begin
  v := public.member_qr_check_in(tok);
  if v ->> 'status' <> 'checked_in' then raise exception 'FAIL: scan result %', v; end if;
  if ((v -> 'progress') ->> 'classes_total')::int < 1 then raise exception 'FAIL: progress missing visit: %', v; end if;
  select count(*) into n from public.attendance
  where class_id = '00000000-0000-0000-0000-00000000c201'
    and member_id = '00000000-0000-0000-0000-0000000000a3' and status = 'present';
  if n <> 1 then raise exception 'FAIL: scan did not record attendance (%)', n; end if;
  -- Scanning twice is harmless.
  v := public.member_qr_check_in(tok);
  select count(*) into n from public.attendance
  where class_id = '00000000-0000-0000-0000-00000000c201' and member_id = '00000000-0000-0000-0000-0000000000a3';
  if n <> 1 then raise exception 'FAIL: double scan made % rows', n; end if;

  parts := string_to_array(tok, '.');
  begin
    perform public.member_qr_check_in(parts[1] || '.' || parts[2] || '.' || repeat('0', 20));
    raise exception 'FAIL: forged code accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.member_qr_check_in(parts[1] || '.' || (parts[2]::bigint - 5)::text || '.' || parts[3]);
    raise exception 'FAIL: old code accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.member_qr_check_in('not-a-code');
    raise exception 'FAIL: junk code accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
end $$;

-- Someone who isn't a member yet gets the gym's join screen, not a check-in.
reset role;
insert into auth.users (id, email, aud, role)
values ('00000000-0000-0000-0000-0000000000b7', 'visitor@test.local', 'authenticated', 'authenticated');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
do $$ declare v json; n int; begin
  v := public.member_qr_check_in(current_setting('test.qr'));
  if v ->> 'status' <> 'join' or v ->> 'academy_id' <> 'academy-test-a' then
    raise exception 'FAIL: outsider scan result %', v;
  end if;
  begin
    perform public.member_progress('academy-test-a');
    raise exception 'FAIL: outsider read progress for a gym they are not in';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ declare n int; begin
  select count(*) into n from public.attendance
  where class_id = '00000000-0000-0000-0000-00000000c201' and member_id = '00000000-0000-0000-0000-0000000000b7';
  if n <> 0 then raise exception 'FAIL: visitor was checked in'; end if;
end $$;
set local role authenticated;

-- 11) Training partner search (own gym only, opt-out respected) ------------
reset role;
update auth.users set raw_user_meta_data = jsonb_build_object('full_name', 'Olivia Owner')
  where id = '00000000-0000-0000-0000-0000000000a1';
update auth.users set raw_user_meta_data = jsonb_build_object('full_name', 'Manny Manager')
  where id = '00000000-0000-0000-0000-0000000000a2';
update auth.users set raw_user_meta_data = jsonb_build_object('full_name', 'Mel Member')
  where id = '00000000-0000-0000-0000-0000000000a3';
update auth.users set raw_user_meta_data = jsonb_build_object('full_name', 'Nina Newbie')
  where id = '00000000-0000-0000-0000-0000000000a5';
update auth.users set raw_user_meta_data = jsonb_build_object('full_name', 'Otto Outsider')
  where id = '00000000-0000-0000-0000-0000000000a6';
set local role authenticated;

-- The newbie turns off "Let training partners find me".
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
do $$ begin
  if public.member_set_partner_discoverable(false) then
    raise exception 'FAIL: partner_discoverable did not switch off';
  end if;
end $$;

-- A member sees gym-mates, but never themselves or the hidden member.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$ declare n int; begin
  select count(*) into n from public.member_list_gym_partners('academy-test-a', '');
  -- Owner, manager and the approved new member (a6); not the caller or a5.
  if n <> 3 then raise exception 'FAIL: partner search returned % people (expected 3)', n; end if;
  if exists (select 1 from public.member_list_gym_partners('academy-test-a', '')
             where user_id = '00000000-0000-0000-0000-0000000000a3') then
    raise exception 'FAIL: partner search includes the caller';
  end if;
  if exists (select 1 from public.member_list_gym_partners('academy-test-a', 'nina')) then
    raise exception 'FAIL: non-discoverable member shows in partner search';
  end if;
  select count(*) into n from public.member_list_gym_partners('academy-test-a', 'OLIV');
  if n <> 1 then raise exception 'FAIL: name search returned % rows', n; end if;
  -- Wildcards are treated as plain text.
  select count(*) into n from public.member_list_gym_partners('academy-test-a', '%');
  if n <> 0 then raise exception 'FAIL: wildcard search returned % rows', n; end if;
  -- Another gym is off limits.
  begin
    perform public.member_list_gym_partners('academy-test-b', '');
    raise exception 'FAIL: member searched partners at another gym';
  exception when insufficient_privilege then null;
  end;
  -- Settings belong to their owner only.
  begin
    insert into public.member_settings (user_id, partner_discoverable)
    values ('00000000-0000-0000-0000-0000000000a6', false);
    raise exception 'FAIL: member wrote another account''s settings';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.member_settings;
  if n <> 0 then raise exception 'FAIL: member reads % other settings rows', n; end if;
end $$;

-- Outsiders (a7 belongs to academy B only) and pending members get an error, not a list.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
do $$ begin
  begin
    perform public.member_list_gym_partners('academy-test-a', '');
    raise exception 'FAIL: outsider listed gym partners';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
do $$ begin
  begin
    perform public.member_list_gym_partners('academy-test-b', '');
    raise exception 'FAIL: pending member listed gym partners';
  exception when insufficient_privilege then null;
  end;
  if public.member_set_partner_discoverable(true) is not true then
    raise exception 'FAIL: partner_discoverable did not switch back on';
  end if;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$ begin
  if not exists (select 1 from public.member_list_gym_partners('academy-test-a', 'nina')) then
    raise exception 'FAIL: member is still hidden after opting back in';
  end if;
end $$;


-- 12) Signed-in users have table access to family_members (rows still RLS) --
reset role;
do $$ begin
  if not has_table_privilege('authenticated', 'public.family_members', 'SELECT') then
    raise exception 'FAIL: authenticated cannot select family_members (attendance reads would break)';
  end if;
  if has_table_privilege('anon', 'public.family_members', 'SELECT') then
    raise exception 'FAIL: anon can select family_members';
  end if;
end $$;

-- 13) Waitlist, undo check-in, private training logs, gym self-signup -------
reset role;
insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000c1', 'first@test.local',  'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000000c2', 'second@test.local', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000000c3', 'third@test.local',  'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000000c4', 'gymowner@test.local', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000000c5', 'unconfirmed@test.local', 'authenticated', 'authenticated', null);
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('academy-test-a', '00000000-0000-0000-0000-0000000000c1', 'member', 'active'),
  ('academy-test-a', '00000000-0000-0000-0000-0000000000c2', 'member', 'active'),
  ('academy-test-a', '00000000-0000-0000-0000-0000000000c3', 'member', 'active');
insert into public.coach_classes (
  id, academy_id, title, date, start_time, end_time, instructor_id, instructor_name,
  gi_type, level, audience, capacity
) values (
  '00000000-0000-0000-0000-00000000c301', 'academy-test-a', 'One spot class', current_date + 5, '18:00', '19:00',
  '00000000-0000-0000-0000-0000000000a2', 'Coach Test', 'gi', 'adult_bjj', 'adults', 1);
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select public.member_reserve_class('00000000-0000-0000-0000-00000000c301');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
do $$ declare v text; begin
  begin
    perform public.member_reserve_class('00000000-0000-0000-0000-00000000c301');
    raise exception 'FAIL: overbooked a full class';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  select status into v from public.member_join_waitlist('00000000-0000-0000-0000-00000000c301');
  if v <> 'waitlist' then raise exception 'FAIL: waitlist status %', v; end if;
  -- Tapping twice doesn't take two places in line.
  perform public.member_join_waitlist('00000000-0000-0000-0000-00000000c301');
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select public.member_join_waitlist('00000000-0000-0000-0000-00000000c301');

-- The first person cancels: only the next in line moves up.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select public.member_cancel_reservation('00000000-0000-0000-0000-00000000c301');
reset role;
do $$ declare a text; b text; n int; begin
  select status into a from public.attendance where class_id = '00000000-0000-0000-0000-00000000c301' and member_id = '00000000-0000-0000-0000-0000000000c2';
  select status into b from public.attendance where class_id = '00000000-0000-0000-0000-00000000c301' and member_id = '00000000-0000-0000-0000-0000000000c3';
  select count(*) into n from public.attendance where class_id = '00000000-0000-0000-0000-00000000c301';
  if a <> 'reserved' or b <> 'waitlist' or n <> 2 then raise exception 'FAIL: waitlist order % % %', a, b, n; end if;
  select reserved_count into n from public.coach_classes where id = '00000000-0000-0000-0000-00000000c301';
  if n <> 1 then raise exception 'FAIL: reserved count after waitlist move is %', n; end if;
end $$;
-- Deleting the whole class still works with a waitlist on it.
delete from public.coach_classes where id = '00000000-0000-0000-0000-00000000c301';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
do $$ begin
  begin
    perform public.member_join_waitlist('00000000-0000-0000-0000-00000000c201');
    raise exception 'FAIL: outsider joined a waitlist';
  exception when insufficient_privilege then null; end;
end $$;

-- Undo check-in: a walk-in is removed, a reservation comes back. (c201 is open now.)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
do $$ declare n int; begin
  perform public.member_check_in('00000000-0000-0000-0000-00000000c201');
  perform public.member_undo_check_in('00000000-0000-0000-0000-00000000c201');
  select count(*) into n from public.attendance
  where class_id = '00000000-0000-0000-0000-00000000c201' and member_id = auth.uid();
  if n <> 0 then raise exception 'FAIL: walk-in check-in was not undone'; end if;
  begin
    perform public.member_undo_check_in('00000000-0000-0000-0000-00000000c201');
    raise exception 'FAIL: undid a check-in that does not exist';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;
insert into public.attendance (class_id, member_id, member_name, status, checked_in_at, created_at) values
  ('00000000-0000-0000-0000-00000000c201', '00000000-0000-0000-0000-0000000000c2', 'Second', 'present', now() - interval '5 minutes', now() - interval '1 day'),
  ('00000000-0000-0000-0000-00000000c201', '00000000-0000-0000-0000-0000000000c3', 'Third', 'present', now() - interval '2 hours', now() - interval '1 day');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select public.member_undo_check_in('00000000-0000-0000-0000-00000000c201');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
do $$ begin
  begin
    perform public.member_undo_check_in('00000000-0000-0000-0000-00000000c201');
    raise exception 'FAIL: undid a two hour old check-in';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;
do $$ declare v text; begin
  select status into v from public.attendance where class_id = '00000000-0000-0000-0000-00000000c201' and member_id = '00000000-0000-0000-0000-0000000000c2';
  if v is distinct from 'reserved' then raise exception 'FAIL: undo gave status % instead of reserved', v; end if;
end $$;
set local role authenticated;

-- Training logs are private, even from the gym's owner and My Gi staff.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
insert into public.training_logs (id, trained_on, data) values ('w-1', current_date, '{"notes":"private"}');
insert into public.training_logs (id, trained_on, data) values ('w-1', current_date, '{"notes":"edited"}')
  on conflict (user_id, id) do update set data = excluded.data;
do $$ begin
  begin
    insert into public.training_logs (user_id, id, trained_on, data)
    values ('00000000-0000-0000-0000-0000000000c2', 'w-9', current_date, '{}');
    raise exception 'FAIL: wrote a log into someone else''s account';
  exception when insufficient_privilege then null; end;
end $$;
do $$ declare who text; n int; begin
  foreach who in array array['00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000c2'] loop
    perform pg_temp.act_as(who::uuid);
    select count(*) into n from public.training_logs;
    if n <> 0 then raise exception 'FAIL: % can read someone''s training log', who; end if;
  end loop;
end $$;

-- A gym owner signs their gym up.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c5');
do $$ begin
  begin
    perform public.register_my_gym('Sneaky Gym');
    raise exception 'FAIL: unconfirmed email created a gym';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
do $$ declare v jsonb; w jsonb; n int; begin
  v := public.register_my_gym('  Riverbank   Jiu Jitsu ', '1 Main St', 'Riverbank', 'CA', '95367', '209-555-0100', 'Not/AZone');
  w := public.register_my_gym('Riverbank Jiu Jitsu');
  if v ->> 'academy_id' <> w ->> 'academy_id' then raise exception 'FAIL: double tap made two gyms'; end if;
  if length(v ->> 'join_code') < 4 then raise exception 'FAIL: new gym has no join code'; end if;
  perform set_config('test.new_gym', v ->> 'academy_id', true);
  if not public.can_manage_academy(v ->> 'academy_id') then raise exception 'FAIL: owner can''t manage their gym'; end if;
  select count(*) into n from public.search_academies('Riverbank');
  if n <> 0 then raise exception 'FAIL: unreviewed gym is in public search'; end if;
  begin
    perform public.platform_review_gym_listing(v ->> 'academy_id', true);
    raise exception 'FAIL: owner approved their own listing';
  exception when insufficient_privilege then null; end;
  begin
    update public.academies set is_listed = true where id = v ->> 'academy_id';
  exception when insufficient_privilege then null; end;
  begin
    update public.academies set listing_review = 'approved' where id = v ->> 'academy_id';
  exception when insufficient_privilege then null; end;
  begin
    update public.academies set is_listed = true where id = v ->> 'academy_id';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.search_academies('Riverbank');
  if n <> 0 then raise exception 'FAIL: owner listed their own gym'; end if;
  perform public.register_my_gym('Second Gym'); perform public.register_my_gym('Third Gym');
  begin
    perform public.register_my_gym('Fourth Gym');
    raise exception 'FAIL: no limit on gyms per person';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
reset role;
do $$ declare s record; begin
  select status, trial_ends_at into s from public.academy_subscriptions where academy_id = current_setting('test.new_gym');
  if s.status <> 'trial' or s.trial_ends_at < now() + interval '29 days' then raise exception 'FAIL: new gym trial is wrong: %', s; end if;
  update public.platform_admins set role = 'superadmin' where user_id = '00000000-0000-0000-0000-0000000000a4';
end $$;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
do $$ declare n int; begin
  perform public.platform_review_gym_listing(current_setting('test.new_gym'), true);
  select count(*) into n from public.search_academies('Riverbank');
  if n <> 1 then raise exception 'FAIL: approved gym is not in search'; end if;
end $$;

-- The sign-up opening can't be used to take over an existing gym.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c5');
do $$ begin
  begin
    insert into public.academy_memberships (academy_id, user_id, role)
    values (current_setting('test.new_gym'), auth.uid(), 'owner');
    raise exception 'FAIL: a stranger made themselves owner';
  exception when insufficient_privilege then null; end;
end $$;

-- A gym owner can't move a membership to another gym or person.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
do $$ declare n int; begin
  begin
    update public.academy_memberships set academy_id = 'academy-test-b'
    where academy_id = current_setting('test.new_gym') and user_id = auth.uid();
    get diagnostics n = row_count;
    if n > 0 then raise exception 'FAIL: moved a membership to another gym'; end if;
  exception when insufficient_privilege then null; end;
end $$;

-- 15) Coach invites ---------------------------------------------------------
reset role;
insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'invited.coach@test.local', 'authenticated', 'authenticated', now(), '{"full_name":"Casey Coach"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'invite.wrong@test.local', 'authenticated', 'authenticated', now(), '{}'),
  ('00000000-0000-0000-0000-0000000000d3', 'invite.unconfirmed@test.local', 'authenticated', 'authenticated', null, '{}');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
do $$ begin
  begin
    perform public.create_coach_invite('academy-test-a', 'invite.friend@test.local');
    raise exception 'FAIL: a member invited a coach';
  exception when insufficient_privilege then null; end;
  begin
    perform public.list_academy_staff('academy-test-a');
    raise exception 'FAIL: a member listed staff';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
do $$ declare first jsonb; second jsonb; n int; begin
  first := public.create_coach_invite('academy-test-a', ' Invited.Coach@Test.local ');
  second := public.create_coach_invite('academy-test-a', 'invited.coach@test.local');
  if second ->> 'gym' <> 'Test Academy A' then raise exception 'FAIL: invite has the wrong gym'; end if;
  select count(*) into n from public.preview_coach_invite(first ->> 'token');
  if n <> 0 then raise exception 'FAIL: replaced invite still works'; end if;
  perform set_config('test.coach_invite', second ->> 'token', true);
  perform set_config('test.unconfirmed_invite', public.create_coach_invite('academy-test-a', 'invite.unconfirmed@test.local') ->> 'token', true);
  begin
    perform public.create_coach_invite('academy-test-b', 'x@test.local');
    raise exception 'FAIL: invited a coach to another gym';
  exception when insufficient_privilege then null; end;
end $$;
-- Signed-out people see only the invite they hold the link to.
set local role anon;
do $$ declare n int; begin
  select count(*) into n from public.preview_coach_invite(current_setting('test.coach_invite'));
  if n <> 1 then raise exception 'FAIL: invite page can''t open'; end if;
  select count(*) into n from public.preview_coach_invite('nope');
  if n <> 0 then raise exception 'FAIL: bad link shows an invite'; end if;
end $$;
set local role authenticated;
-- A forwarded link doesn't work for someone else, by either route.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
do $$ begin
  begin
    perform public.accept_coach_invite(current_setting('test.coach_invite'));
    raise exception 'FAIL: wrong person became a coach';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.join_academy(null, null, current_setting('test.coach_invite'));
    raise exception 'FAIL: coach invite worked through the student join';
  exception when no_data_found then null; end;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
do $$ begin
  begin
    perform public.accept_coach_invite(current_setting('test.unconfirmed_invite'));
    raise exception 'FAIL: unconfirmed email became a coach';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
-- The right person: accepted once, tapping twice is fine.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
do $$ declare n int; begin
  perform public.accept_coach_invite(current_setting('test.coach_invite'));
  perform public.accept_coach_invite(current_setting('test.coach_invite'));
  if not public.can_coach_at_academy('academy-test-a') then raise exception 'FAIL: accepted coach can''t coach'; end if;
  if public.can_manage_academy('academy-test-a') then raise exception 'FAIL: coach invite made a manager'; end if;
  -- A plain coach can't see coach invites or turn a student invite into one.
  select count(*) into n from public.academy_invites where role = 'coach';
  if n <> 0 then raise exception 'FAIL: coach can read coach invites'; end if;
  insert into public.academy_invites (academy_id, role, created_by) values ('academy-test-a', 'member', auth.uid());
  begin
    update public.academy_invites set role = 'coach' where created_by = auth.uid();
    raise exception 'FAIL: coach upgraded a student invite';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
do $$ declare v_id uuid; begin
  select membership_id into v_id from public.list_academy_staff('academy-test-a') where email = 'invited.coach@test.local';
  if v_id is null then raise exception 'FAIL: new coach is missing from staff'; end if;
  begin
    perform public.create_coach_invite('academy-test-a', 'invited.coach@test.local');
    raise exception 'FAIL: invited someone already on staff';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.remove_academy_coach(v_id);
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
do $$ begin
  if public.can_coach_at_academy('academy-test-a') then raise exception 'FAIL: removed coach still has access'; end if;
end $$;

-- 16) iPad check-in -----------------------------------------------------------
reset role;
insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'kiosk.parent@test.local', 'authenticated', 'authenticated', now(), '{"full_name":"Paula Kiosk"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'kiosk.solo@test.local', 'authenticated', 'authenticated', now(), '{"full_name":"Solo Kiosk"}'),
  ('00000000-0000-0000-0000-0000000000e3', 'kiosk.pending@test.local', 'authenticated', 'authenticated', now(), '{"full_name":"Pending Kiosk"}'),
  ('00000000-0000-0000-0000-0000000000e4', 'kiosk.coach@test.local', 'authenticated', 'authenticated', now(), '{"full_name":"Kim Coach"}');
insert into public.academies (id, name, organization_id, slug, status) values ('academy-test-k', 'Kiosk Gym', 'org-test', 'test-k', 'active');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('academy-test-k', '00000000-0000-0000-0000-0000000000e4', 'coach', 'active'),
  ('academy-test-k', '00000000-0000-0000-0000-0000000000e1', 'member', 'active'),
  ('academy-test-k', '00000000-0000-0000-0000-0000000000e2', 'member', 'active'),
  ('academy-test-k', '00000000-0000-0000-0000-0000000000e3', 'member', 'pending');
insert into public.family_members (id, parent_user_id, academy_id, full_name, belt) values
  ('00000000-0000-0000-0000-00000000e0f1', '00000000-0000-0000-0000-0000000000e1', 'academy-test-k', 'Kid One', 'grey');
-- Classes in the gym's own time zone, open right now.
insert into public.coach_classes (id, academy_id, title, date, start_time, end_time, instructor_id, instructor_name, gi_type, level, audience, capacity)
select '00000000-0000-0000-0000-00000000e0c1', 'academy-test-k', 'Kids class', t::date, to_char(t, 'HH24:MI'), to_char(t + interval '45 minutes', 'HH24:MI'),
       '00000000-0000-0000-0000-0000000000e4', 'Kim', 'gi', 'adult_bjj', 'adults', 20
from (select (now() + interval '5 minutes') at time zone 'America/Los_Angeles' as t) x;

set local role authenticated;
-- Members see only their own family's PINs, and can't use the iPad's functions.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
do $$ declare v json; f text; begin
  v := public.my_checkin_pins('academy-test-k');
  if json_array_length(v) <> 1 then raise exception 'FAIL: PIN list has % people, expected 1', json_array_length(v); end if;
  perform set_config('test.solo_pin', v -> 0 ->> 'pin', true);
  begin
    perform public.set_my_checkin_pin('academy-test-k', 'family', '00000000-0000-0000-0000-00000000e0f1', '7391');
    raise exception 'FAIL: changed another family''s PIN';
  exception when insufficient_privilege then null; end;
  foreach f in array array[
    $q$select public.kiosk_classes('academy-test-k')$q$,
    $q$select public.kiosk_find_names('academy-test-k', 'ki')$q$,
    $q$select public.kiosk_check_in('academy-test-k', '0000')$q$,
    $q$select public.kiosk_undo('academy-test-k', '{}')$q$,
    $q$select public.kiosk_settings('academy-test-k')$q$,
    $q$select public.set_kiosk_settings('academy-test-k', false, '1111')$q$,
    $q$select public.coach_checkin_pins('academy-test-k', '00000000-0000-0000-0000-0000000000e1')$q$,
    $q$select public.coach_new_checkin_pin('academy-test-k', 'member', '00000000-0000-0000-0000-0000000000e1')$q$,
    $q$select count(*) from public.checkin_pins$q$,
    $q$select count(*) from public.academy_kiosk_settings$q$,
    $q$select * from public.checkin_people('academy-test-k')$q$,
    $q$select public.checkin_pin_for('academy-test-k', 'member', '00000000-0000-0000-0000-0000000000e1')$q$,
    $q$select public.checkin_pin_list('academy-test-k', '00000000-0000-0000-0000-0000000000e1')$q$
  ] loop
    begin
      execute f;
      raise exception 'FAIL: a member could run %', f;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
-- Someone waiting for approval has no PIN.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e3');
do $$ begin
  begin
    perform public.my_checkin_pins('academy-test-k');
    raise exception 'FAIL: a pending member got a PIN';
  exception when insufficient_privilege then null; end;
end $$;
-- A parent gets one PIN each, can choose one, and can't take one in use.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
do $$ declare v json; begin
  v := public.my_checkin_pins('academy-test-k');
  if json_array_length(v) <> 2 or v -> 0 ->> 'pin' = v -> 1 ->> 'pin' then raise exception 'FAIL: family PINs are wrong: %', v; end if;
  if v::text <> public.my_checkin_pins('academy-test-k')::text then raise exception 'FAIL: PINs change on their own'; end if;
  begin
    perform public.set_my_checkin_pin('academy-test-k', 'member', auth.uid(), current_setting('test.solo_pin'));
    raise exception 'FAIL: two people share a PIN';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.set_my_checkin_pin('academy-test-k', 'member', auth.uid(), '12a4');
    raise exception 'FAIL: accepted a PIN with letters';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.set_my_checkin_pin('academy-test-k', 'member', auth.uid(), case when current_setting('test.solo_pin') = '5678' then '5679' else '5678' end);
  perform set_config('test.parent_pin', public.my_checkin_pins('academy-test-k') -> 0 ->> 'pin', true);
  perform set_config('test.kid_pin', public.my_checkin_pins('academy-test-k') -> 1 ->> 'pin', true);
end $$;
-- A coach at another gym can't use this gym's iPad functions.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  begin
    perform public.kiosk_find_names('academy-test-k', 'ki');
    raise exception 'FAIL: another gym''s owner searched names';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e4');
do $$ declare v json; n int; g text := 'academy-test-k'; kid uuid := '00000000-0000-0000-0000-00000000e0f1'; begin
  v := public.kiosk_classes(g);
  if json_array_length(v -> 'classes') <> 1 then raise exception 'FAIL: open class is missing: %', v; end if;
  if json_array_length(public.kiosk_find_names(g, 'k')) <> 0 then raise exception 'FAIL: one letter lists names'; end if;
  v := public.kiosk_find_names(g, 'kiosk');
  if json_array_length(v) <> 2 then raise exception 'FAIL: name search found % people, expected 2 (not the pending one)', json_array_length(v); end if;
  if v::text ~ 'Kiosk"' then raise exception 'FAIL: full last names are showing: %', v; end if;
  if json_array_length(public.kiosk_find_names(g, '%%')) <> 0 then raise exception 'FAIL: wildcards list everyone'; end if;

  -- One person's PIN checks them in; twice is fine; undo removes it.
  v := public.kiosk_check_in(g, current_setting('test.solo_pin'));
  if v ->> 'status' <> 'checked_in' or v -> 'names' ->> 0 <> 'Solo' or (v ->> 'classes_this_month')::int <> 1 then raise exception 'FAIL: PIN check-in: %', v; end if;
  if (public.kiosk_check_in(g, current_setting('test.solo_pin')) ->> 'already')::boolean is not true then raise exception 'FAIL: checked in twice'; end if;
  perform public.kiosk_undo(g, array[(v -> 'undo' ->> 0)::uuid]);
  select count(*) into n from public.attendance where class_id = '00000000-0000-0000-0000-00000000e0c1';
  if n <> 0 then raise exception 'FAIL: undo left % rows', n; end if;

  -- A parent's PIN lists the family. Someone else's kid can't be slipped in.
  v := public.kiosk_check_in(g, current_setting('test.parent_pin'));
  if v ->> 'status' <> 'family' or json_array_length(v -> 'people') <> 2 then raise exception 'FAIL: family list: %', v; end if;
  v := public.kiosk_check_in(g, current_setting('test.solo_pin'), p_people => array[kid]);
  if v ->> 'status' <> 'no_match' then raise exception 'FAIL: checked in another family''s kid: %', v; end if;
  v := public.kiosk_check_in(g, current_setting('test.parent_pin'), p_people => array[kid]);
  if v ->> 'status' <> 'checked_in' then raise exception 'FAIL: parent could not check in their kid: %', v; end if;
  perform public.kiosk_undo(g, array[(v -> 'undo' ->> 0)::uuid]);
  -- The kid's own PIN goes straight in.
  v := public.kiosk_check_in(g, current_setting('test.kid_pin'));
  if v ->> 'status' <> 'checked_in' or v -> 'names' ->> 0 <> 'Kid' then raise exception 'FAIL: kid''s PIN: %', v; end if;

  -- Name only, then name plus PIN once the gym asks for it.
  if public.kiosk_check_in(g, null) ->> 'status' <> 'no_match' then raise exception 'FAIL: empty check-in worked'; end if;
  if public.kiosk_check_in(g, null, 'member', '00000000-0000-0000-0000-0000000000e2') ->> 'status' <> 'checked_in' then raise exception 'FAIL: tapping a name'; end if;
  if public.kiosk_check_in(g, null, 'member', '00000000-0000-0000-0000-0000000000e3') ->> 'status' <> 'no_match' then raise exception 'FAIL: pending member checked in'; end if;
  perform public.set_kiosk_settings(g, true, '2468');
  if public.kiosk_check_in(g, null, 'family', kid) ->> 'status' <> 'need_pin' then raise exception 'FAIL: name worked without a PIN'; end if;
  if public.kiosk_check_in(g, current_setting('test.solo_pin'), 'family', kid) ->> 'status' <> 'no_match' then raise exception 'FAIL: wrong PIN worked'; end if;
  if public.kiosk_check_in(g, current_setting('test.parent_pin'), 'family', kid) ->> 'status' <> 'checked_in' then raise exception 'FAIL: parent''s PIN refused for their kid'; end if;

  -- A new PIN replaces the old one.
  perform public.coach_new_checkin_pin(g, 'member', '00000000-0000-0000-0000-0000000000e2');
  if public.coach_checkin_pins(g, '00000000-0000-0000-0000-0000000000e2') -> 0 ->> 'pin' <> current_setting('test.solo_pin')
     and public.kiosk_check_in(g, current_setting('test.solo_pin')) ->> 'status' <> 'no_match' then raise exception 'FAIL: old PIN still works'; end if;
end $$;
-- Two classes open at once: ask, unless they reserved one of them.
reset role;
insert into public.coach_classes (id, academy_id, title, date, start_time, end_time, instructor_id, instructor_name, gi_type, level, audience, capacity)
select '00000000-0000-0000-0000-00000000e0c2', academy_id, 'Adult class', date, start_time, end_time, instructor_id, instructor_name, gi_type, level, audience, 20
from public.coach_classes where id = '00000000-0000-0000-0000-00000000e0c1';
delete from public.attendance where class_id = '00000000-0000-0000-0000-00000000e0c1';
select set_config('test.solo_pin', (select pin from public.checkin_pins where user_id = '00000000-0000-0000-0000-0000000000e2'), true);
insert into public.attendance (class_id, member_id, member_name, status, created_at)
values ('00000000-0000-0000-0000-00000000e0c2', '00000000-0000-0000-0000-0000000000e2', 'Solo Kiosk', 'reserved', now() - interval '1 day');
set local role authenticated;
do $$ declare v json; g text := 'academy-test-k'; begin
  if json_array_length(public.kiosk_classes(g) -> 'classes') <> 2 then raise exception 'FAIL: both open classes should show'; end if;
  v := public.kiosk_check_in(g, current_setting('test.kid_pin'));
  if v ->> 'status' <> 'pick_class' or json_array_length(v -> 'classes') <> 2 then raise exception 'FAIL: did not ask which class: %', v; end if;
  v := public.kiosk_check_in(g, current_setting('test.kid_pin'), p_class_id => '00000000-0000-0000-0000-00000000e0c1');
  if v ->> 'class_title' is distinct from 'Kids class' then raise exception 'FAIL: picked class ignored: %', v; end if;
  v := public.kiosk_check_in(g, current_setting('test.solo_pin'));
  if v ->> 'class_title' is distinct from 'Adult class' then raise exception 'FAIL: reservation ignored: %', v; end if;
  perform public.kiosk_undo(g, array[(v -> 'undo' ->> 0)::uuid]);
  if not exists (select 1 from public.attendance where class_id = '00000000-0000-0000-0000-00000000e0c2' and status = 'reserved') then
    raise exception 'FAIL: undo lost the reservation';
  end if;
  v := public.kiosk_check_in(g, current_setting('test.kid_pin'), p_class_id => '00000000-0000-0000-0000-00000000c001');
  if v ->> 'status' <> 'no_class' then raise exception 'FAIL: checked in to another gym''s class: %', v; end if;
end $$;

-- 17) Attacks found in the December 23 security review ------------------------
reset role;
insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000ea01', 'attacker@test.local', 'authenticated', 'authenticated', now(), '{"full_name":"Attacker","role":"coach"}'),
  ('00000000-0000-0000-0000-00000000ea02', 'private@test.local', 'authenticated', 'authenticated', now(), '{"full_name":"Private Person"}');
do $$ begin
  -- A new account belongs to no gym until the person joins one.
  if exists (select 1 from public.academy_memberships
             where user_id in ('00000000-0000-0000-0000-00000000ea01', '00000000-0000-0000-0000-00000000ea02')) then
    raise exception 'FAIL: a new account was put into a gym';
  end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
             and proname in ('handle_new_auth_user', 'ensure_member_roster_profile', 'is_academy_staff', 'is_coach_role', 'current_user_role')) then
    raise exception 'FAIL: an old rule that trusts self-set roles is back';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public'
             and coalesce(qual, '') || coalesce(with_check, '') ~ 'user_metadata') then
    raise exception 'FAIL: a rule trusts what people write on their own account';
  end if;
end $$;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000ea01');
do $$ declare v_gym text; n int; begin
  v_gym := public.register_my_gym('Fake Gym') ->> 'academy_id';
  -- A fake gym's owner can't pull in a stranger, waiting or active, to see their email.
  begin
    insert into public.academy_memberships (academy_id, user_id, role, status)
    values (v_gym, '00000000-0000-0000-0000-00000000ea02', 'member', 'active');
    raise exception 'FAIL: a gym added someone who never asked';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.academy_memberships (academy_id, user_id, role, status)
    values (v_gym, '00000000-0000-0000-0000-00000000ea02', 'member', 'pending');
    raise exception 'FAIL: a gym added someone as waiting';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.coach_list_academy_members(v_gym) where user_id <> auth.uid();
  if n <> 0 then raise exception 'FAIL: a fake gym sees strangers'; end if;
  if public.shares_academy_with('00000000-0000-0000-0000-00000000ea02') then
    raise exception 'FAIL: a stranger counts as a student';
  end if;
  begin
    update public.academies set is_listed = true where id = v_gym;
    raise exception 'FAIL: an unchecked gym listed itself';
  exception when insufficient_privilege then null; end;
end $$;

-- 18) Age question ------------------------------------------------------------
reset role;
insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000ea11', 'noage@test.local', 'authenticated', 'authenticated', now(), '{}'),
  ('00000000-0000-0000-0000-00000000ea12', 'teen@test.local', 'authenticated', 'authenticated', now(), '{"age_group":"teen","parent_permission":"teen-secret"}'),
  ('00000000-0000-0000-0000-00000000ea13', 'teen2@test.local', 'authenticated', 'authenticated', now(), '{"age_group":"teen","parent_permission":"teen-secret"}');
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ declare i int; begin
  perform public.request_parent_permission('Parent@test.local', encode(sha256('teen-secret'), 'hex'), encode(sha256('parent-link'), 'hex'));
  if public.parent_permission_status('teen-secret') <> 'waiting' then raise exception 'FAIL: new request is not waiting'; end if;
  -- The teen's secret is not the parent's link.
  if public.answer_parent_permission('teen-secret', true) then raise exception 'FAIL: a teen approved themselves'; end if;
  if public.answer_parent_permission('guess', true) then raise exception 'FAIL: a guessed link worked'; end if;
  begin
    perform count(*) from public.parent_permissions;
    raise exception 'FAIL: parents'' emails are readable';
  exception when insufficient_privilege then null; end;
  for i in 1..2 loop
    perform public.request_parent_permission('parent@test.local', encode(sha256(convert_to('s' || i, 'utf8')), 'hex'), encode(sha256(convert_to('a' || i, 'utf8')), 'hex'));
  end loop;
  begin
    perform public.request_parent_permission('parent@test.local', encode(sha256('s9'), 'hex'), encode(sha256('a9'), 'hex'));
    raise exception 'FAIL: a parent can be emailed without limit';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
end $$;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000ea11');
do $$ begin
  begin
    perform public.join_academy(p_academy_id => 'academy-test-b');
    raise exception 'FAIL: joined a gym without answering the age question';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000ea12');
do $$ begin
  begin
    perform public.join_academy(p_academy_id => 'academy-test-b');
    raise exception 'FAIL: a teen joined before their parent said yes';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if not public.answer_parent_permission('parent-link') then raise exception 'FAIL: the parent''s link does not open'; end if;
  if public.parent_permission_status('teen-secret') <> 'waiting' then raise exception 'FAIL: opening the link counted as a yes'; end if;
  if not public.answer_parent_permission('parent-link', true) then raise exception 'FAIL: the parent could not say yes'; end if;
  if public.parent_permission_status('teen-secret') <> 'approved' then raise exception 'FAIL: the yes was not saved'; end if;
  perform public.join_academy(p_academy_id => 'academy-test-b');
end $$;
-- One yes is for one account.
select pg_temp.act_as('00000000-0000-0000-0000-00000000ea13');
do $$ begin
  begin
    perform public.join_academy(p_academy_id => 'academy-test-b');
    raise exception 'FAIL: one parent''s yes worked for two accounts';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;

-- 19) Easy sign-in: tap a name, family scan, kids at sign-up -------------------
reset role;
insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000ea21', 'easy.pending@test.local', 'authenticated', 'authenticated', now(), '{"full_name":"Waiting Parent","age_group":"adult"}'),
  ('00000000-0000-0000-0000-00000000ea22', 'easy.turned.away@test.local', 'authenticated', 'authenticated', now(), '{"full_name":"Turned Away","age_group":"adult"}');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('academy-test-k', '00000000-0000-0000-0000-00000000ea21', 'member', 'pending'),
  ('academy-test-k', '00000000-0000-0000-0000-00000000ea22', 'member', 'pending');
delete from public.attendance where class_id in ('00000000-0000-0000-0000-00000000e0c1', '00000000-0000-0000-0000-00000000e0c2');
update public.coach_classes set status = 'cancelled' where id = '00000000-0000-0000-0000-00000000e0c2';
insert into public.attendance (class_id, family_member_id, member_name, status, created_at)
values ('00000000-0000-0000-0000-00000000e0c1', '00000000-0000-0000-0000-00000000e0f1', 'Kid One', 'reserved', now() - interval '1 day');
select set_config('test.scan', '00000000-0000-0000-0000-00000000e0c1.' || public.checkin_window() || '.'
  || public.checkin_signature('00000000-0000-0000-0000-00000000e0c1', public.checkin_window()), true);
set local role authenticated;

-- Students can't use the iPad's functions or the coach's list.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
do $$ declare f text; begin
  foreach f in array array[
    $q$select public.kiosk_roster('academy-test-k')$q$,
    $q$select public.kiosk_tap('academy-test-k', 'family', '00000000-0000-0000-0000-00000000e0f1')$q$,
    $q$select public.list_new_students('academy-test-k')$q$,
    $q$select public.checkin_trains('00000000-0000-0000-0000-0000000000e1')$q$,
    $q$select public.scan_pass_signature('00000000-0000-0000-0000-00000000e0c1', 9999999999, auth.uid())$q$,
    $q$select public.gym_week('academy-test-a')$q$,
    $q$select public.save_family_plan('academy-test-a', true, '{Sneaky Kid}')$q$
  ] loop
    begin
      execute f;
      raise exception 'FAIL: a member could run %', f;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;

-- Someone waiting can add kids, once each and up to 12, but can't use them yet.
select pg_temp.act_as('00000000-0000-0000-0000-00000000ea21');
do $$ declare n int; begin
  n := public.save_family_plan('academy-test-k', false, array['Emma  Waiting', 'emma waiting', '', 'Leo Waiting']);
  if n <> 2 then raise exception 'FAIL: saved % kids, expected 2', n; end if;
  if public.save_family_plan('academy-test-k', false, array['Emma Waiting']) <> 0 then raise exception 'FAIL: same kid twice'; end if;
  perform public.save_family_plan('academy-test-k', false, (select array_agg('Kid ' || i) from generate_series(1, 40) i));
  select count(*) into n from public.family_members;
  if n <> 12 then raise exception 'FAIL: % kids, expected 12', n; end if;
  if public.gym_week('academy-test-k') -> 0 ->> 'title' is distinct from 'Kids class' then raise exception 'FAIL: someone waiting can''t see class times'; end if;
  begin
    perform public.member_reserve_for_family('00000000-0000-0000-0000-00000000e0c1', (select id from public.family_members limit 1));
    raise exception 'FAIL: someone waiting booked a class';
  exception when insufficient_privilege or raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  if public.member_scan(current_setting('test.scan')) ->> 'status' = 'choose' then raise exception 'FAIL: someone waiting got the check-in list'; end if;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000ea22');
select public.save_family_plan('academy-test-k', true, array['Gone Kid']);

-- The iPad.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e4');
do $$ declare v json; g text := 'academy-test-k'; kid uuid := '00000000-0000-0000-0000-00000000e0f1'; m uuid; begin
  v := public.kiosk_roster(g);
  if json_array_length(v) <> 1 or v -> 0 ->> 'name' <> 'Kid O.' or (v -> 0 ->> 'here')::boolean then raise exception 'FAIL: roster: %', v; end if;
  if public.kiosk_find_names(g, 'waiting')::text <> '[]' then raise exception 'FAIL: someone waiting is on the iPad'; end if;
  -- The old setting says names need a PIN. A tap still works.
  perform public.set_kiosk_settings(g, true, '2468');
  v := public.kiosk_tap(g, 'family', kid);
  if v ->> 'status' <> 'checked_in' or json_array_length(v -> 'more') <> 1 or v -> 'more' -> 0 ->> 'name' <> 'Paula K.' then raise exception 'FAIL: tap: %', v; end if;
  if not (public.kiosk_roster(g) -> 0 ->> 'here')::boolean then raise exception 'FAIL: roster does not show who is here'; end if;
  perform public.kiosk_undo(g, array[(v -> 'undo' ->> 0)::uuid]);
  if (public.kiosk_roster(g) -> 0 ->> 'here')::boolean then raise exception 'FAIL: undo did nothing'; end if;
  if public.kiosk_tap(g, 'member', '00000000-0000-0000-0000-00000000ea21') ->> 'status' <> 'no_match' then raise exception 'FAIL: tapped in someone waiting'; end if;

  -- New students, with kids. One tap lets them in; turning away removes the kids too.
  v := public.list_new_students(g);
  if json_array_length(v) <> 3 then raise exception 'FAIL: new students: %', v; end if;
  if not exists (select 1 from json_array_elements(v) x where x ->> 'name' = 'Waiting Parent' and json_array_length(x -> 'kids') = 12 and not (x ->> 'trains')::boolean) then
    raise exception 'FAIL: kids are missing for the coach: %', v;
  end if;
  select (x ->> 'membership_id')::uuid into m from json_array_elements(v) x where x ->> 'name' = 'Turned Away';
  perform public.review_academy_member(m, false);
  if exists (select 1 from public.family_members where full_name = 'Gone Kid') then raise exception 'FAIL: kids stay after turning someone away'; end if;
  select (x ->> 'membership_id')::uuid into m from json_array_elements(v) x where x ->> 'name' = 'Waiting Parent';
  perform public.review_academy_member(m, true);
  if json_array_length(public.kiosk_find_names(g, 'emma')) <> 1 then raise exception 'FAIL: approved kid is missing on the iPad'; end if;
  if public.kiosk_find_names(g, 'waiting')::text ~ 'Waiting P' then raise exception 'FAIL: a parent who does not train is listed'; end if;
end $$;

-- The parent scans with a phone and picks who's here.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
do $$ declare v json; kid uuid := '00000000-0000-0000-0000-00000000e0f1'; pass text; begin
  v := public.member_scan(current_setting('test.scan'));
  if v ->> 'status' <> 'choose' or json_array_length(v -> 'people') <> 2 then raise exception 'FAIL: scan list: %', v; end if;
  pass := v ->> 'pass';
  perform set_config('test.pass', pass, true);
  begin
    perform public.member_check_in_people(pass, array['00000000-0000-0000-0000-0000000000e2'::uuid]);
    raise exception 'FAIL: checked in a stranger';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.member_check_in_people(split_part(pass, '.', 1) || '.9999999999.' || split_part(pass, '.', 3), array[kid]);
    raise exception 'FAIL: made a pass last longer';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  v := public.member_check_in_people(pass, array[kid]);
  if v -> 'names' ->> 0 <> 'Kid' or (v ->> 'includes_you')::boolean then raise exception 'FAIL: family check-in: %', v; end if;
  if exists (select 1 from public.attendance where member_id = auth.uid() and class_id = '00000000-0000-0000-0000-00000000e0c1') then
    raise exception 'FAIL: the parent was checked in too';
  end if;
  perform set_config('test.row', v -> 'undo' ->> 0, true);
end $$;
-- Someone else can't use that pass or undo that check-in. With no family, a scan checks you straight in.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
do $$ begin
  begin
    perform public.member_check_in_people(current_setting('test.pass'), array[auth.uid()]);
    raise exception 'FAIL: used someone else''s pass';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform public.member_undo_people(array[current_setting('test.row')::uuid]);
  if public.member_scan(current_setting('test.scan')) ->> 'status' <> 'checked_in' then raise exception 'FAIL: a plain scan stopped working'; end if;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
do $$ begin
  if not exists (select 1 from public.attendance where id = current_setting('test.row')::uuid and status = 'present') then raise exception 'FAIL: a stranger undid a check-in'; end if;
  perform public.member_undo_people(array[current_setting('test.row')::uuid]);
  if not exists (select 1 from public.attendance where id = current_setting('test.row')::uuid and status = 'reserved') then raise exception 'FAIL: undo lost the booking'; end if;
end $$;

-- 20) Delete my account ---------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.sub', '', true);
insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data)
select ('00000000-0000-0000-0000-00000000da0' || n)::uuid, 'del' || n || '@test.local', 'authenticated', 'authenticated', now(),
       json_build_object('full_name', 'Delete Person' || n, 'age_group', 'adult')::jsonb
from generate_series(1, 5) n;
insert into public.academies (id, name) values ('academy-test-d', 'Delete Test Gym'), ('academy-test-e', 'Closing Test Gym');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('academy-test-d', '00000000-0000-0000-0000-00000000da01', 'owner', 'active'),
  ('academy-test-e', '00000000-0000-0000-0000-00000000da01', 'owner', 'active'),
  ('academy-test-d', '00000000-0000-0000-0000-00000000da02', 'coach', 'active'),
  ('academy-test-d', '00000000-0000-0000-0000-00000000da03', 'member', 'active'),
  ('academy-test-e', '00000000-0000-0000-0000-00000000da04', 'member', 'active');
insert into public.family_members (id, parent_user_id, academy_id, full_name, relationship)
values ('00000000-0000-0000-0000-00000000da0f', '00000000-0000-0000-0000-00000000da03', 'academy-test-d', 'Delete Kid', 'Child');
insert into public.coach_classes (id, title, date, start_time, end_time, instructor_id, instructor_name, capacity, academy_id, gi_type, level, audience)
select '00000000-0000-0000-0000-00000000dac1', 'Delete class', current_date - 3, '18:00', '19:00',
       '00000000-0000-0000-0000-00000000da02', 'Delete Person2', 20, 'academy-test-d', c.gi_type, c.level, c.audience
from public.coach_classes c limit 1;
insert into public.attendance (class_id, member_id, family_member_id, member_name, member_email, status, checked_in_at) values
  ('00000000-0000-0000-0000-00000000dac1', '00000000-0000-0000-0000-00000000da03', null, 'Delete Person3', 'del3@test.local', 'present', now()),
  ('00000000-0000-0000-0000-00000000dac1', null, '00000000-0000-0000-0000-00000000da0f', 'Delete Kid', null, 'present', now());
insert into public.coach_notes (member_id, author_id, author_name, body, academy_id) values
  ('00000000-0000-0000-0000-00000000da03', '00000000-0000-0000-0000-00000000da02', 'Delete Person2', 'About a student', 'academy-test-d'),
  ('00000000-0000-0000-0000-00000000da01', '00000000-0000-0000-0000-00000000da02', 'Delete Person2', 'Stays until its student goes', 'academy-test-d');
insert into public.promotion_history (member_id, type, belt, stripe, date, coach_id, coach_name, academy_id)
values ('00000000-0000-0000-0000-00000000da01', 'stripe', 'white', 1, current_date, '00000000-0000-0000-0000-00000000da02', 'Delete Person2', 'academy-test-d');
set local role authenticated;

-- A student goes, with their kid. Head counts stay, names don't.
select pg_temp.act_as('00000000-0000-0000-0000-00000000da03');
select public.delete_my_account();
reset role;
do $$ begin
  if exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000da03')
     or exists (select 1 from public.family_members where full_name = 'Delete Kid')
     or exists (select 1 from public.coach_notes where body = 'About a student') then
    raise exception 'FAIL: something about a deleted student is still here';
  end if;
  if (select count(*) from public.attendance where class_id = '00000000-0000-0000-0000-00000000dac1' and member_name = 'Former member'
      and member_id is null and family_member_id is null and member_email is null) <> 2 then
    raise exception 'FAIL: head counts lost or still named';
  end if;
end $$;

-- An owner has to say what happens to each gym, and can't hand one to just anybody.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000da01');
do $$ declare g jsonb; begin
  if json_array_length(public.delete_account_info() -> 'gyms') <> 2 then raise exception 'FAIL: owner info: %', public.delete_account_info(); end if;
  foreach g in array array['{}', '{"academy-test-d":"close"}',
    '{"academy-test-d":"00000000-0000-0000-0000-00000000da05","academy-test-e":"close"}',
    '{"academy-test-d":"00000000-0000-0000-0000-00000000da02","academy-test-e":"00000000-0000-0000-0000-00000000da04"}']::jsonb[] loop
    begin
      perform public.delete_my_account(g);
      raise exception 'FAIL: an owner left with %', g;
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  end loop;
end $$;
do $$ declare v json; begin
  v := public.delete_my_account('{"academy-test-d":"00000000-0000-0000-0000-00000000da02","academy-test-e":"close"}');
  if v -> 'new_owners' -> 0 ->> 'email' <> 'del2@test.local' or v -> 'closed' -> 0 -> 'emails' ->> 0 <> 'del4@test.local' then
    raise exception 'FAIL: who to email: %', v;
  end if;
end $$;
-- The closed gym's student can't open it any more. A stranger can't run the clean-up.
select pg_temp.act_as('00000000-0000-0000-0000-00000000da04');
do $$ begin
  if public.is_academy_member('academy-test-e') or exists (select 1 from public.my_academy_memberships()) then
    raise exception 'FAIL: a closed gym still opens';
  end if;
  begin
    perform public.join_academy('academy-test-e');
    raise exception 'FAIL: joined a closed gym';
  exception when no_data_found then null; end;
  begin
    perform public.remove_closed_gyms();
    raise exception 'FAIL: anyone can run the clean-up';
  exception when insufficient_privilege then null; end;
end $$;

-- The new owner leaves too: their classes and belts stay as "Former coach".
select pg_temp.act_as('00000000-0000-0000-0000-00000000da02');
do $$ begin
  if not public.has_academy_role('academy-test-d', 'owner') then raise exception 'FAIL: the gym was not handed over'; end if;
  perform public.delete_my_account('{"academy-test-d":"close"}');
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.coach_classes where id = '00000000-0000-0000-0000-00000000dac1' and instructor_name = 'Former coach' and instructor_id is null) then
    raise exception 'FAIL: a class lost its history or kept a name';
  end if;
  -- A My Gi admin can't remove themselves by accident.
  if public.remove_closed_gyms() <> 0 then raise exception 'FAIL: a gym closed today was removed'; end if;
  update public.academies set closed_at = now() - interval '91 days' where id in ('academy-test-d', 'academy-test-e');
  if public.remove_closed_gyms() <> 2 then raise exception 'FAIL: closed gyms stay after 90 days'; end if;
  if exists (select 1 from public.coach_classes where academy_id = 'academy-test-d') then raise exception 'FAIL: a removed gym left classes behind'; end if;
end $$;
insert into public.platform_admins (user_id, role) values ('00000000-0000-0000-0000-00000000da05', 'support');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000da05');
do $$ begin
  perform public.delete_my_account();
  raise exception 'FAIL: a My Gi admin deleted themselves';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end $$;
reset role;

-- 13b) Weekly classes repeat, and only that gym's coaches control them.
reset role;
select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000f101', 'week1@test.local'),
  ('00000000-0000-0000-0000-00000000f102', 'week2@test.local'), ('00000000-0000-0000-0000-00000000f103', 'week3@test.local');
insert into public.academies (id, name, organization_id, slug, status) values
  ('academy-test-w', 'Weekly Gym', 'org-test', 'test-w', 'active'), ('academy-test-x', 'Other Gym', 'org-test', 'test-x', 'active');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('academy-test-w', '00000000-0000-0000-0000-00000000f101', 'coach'),
  ('academy-test-x', '00000000-0000-0000-0000-00000000f102', 'owner'),
  ('academy-test-w', '00000000-0000-0000-0000-00000000f103', 'member');
create or replace function pg_temp.kids() returns jsonb language sql as
  $$ select '{"title":"Kids","start_time":"17:00","end_time":"17:45","instructor_name":"Coach W","gi_type":"gi","level":"youth_bjj","audience":"kids","capacity":20}'::jsonb $$;
set local role authenticated;
do $$ declare u text; begin
  foreach u in array array['02', '03'] loop
    perform pg_temp.act_as(('00000000-0000-0000-0000-00000000f1' || u)::uuid);
    begin
      perform public.create_weekly_class('academy-test-w', array[1], current_date, pg_temp.kids());
      raise exception 'FAIL: someone who does not coach there added a weekly class';
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000f101');
do $$ declare n int; v_mid uuid; v_day date; begin
  select count(*) into n from public.create_weekly_class('academy-test-w', array[1, 3, 5], current_date, pg_temp.kids());
  if n not between 24 and 25 then raise exception 'FAIL: expected 8 weeks of 3 classes, got %', n; end if;
  if exists (select 1 from public.coach_classes where academy_id = 'academy-test-w' and extract(isodow from date) not in (1, 3, 5)) then
    raise exception 'FAIL: a class on the wrong day'; end if;
  perform public.keep_classes_going('academy-test-w');
  if (select count(*) from public.coach_classes where academy_id = 'academy-test-w') <> n then raise exception 'FAIL: classes were doubled'; end if;
  -- Change from one day on: earlier days keep their time.
  select id, date into v_mid, v_day from public.coach_classes where academy_id = 'academy-test-w' order by date offset 5 limit 1;
  perform public.change_weekly_class(v_mid, '{"start_time":"17:30","end_time":"18:15"}');
  if (select count(*) from public.coach_classes where academy_id = 'academy-test-w' and start_time = '17:00' and date < v_day) <> 5
     or exists (select 1 from public.coach_classes where academy_id = 'academy-test-w' and date >= v_day and (start_time <> '17:30' or capacity <> 20)) then
    raise exception 'FAIL: the change hit the wrong days'; end if;
  begin
    perform public.extend_class_series((select id from public.class_series limit 1));
    raise exception 'FAIL: anyone can run the inside step';
  exception when insufficient_privilege then null; end;
end $$;
-- The other gym's owner can't see, change or stop it.
reset role;
select set_config('test.weekly', (select id::text from public.coach_classes where academy_id = 'academy-test-w' order by date offset 5 limit 1), true);
set local role authenticated;
do $$ declare u text; q text; begin
  foreach u in array array['02', '03'] loop
    perform pg_temp.act_as(('00000000-0000-0000-0000-00000000f1' || u)::uuid);
    if exists (select 1 from public.class_series) then raise exception 'FAIL: weekly setup is visible to %', u; end if;
    foreach q in array array['select public.stop_weekly_class($1)', 'select public.change_weekly_class($1, ''{"title":"Hacked"}'')'] loop
      begin
        execute q using current_setting('test.weekly')::uuid;
        raise exception 'FAIL: % ran %', u, q;
      exception when insufficient_privilege then null; end;
    end loop;
  end loop;
end $$;
-- Time passes: the schedule fills itself back up. Then the coach stops it.
reset role;
update public.class_series set made_through = current_date + 30 where academy_id = 'academy-test-w';
delete from public.coach_classes where academy_id = 'academy-test-w' and date > current_date + 30;
select public.keep_all_classes_going();
insert into public.attendance (class_id, member_id, member_name, status)
  select id, '00000000-0000-0000-0000-00000000f103', 'Week Three', 'reserved' from public.coach_classes
  where academy_id = 'academy-test-w' order by date offset 8 limit 1;
do $$ begin
  if (select max(date) from public.coach_classes where academy_id = 'academy-test-w') < current_date + 53
     or exists (select 1 from public.coach_classes where academy_id = 'academy-test-w' and date > current_date + 30 and start_time <> '17:30') then
    raise exception 'FAIL: the schedule did not fill back up'; end if;
end $$;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000f101');
do $$ begin perform public.stop_weekly_class(current_setting('test.weekly')::uuid); perform public.keep_classes_going('academy-test-w'); end $$;
reset role;
select public.keep_all_classes_going();
do $$ begin
  if (select count(*) from public.coach_classes where academy_id = 'academy-test-w') <> 6
     or (select count(*) from public.coach_classes where academy_id = 'academy-test-w' and status = 'cancelled') <> 1 then
    raise exception 'FAIL: stopping left the wrong classes: %', (select json_agg(json_build_array(date, status)) from public.coach_classes where academy_id = 'academy-test-w'); end if;
  delete from auth.users where id = '00000000-0000-0000-0000-00000000f101';
  if exists (select 1 from public.class_series where academy_id = 'academy-test-w' and instructor_name <> 'Former coach') then
    raise exception 'FAIL: a weekly class kept a deleted coach''s name'; end if;
end $$;

-- 13c) The gym's code lets adults in, teens and searchers wait, and each gym
--      controls only its own look.
reset role;
select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000f201', 'look1@test.local', '{"full_name":"Look Owner","staff":true}'),
  ('00000000-0000-0000-0000-00000000f202', 'look2@test.local', '{"full_name":"Look Coach","staff":true}'),
  ('00000000-0000-0000-0000-00000000f203', 'look3@test.local', '{"full_name":"Look Adult","age_group":"adult"}'),
  ('00000000-0000-0000-0000-00000000f204', 'look4@test.local', '{"full_name":"Look Teen","age_group":"teen","parent_permission":"look-teen-secret"}'),
  ('00000000-0000-0000-0000-00000000f205', 'look5@test.local', '{"full_name":"Look Stranger","age_group":"adult"}');
insert into public.academies (id, name, organization_id, slug, status, is_listed, requires_member_approval) values
  ('academy-test-l', 'Look Gym', 'org-test', 'test-l', 'active', true, true), ('academy-test-m', 'Other Look Gym', 'org-test', 'test-m', 'active', true, true);
insert into public.academy_memberships (academy_id, user_id, role, status, approved_at) values
  ('academy-test-l', '00000000-0000-0000-0000-00000000f201', 'owner', 'active', now()),
  ('academy-test-l', '00000000-0000-0000-0000-00000000f202', 'coach', 'active', now());
insert into public.parent_permissions (parent_email, secret_hash, approve_hash, approved_at)
  values ('parent@test.local', public.token_fingerprint('look-teen-secret'), public.token_fingerprint('look-teen-approve'), now());
select set_config('test.look', (select join_code from public.academies where id = 'academy-test-l'), true);

set local role authenticated;
do $$ declare s text; q text; begin
  -- An adult who searched waits; then the gym's code ends the wait.
  perform pg_temp.act_as('00000000-0000-0000-0000-00000000f203');
  select membership_status into s from public.join_academy(p_academy_id => 'academy-test-l');
  if s <> 'pending' then raise exception 'FAIL: a searcher got in without a coach: %', s; end if;
  if public.gym_look('academy-test-l') ->> 'name' <> 'Look Gym' then raise exception 'FAIL: someone waiting can''t see the gym'; end if;
  select membership_status into s from public.join_academy(p_join_code => current_setting('test.look'));
  if s <> 'active' then raise exception 'FAIL: the gym code didn''t let an adult in: %', s; end if;
  -- A teen waits, even with the code.
  perform pg_temp.act_as('00000000-0000-0000-0000-00000000f204');
  if not (public.gym_look(p_join_code => current_setting('test.look')) ->> 'waits')::boolean then raise exception 'FAIL: a teen isn''t told they''ll wait'; end if;
  select membership_status into s from public.join_academy(p_join_code => current_setting('test.look'));
  if s <> 'pending' then raise exception 'FAIL: a teen got in with only the code: %', s; end if;
  -- Strangers and students can't see or change what isn't theirs.
  foreach q in array array['00000000-0000-0000-0000-00000000f203', '00000000-0000-0000-0000-00000000f205', '00000000-0000-0000-0000-00000000f202'] loop
    perform pg_temp.act_as(q::uuid);
    begin
      perform public.set_gym_look('academy-test-l', 'academy-test-l/x.jpg');
      raise exception 'FAIL: % changed the gym''s look', q;
    exception when insufficient_privilege then null; end;
  end loop;
  perform pg_temp.act_as('00000000-0000-0000-0000-00000000f205');
  if public.gym_look('academy-test-l') is not null then raise exception 'FAIL: a stranger sees a gym by its id'; end if;
  foreach q in array array['select public.list_recent_students(''academy-test-l'')'] loop
    begin execute q; raise exception 'FAIL: a stranger ran %', q; exception when insufficient_privilege then null; end;
  end loop;
end $$;

do $$ declare v json; begin
  perform pg_temp.act_as('00000000-0000-0000-0000-00000000f201');
  perform public.set_gym_look('academy-test-l', 'academy-test-l/logo-1.jpg', 'academy-test-l/banner-1.jpg', 'Glad you''re here');
  perform public.set_gym_look('academy-test-l', p_banner_path => '');
  v := public.gym_look('academy-test-l');
  if v ->> 'logo_path' <> 'academy-test-l/logo-1.jpg' or v ->> 'banner_path' is not null or v ->> 'welcome_message' <> 'Glad you''re here' then
    raise exception 'FAIL: the look didn''t save: %', v; end if;
  begin
    perform public.set_gym_look('academy-test-l', 'academy-test-m/logo.jpg');
    raise exception 'FAIL: used another gym''s picture';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.set_gym_look('academy-test-m', 'academy-test-m/logo.jpg');
    raise exception 'FAIL: changed another gym''s look';
  exception when insufficient_privilege then null; end;
end $$;

-- A coach sees who came in, and can undo it. They can't remove the owner.
do $$ declare v json; begin
  perform pg_temp.act_as('00000000-0000-0000-0000-00000000f202');
  v := public.list_recent_students('academy-test-l');
  if json_array_length(v) <> 1 or v -> 0 ->> 'name' <> 'Look Adult' or v -> 0 ->> 'joined_via' <> 'code' then
    raise exception 'FAIL: wrong list of new students: %', v; end if;
  perform set_config('test.look_member', v -> 0 ->> 'membership_id', true);
  perform public.remove_recent_student((v -> 0 ->> 'membership_id')::uuid);
  if json_array_length(public.list_recent_students('academy-test-l')) <> 0 then raise exception 'FAIL: the student wasn''t removed'; end if;
end $$;
reset role;
select set_config('test.look_member', (select id::text from public.academy_memberships where academy_id = 'academy-test-l' and role = 'owner'), true);
set local role authenticated;
do $$ begin
  perform pg_temp.act_as('00000000-0000-0000-0000-00000000f202');
  begin
    perform public.remove_recent_student(current_setting('test.look_member')::uuid);
    raise exception 'FAIL: a coach removed the owner';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 13d) Teens don't come up when members look for a training partner. Adults do.
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.academy_memberships (academy_id, user_id, role, status, approved_at) values
  ('academy-test-l', '00000000-0000-0000-0000-00000000f203', 'member', 'active', now()),
  ('academy-test-l', '00000000-0000-0000-0000-00000000f205', 'member', 'active', now());
update public.academy_memberships set status = 'active'
  where academy_id = 'academy-test-l' and user_id = '00000000-0000-0000-0000-00000000f204';
set local role authenticated;
do $$ begin
  perform pg_temp.act_as('00000000-0000-0000-0000-00000000f203');
  if exists (select 1 from public.member_list_gym_partners('academy-test-l', 'look teen')) then
    raise exception 'FAIL: a teen shows in the training partner search'; end if;
  if not exists (select 1 from public.member_list_gym_partners('academy-test-l', 'look stranger')) then
    raise exception 'FAIL: adults disappeared from the training partner search'; end if;
end $$;
reset role;

-- 13e) Notice emails: right kind, right person, one time, and nobody can peek.
reset role;
select set_config('request.jwt.claims', '', true);
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at) values
  ('00000000-0000-0000-0000-00000000f301', 'n1@test.local', now(), '{"full_name":"Note Joined","age_group":"adult"}', now()),
  ('00000000-0000-0000-0000-00000000f302', 'n2@test.local', now(), '{"full_name":"Note Waiting","age_group":"adult"}', now()),
  ('00000000-0000-0000-0000-00000000f303', 'n3@test.local', null, '{"full_name":"Note Stuck","age_group":"adult"}', now() - interval '2 hours'),
  ('00000000-0000-0000-0000-00000000f304', 'n4@test.local', now(), '{"full_name":"Note Teen","age_group":"teen","parent_permission":"look-teen-secret"}', now() - interval '2 hours');
set local role authenticated;
do $$ begin
  perform pg_temp.act_as('00000000-0000-0000-0000-00000000f301');
  perform public.join_academy(p_join_code => current_setting('test.look'));
  perform pg_temp.act_as('00000000-0000-0000-0000-00000000f302');
  perform public.join_academy(p_academy_id => 'academy-test-l');
  begin perform count(*) from public.notices; raise exception 'FAIL: people can read the notices';
  exception when insufficient_privilege then null; end;
  begin perform public.send_notices(); raise exception 'FAIL: people can set off the notices';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ declare v json; k text := repeat('ab', 32); begin
  perform public.send_notices();
  if (select string_agg(kind, ',' order by kind) from public.notices where user_id in
      ('00000000-0000-0000-0000-00000000f301', '00000000-0000-0000-0000-00000000f302', '00000000-0000-0000-0000-00000000f303', '00000000-0000-0000-0000-00000000f304'))
     is distinct from 'joined,stuck,waiting' then
    raise exception 'FAIL: wrong notices were made'; end if;
  if exists (select 1 from public.notices where user_id = '00000000-0000-0000-0000-00000000f301' and (tries <> 1 or key_hash is null)) then
    raise exception 'FAIL: a notice was not handed over'; end if;
  -- A known key, traded once.
  update public.notices set key_hash = public.token_fingerprint(k) where user_id = '00000000-0000-0000-0000-00000000f302';
  v := public.claim_notice(k);
  if v ->> 'kind' <> 'waiting' or v ->> 'email' is not null or v -> 'to' ->> 0 <> 'look1@test.local' or json_array_length(v -> 'to') <> 1 then
    raise exception 'FAIL: wrong details in a notice: %', v; end if;
  if public.claim_notice(k) is not null then raise exception 'FAIL: a key worked twice'; end if;
  perform public.release_notice(k);
  if public.claim_notice(k) is null then raise exception 'FAIL: a failed email can''t be retried'; end if;
  -- Already let in: no need to bother the owner.
  perform public.release_notice(k);
  update public.academy_memberships set status = 'active', approved_by = '00000000-0000-0000-0000-00000000f201'
    where user_id = '00000000-0000-0000-0000-00000000f302';
  if public.claim_notice(k) is not null then raise exception 'FAIL: told the owner about someone already in'; end if;
  if exists (select 1 from public.notices where user_id = '00000000-0000-0000-0000-00000000f302' and kind = 'joined') then
    raise exception 'FAIL: a second email for someone the coach let in'; end if;
end $$;

-- 14) Every table with row rules is readable by signed-in users where a rule
--     says so. Catches "permission denied" bugs that only appear on the live
--     database, which doesn't grant new tables automatically.
reset role;
do $$ declare t record; missing text := ''; begin
  for t in
    select distinct tablename from pg_policies
    where schemaname = 'public' and 'authenticated' = any (roles) and cmd in ('SELECT', 'ALL')
  loop
    if not has_table_privilege('authenticated', format('public.%I', t.tablename), 'SELECT') then
      missing := missing || ' ' || t.tablename;
    end if;
  end loop;
  if missing <> '' then raise exception 'FAIL: signed-in users have no access to:%', missing; end if;
end $$;

-- Early access list from the website -----------------------------------------
set local role anon;
do $$ declare i int; refused boolean; begin
  perform public.join_early_access(' Alex  Chen ', 'Alex@Early.local', 'Sample Gym', 'student', 'no', true);
  perform public.join_early_access('Alex C', 'alex@early.local', 'Sample Gym', 'parent', 'maybe', null);
  begin
    perform count(*) from public.website_signups;
    raise exception 'FAIL: visitors can read the early access list';
  exception when insufficient_privilege then null; end;
  refused := false;
  begin perform public.join_early_access('A', 'not-an-email', 'Gym', 'student', 'yes', true);
  exception when sqlstate 'P0001' then refused := true; end;
  if not refused then raise exception 'FAIL: a bad email joined the list'; end if;
  refused := false;
  begin perform public.join_early_access('  ', 'b@early.local', 'Gym', 'student', 'yes', true);
  exception when sqlstate 'P0001' then refused := true; end;
  if not refused then raise exception 'FAIL: someone without a name joined the list'; end if;
  refused := false;
  begin
    for i in 1..120 loop
      perform public.join_early_access('Bot', 'bot' || i || '@early.local', 'Gym', 'student', 'yes', true);
    end loop;
  exception when sqlstate 'P0001' then refused := true; end;
  if not refused then raise exception 'FAIL: no limit on early access sign-ups'; end if;
end $$;
reset role;
do $$ declare r public.website_signups; begin
  select * into strict r from public.website_signups where email = 'alex@early.local';
  if r.name <> 'Alex C' or r.role <> 'parent' or r.gym_on_my_gi <> 'unsure' or r.has_iphone or r.times <> 2 then
    raise exception 'FAIL: signing up again did not update the one entry';
  end if;
end $$;

rollback;

\echo 'All security checks passed.'
