-- Live data for the Member and Coach apps.
--
-- Members reserve, cancel and check in to their own academy's classes through
-- the functions below (not by writing attendance rows directly), so the rules
-- live in one place:
--   * only ACTIVE members of the class's academy
--   * no reserving cancelled, full or already-started classes
--   * check-in opens 30 minutes before class and closes when class ends
--   * a member only ever touches their own attendance row
-- Coaches get a member list (name, email, belt) for their own academy.
-- Class counts (reserved / checked in / waitlist / first visits) now follow
-- the attendance rows automatically.
--
-- Additive and safe to run again. Nothing here widens table policies.

-- ---------------------------------------------------------------------------
-- 1) Class start / end as real timestamps (academy's local time zone)
-- ---------------------------------------------------------------------------
create or replace function public.class_timezone(p_class_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(l.timezone, pl.timezone, 'America/Los_Angeles')
  from public.coach_classes c
  left join public.locations l on l.id = c.location_id
  left join public.academies a on a.id = c.academy_id
  left join public.locations pl on pl.id = a.primary_location_id
  where c.id = p_class_id;
$$;

create or replace function public.class_starts_at(p_class_id uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select (c.date + c.start_time::time) at time zone public.class_timezone(c.id)
  from public.coach_classes c
  where c.id = p_class_id;
$$;

create or replace function public.class_ends_at(p_class_id uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select (
    c.date
    + case when c.end_time::time <= c.start_time::time then 1 else 0 end
    + c.end_time::time
  ) at time zone public.class_timezone(c.id)
  from public.coach_classes c
  where c.id = p_class_id;
$$;

revoke all on function public.class_timezone(uuid) from public;
revoke all on function public.class_starts_at(uuid) from public;
revoke all on function public.class_ends_at(uuid) from public;
grant execute on function public.class_timezone(uuid) to authenticated;
grant execute on function public.class_starts_at(uuid) to authenticated;
grant execute on function public.class_ends_at(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Keep class counts in step with attendance
-- ---------------------------------------------------------------------------
create or replace function public.refresh_class_attendance_counts(p_class_id uuid)
returns void
language sql
volatile
security definer
set search_path = public
as $$
  update public.coach_classes c set
    reserved_count = coalesce(a.reserved, 0),
    checked_in_count = coalesce(a.checked_in, 0),
    waitlist_count = coalesce(a.waitlist, 0),
    first_time_visitor_count = coalesce(a.first_visits, 0)
  from (
    select
      count(*) filter (where status = 'reserved') as reserved,
      count(*) filter (where status in ('present', 'late', 'visitor', 'walk_in')) as checked_in,
      count(*) filter (where status = 'waitlist') as waitlist,
      count(*) filter (where is_first_visit) as first_visits
    from public.attendance
    where class_id = p_class_id
  ) a
  where c.id = p_class_id;
$$;

revoke all on function public.refresh_class_attendance_counts(uuid) from public, anon, authenticated;

create or replace function public.attendance_refresh_class_counts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.refresh_class_attendance_counts(new.class_id);
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.class_id is distinct from new.class_id) then
    perform public.refresh_class_attendance_counts(old.class_id);
  end if;
  return null;
end;
$$;

revoke all on function public.attendance_refresh_class_counts() from public, anon, authenticated;

drop trigger if exists attendance_refresh_class_counts on public.attendance;
create trigger attendance_refresh_class_counts
  after insert or update or delete on public.attendance
  for each row execute function public.attendance_refresh_class_counts();

-- ---------------------------------------------------------------------------
-- 3) Member reservations and check-in (own row only)
-- ---------------------------------------------------------------------------
create or replace function public.member_reserve_class(p_class_id uuid)
returns setof public.attendance
language plpgsql
volatile
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_class public.coach_classes%rowtype;
  v_existing public.attendance%rowtype;
  v_taken int;
  v_name text;
  v_email text;
begin
  if v_uid is null then
    raise exception 'Sign in to reserve a class.' using errcode = '42501';
  end if;

  -- Lock the class so two last-spot reservations can't both succeed.
  select * into v_class from public.coach_classes where id = p_class_id for update;
  if not found or not public.is_academy_member(v_class.academy_id) then
    raise exception 'Class not found.' using errcode = '42501';
  end if;

  select * into v_existing
  from public.attendance
  where class_id = p_class_id and member_id = v_uid
  order by created_at
  limit 1;
  if found then
    return next v_existing;
    return;
  end if;

  if v_class.status = 'cancelled' then
    raise exception 'This class was cancelled.' using errcode = 'P0001';
  end if;
  if public.class_starts_at(p_class_id) <= now() then
    raise exception 'This class has already started.' using errcode = 'P0001';
  end if;

  select count(*) into v_taken
  from public.attendance
  where class_id = p_class_id
    and status in ('reserved', 'present', 'late', 'visitor', 'walk_in');
  if v_taken >= v_class.capacity then
    raise exception 'This class is full.' using errcode = 'P0001';
  end if;

  select
    coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email::text, '@', 1), 'Member'),
    u.email::text
  into v_name, v_email
  from auth.users u
  where u.id = v_uid;

  return query
  insert into public.attendance (class_id, member_id, member_name, member_email, status)
  values (p_class_id, v_uid, coalesce(v_name, 'Member'), v_email, 'reserved')
  returning *;
end;
$$;

create or replace function public.member_cancel_reservation(p_class_id uuid)
returns void
language sql
volatile
security definer
set search_path = public
as $$
  -- Only a not-yet-checked-in spot can be cancelled; attendance history stays.
  delete from public.attendance
  where class_id = p_class_id
    and member_id = auth.uid()
    and status in ('reserved', 'waitlist');
$$;

create or replace function public.member_check_in(p_class_id uuid)
returns setof public.attendance
language plpgsql
volatile
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_class public.coach_classes%rowtype;
  v_existing public.attendance%rowtype;
  v_name text;
  v_email text;
begin
  if v_uid is null then
    raise exception 'Sign in to check in.' using errcode = '42501';
  end if;

  select * into v_class from public.coach_classes where id = p_class_id for update;
  if not found or not public.is_academy_member(v_class.academy_id) then
    raise exception 'Class not found.' using errcode = '42501';
  end if;
  if v_class.status = 'cancelled' then
    raise exception 'This class was cancelled.' using errcode = 'P0001';
  end if;
  if now() < public.class_starts_at(p_class_id) - interval '30 minutes' then
    raise exception 'Check-in opens 30 minutes before class.' using errcode = 'P0001';
  end if;
  if now() > public.class_ends_at(p_class_id) then
    raise exception 'This class has already ended.' using errcode = 'P0001';
  end if;

  select * into v_existing
  from public.attendance
  where class_id = p_class_id and member_id = v_uid
  order by created_at
  limit 1;

  if found then
    if v_existing.status in ('present', 'late', 'visitor', 'walk_in') then
      return next v_existing;
      return;
    end if;
    return query
    update public.attendance
    set status = 'present',
        checked_in_at = now(),
        updated_at = now()
    where id = v_existing.id
    returning *;
    return;
  end if;

  -- Walked in without a reservation: still counts.
  select
    coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email::text, '@', 1), 'Member'),
    u.email::text
  into v_name, v_email
  from auth.users u
  where u.id = v_uid;

  return query
  insert into public.attendance (class_id, member_id, member_name, member_email, status, checked_in_at)
  values (p_class_id, v_uid, coalesce(v_name, 'Member'), v_email, 'present', now())
  returning *;
