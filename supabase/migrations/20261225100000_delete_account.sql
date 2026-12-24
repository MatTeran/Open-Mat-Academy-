-- Delete my account, for students, parents, coaches and gym owners.
-- Personal things go right away. The gym keeps nameless head counts, and the
-- classes and belts a coach gave say "Former coach".

-- What a coach made stays with the gym after they leave.
do $$ declare r record; begin
  for r in select * from (values
    ('coach_classes', 'instructor_id'), ('promotion_history', 'coach_id'), ('coach_notes', 'author_id'),
    ('announcements', 'author_id'), ('techniques', 'author_id'), ('academy_roles', 'assigned_by_id'),
    ('audit_logs', 'actor_id')) as t(tbl, col)
  loop
    execute format('alter table public.%I alter column %I drop not null', r.tbl, r.col);
    execute format('alter table public.%I drop constraint if exists %I', r.tbl, r.tbl || '_' || r.col || '_fkey');
    execute format('alter table public.%I add constraint %I foreign key (%I) references auth.users(id) on delete set null',
                   r.tbl, r.tbl || '_' || r.col || '_fkey', r.col);
  end loop;
end $$;

-- A closed gym keeps its records for 90 days, but nobody can open them.
alter table public.academies add column if not exists closed_at timestamptz;
alter table public.academy_memberships drop constraint if exists academy_memberships_status_check;
alter table public.academy_memberships add constraint academy_memberships_status_check
  check (status in ('active', 'pending', 'closed'));

create or replace function public.my_academy_memberships()
returns table (academy_id text, academy_name text, role text, membership_status text)
language sql stable security definer set search_path = public
as $$
  select m.academy_id, a.name, m.role, m.status
  from public.academy_memberships m
  join public.academies a on a.id = m.academy_id
  where m.user_id = auth.uid() and m.status in ('active', 'pending')
  order by a.name;
$$;

-- Gyms that would be left without an owner.
create or replace function public.gyms_only_owned_by(p_user_id uuid)
returns setof text
language sql stable security definer set search_path = public
as $$
  select m.academy_id
  from public.academy_memberships m
  where m.user_id = p_user_id and m.role = 'owner' and m.status = 'active'
    and not exists (
      select 1 from public.academy_memberships o
      where o.academy_id = m.academy_id and o.user_id <> p_user_id and o.role = 'owner' and o.status = 'active');
$$;
revoke all on function public.gyms_only_owned_by(uuid) from public, anon, authenticated;

-- What the screens need to know before someone deletes their account.
create or replace function public.delete_account_info()
returns json
language plpgsql stable security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  return json_build_object(
    'my_gi_admin', exists (select 1 from public.platform_admins p where p.user_id = auth.uid()),
    'gyms', coalesce((
      select json_agg(json_build_object(
        'id', a.id, 'name', a.name,
        'students', (select count(*) from public.academy_memberships m where m.academy_id = a.id and m.role = 'member' and m.status = 'active'),
        'coaches', coalesce((
          select json_agg(json_build_object(
            'id', m.user_id,
            'name', coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email::text, '@', 1)))
            order by u.raw_user_meta_data ->> 'full_name')
          from public.academy_memberships m join auth.users u on u.id = m.user_id
          where m.academy_id = a.id and m.user_id <> auth.uid() and m.status = 'active'
            and m.role in ('coach', 'manager', 'admin', 'staff')), '[]'::json)
      ) order by a.name)
      from public.academies a where a.id in (select public.gyms_only_owned_by(auth.uid()))
    ), '[]'::json));
end;
$$;

-- p_gyms: for each gym only they own, {"gym id": "new owner's id"} or {"gym id": "close"}.
-- Returns who to email. Everything happens, or nothing does.
create or replace function public.delete_my_account(p_gyms jsonb default '{}'::jsonb)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_gym text;
  v_choice text;
  v_kids uuid[];
  v_new_owners jsonb := '[]'::jsonb;
  v_closed jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select lower(u.email::text) into v_email from auth.users u where u.id = v_uid for update;
  if not found then
    raise exception 'This account is already deleted.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.platform_admins p where p.user_id = v_uid) then
    raise exception 'You help run My Gi. Another My Gi admin has to remove that first.' using errcode = 'P0001';
  end if;

  -- 1) No gym is left without an owner.
  for v_gym in select g from public.gyms_only_owned_by(v_uid) g order by g loop
    perform 1 from public.academies a where a.id = v_gym for update;
    v_choice := p_gyms ->> v_gym;
    if v_choice is null then
      raise exception 'Choose what happens to % first.', (select name from public.academies where id = v_gym) using errcode = 'P0001';
    end if;
    if v_choice <> 'close' and not exists (
      select 1 from public.academy_memberships m
      where m.academy_id = v_gym and m.user_id::text = v_choice and m.user_id <> v_uid
        and m.status = 'active' and m.role in ('coach', 'manager', 'admin', 'staff')
    ) then
      raise exception 'Pick a coach at % to take over.', (select name from public.academies where id = v_gym) using errcode = 'P0001';
    end if;
  end loop;

  -- Checks are done. The rest runs as My Gi, since only My Gi may close a gym.
  perform set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.sub', '', true);

  for v_gym in select g from public.gyms_only_owned_by(v_uid) g order by g loop
    v_choice := p_gyms ->> v_gym;
    if v_choice <> 'close' then
      update public.academy_memberships set role = 'owner' where academy_id = v_gym and user_id = v_choice::uuid;
      v_new_owners := v_new_owners || (
        select jsonb_build_object('email', u.email::text, 'gym', a.name)
        from auth.users u, public.academies a where u.id = v_choice::uuid and a.id = v_gym);
    else
      v_closed := v_closed || (
        select jsonb_build_object('gym', a.name, 'emails', coalesce((
          select jsonb_agg(u.email::text) from public.academy_memberships m join auth.users u on u.id = m.user_id
          where m.academy_id = a.id and m.user_id <> v_uid and u.email is not null), '[]'::jsonb))
        from public.academies a where a.id = v_gym);
      update public.academies set status = 'archived', is_listed = false, closed_at = now() where id = v_gym;
      update public.academy_memberships set status = 'closed' where academy_id = v_gym;
      update public.academy_invites set revoked_at = now() where academy_id = v_gym and used_at is null and revoked_at is null;
      update public.academy_subscriptions set status = 'cancelled' where academy_id = v_gym;
    end if;
  end loop;

  -- 2) Their own classes: open the spots they saved, keep past head counts without a name.
  select coalesce(array_agg(f.id), '{}') into v_kids from public.family_members f where f.parent_user_id = v_uid;
  delete from public.attendance a
  where (a.member_id = v_uid or a.family_member_id = any (v_kids)) and a.status in ('reserved', 'waitlist');
  update public.attendance a
  set member_name = 'Former member', member_email = null, notes = null, member_id = null, family_member_id = null
  where a.member_id = v_uid or a.family_member_id = any (v_kids)
     or (a.member_id is null and a.family_member_id is null and lower(a.member_email) = v_email);

  -- 3) What they made as a coach stays, without their name.
  update public.coach_classes set instructor_id = null, instructor_name = 'Former coach' where instructor_id = v_uid;
  update public.promotion_history set coach_id = null, coach_name = 'Former coach' where coach_id = v_uid;
  update public.member_development set promoted_by_id = null, promoted_by_name = 'Former coach' where promoted_by_id = v_uid;
  update public.coach_notes set author_id = null, author_name = 'Former coach' where author_id = v_uid;
  update public.announcements set author_id = null, author_name = 'Former coach' where author_id = v_uid;
  update public.techniques set author_id = null, author_name = 'Former coach' where author_id = v_uid;
  update public.academy_roles set assigned_by_id = null, assigned_by_name = 'Former coach' where assigned_by_id = v_uid;
  update public.media_items set uploaded_by = 'Former coach' where uploaded_by = v_uid::text;
  update public.audit_logs set actor_id = null, actor_name = 'Former coach' where actor_id = v_uid;
  update public.audit_logs set previous = null, next = null where target_id = v_uid::text;
  update public.platform_audit_logs set actor_user_id = null where actor_user_id = v_uid;
  update public.coach_challenges set eligible_member_ids = array_remove(eligible_member_ids, v_uid)
  where v_uid = any (eligible_member_ids);

  -- 4) Invites sent to their address.
  delete from public.academy_invites where lower(email) = v_email and used_at is null;
  update public.academy_invites set email = null where lower(email) = v_email or used_by = v_uid;

  -- 5) The account. Belts, training log, kids, notes about them, and sign-ins go with it.
  if to_regclass('public.profiles') is not null then
    execute 'delete from public.profiles where id = $1' using v_uid;
  end if;
  delete from auth.users where id = v_uid;

  return json_build_object('email', v_email, 'new_owners', v_new_owners, 'closed', v_closed);
end;
$$;

-- Records of a closed gym are removed after 90 days.
create or replace function public.remove_closed_gyms()
returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_ids text[];
  t text;
begin
  select coalesce(array_agg(id), '{}') into v_ids from public.academies
  where status = 'archived' and closed_at < now() - interval '90 days';
  if cardinality(v_ids) = 0 then
    return 0;
  end if;
  foreach t in array array['audit_logs', 'platform_audit_logs', 'platform_notifications', 'announcements', 'techniques',
    'coach_achievements', 'coach_challenges', 'coach_events', 'coach_classes', 'member_development', 'media_items',
    'media_albums', 'media_assets', 'notification_drafts'] loop
    execute format('delete from public.%I where academy_id = any ($1)', t) using v_ids;
  end loop;
  delete from public.academies where id = any (v_ids);
  return cardinality(v_ids);
end;
$$;

revoke all on function public.delete_account_info() from public, anon;
revoke all on function public.delete_my_account(jsonb) from public, anon;
revoke all on function public.remove_closed_gyms() from public, anon, authenticated;
grant execute on function public.delete_account_info() to authenticated;
grant execute on function public.delete_my_account(jsonb) to authenticated;
revoke all on function public.my_academy_memberships() from public, anon;
grant execute on function public.my_academy_memberships() to authenticated;

-- Once a day, where the scheduler exists (it does on the live database).
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('remove-closed-gyms', '17 10 * * *', 'select public.remove_closed_gyms()');
  end if;
exception when others then
  raise notice 'Could not schedule the daily clean-up: %', sqlerrm;
end $$;