end;
$$;

revoke all on function public.member_reserve_class(uuid) from public;
revoke all on function public.member_cancel_reservation(uuid) from public;
revoke all on function public.member_check_in(uuid) from public;
grant execute on function public.member_reserve_class(uuid) to authenticated;
grant execute on function public.member_cancel_reservation(uuid) to authenticated;
grant execute on function public.member_check_in(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Coach member list (own academy only; no coach notes)
-- ---------------------------------------------------------------------------
create or replace function public.coach_list_academy_members(p_academy_id text)
returns table (
  user_id uuid,
  full_name text,
  email text,
  role text,
  membership_status text,
  joined_at timestamptz,
  belt text,
  stripes smallint,
  last_attended_at timestamptz
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    m.user_id,
    coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email::text, '@', 1)),
    u.email::text,
    m.role,
    m.status,
    m.created_at,
    d.belt,
    d.stripes,
    (
      select max(coalesce(a.checked_in_at, a.created_at))
      from public.attendance a
      join public.coach_classes c on c.id = a.class_id
      where a.member_id = m.user_id
        and c.academy_id = p_academy_id
        and a.status in ('present', 'late', 'walk_in')
    )
  from public.academy_memberships m
  join auth.users u on u.id = m.user_id
  left join public.member_development d
    on d.member_id = m.user_id and d.academy_id = p_academy_id
  where m.academy_id = p_academy_id
    and public.can_coach_at_academy(p_academy_id)
  order by 2;
$$;

revoke all on function public.coach_list_academy_members(text) from public;
grant execute on function public.coach_list_academy_members(text) to authenticated;
