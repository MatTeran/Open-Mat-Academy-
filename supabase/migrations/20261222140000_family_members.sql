-- Family members (children and other dependants) saved to the parent's account.
-- They show on every device the parent signs in on, the parent can reserve
-- classes for them, and coaches at the gym see them on the class roster.
-- Children never get their own login and never appear in Community.

create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  parent_user_id uuid not null references auth.users (id) on delete cascade,
  academy_id text not null references public.academies (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 80),
  relationship text not null default 'child' check (length(relationship) <= 40),
  belt text not null default 'white' check (belt in ('white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black')),
  stripes smallint not null default 0 check (stripes between 0 and 4),
  program text check (program is null or length(program) <= 60),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists family_members_parent_idx on public.family_members (parent_user_id);
create index if not exists family_members_academy_idx on public.family_members (academy_id);

alter table public.family_members enable row level security;

drop policy if exists "Parents read their family" on public.family_members;
create policy "Parents read their family"
  on public.family_members for select to authenticated
  using (parent_user_id = auth.uid());

drop policy if exists "Parents add family at their gym" on public.family_members;
create policy "Parents add family at their gym"
  on public.family_members for insert to authenticated
  with check (parent_user_id = auth.uid() and public.is_academy_member(academy_id));

drop policy if exists "Parents edit their family" on public.family_members;
create policy "Parents edit their family"
  on public.family_members for update to authenticated
  using (parent_user_id = auth.uid())
  with check (parent_user_id = auth.uid() and public.is_academy_member(academy_id));

drop policy if exists "Parents remove their family" on public.family_members;
create policy "Parents remove their family"
  on public.family_members for delete to authenticated
  using (parent_user_id = auth.uid());

drop policy if exists "Coaches read family members at their gym" on public.family_members;
create policy "Coaches read family members at their gym"
  on public.family_members for select to authenticated
  using (public.can_coach_at_academy(academy_id));

drop policy if exists "Platform admins read family members" on public.family_members;
create policy "Platform admins read family members"
  on public.family_members for select to authenticated
  using (public.is_platform_admin());

-- Attendance rows can belong to a family member (member_id stays null).
alter table public.attendance
  add column if not exists family_member_id uuid references public.family_members (id) on delete set null;

create unique index if not exists attendance_class_family_uidx
  on public.attendance (class_id, family_member_id)
  where family_member_id is not null;

drop policy if exists "Parents read their family's attendance" on public.attendance;
create policy "Parents read their family's attendance"
  on public.attendance for select to authenticated
  using (
    family_member_id is not null
    and exists (
      select 1 from public.family_members f
      where f.id = attendance.family_member_id and f.parent_user_id = auth.uid()
    )
  );

-- Removing a family member frees any spots they still hold; past visits stay
-- in the gym's records under their name.
create or replace function public.family_member_release_spots()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.attendance
  where family_member_id = old.id and status in ('reserved', 'waitlist');
  return old;
end;
$$;

drop trigger if exists family_member_release_spots on public.family_members;
create trigger family_member_release_spots
  before delete on public.family_members
  for each row execute function public.family_member_release_spots();

-- Reserve a class for one of my family members.
create or replace function public.member_reserve_for_family(p_class_id uuid, p_family_member_id uuid)
returns setof public.attendance
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_family public.family_members%rowtype;
  v_class public.coach_classes%rowtype;
  v_existing public.attendance%rowtype;
  v_taken int;
begin
  if v_uid is null then
    raise exception 'Sign in to reserve a class.' using errcode = '42501';
  end if;

  select * into v_family from public.family_members
  where id = p_family_member_id and parent_user_id = v_uid;
  if not found then
    raise exception 'Family member not found.' using errcode = '42501';
  end if;

  select * into v_class from public.coach_classes where id = p_class_id for update;
  if not found
     or v_class.academy_id <> v_family.academy_id
     or not public.is_academy_member(v_class.academy_id) then
    raise exception 'Class not found.' using errcode = '42501';
  end if;

  select * into v_existing from public.attendance
  where class_id = p_class_id and family_member_id = p_family_member_id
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

  select count(*) into v_taken from public.attendance
  where class_id = p_class_id
    and status in ('reserved', 'present', 'late', 'visitor', 'walk_in');
  if v_taken >= v_class.capacity then
    raise exception 'This class is full.' using errcode = 'P0001';
  end if;

  return query
  insert into public.attendance (class_id, member_id, family_member_id, member_name, status)
  values (p_class_id, null, p_family_member_id, v_family.full_name, 'reserved')
  returning *;
end;
$$;

-- Cancel a family member's spot (only before they are checked in).
create or replace function public.member_cancel_for_family(p_class_id uuid, p_family_member_id uuid)
returns void
language sql
volatile
security definer
set search_path = public
as $$
  delete from public.attendance a
  using public.family_members f
  where a.class_id = p_class_id
    and a.family_member_id = p_family_member_id
    and f.id = a.family_member_id
    and f.parent_user_id = auth.uid()
    and a.status in ('reserved', 'waitlist');
$$;

revoke all on function public.member_reserve_for_family(uuid, uuid) from public;
revoke all on function public.member_cancel_for_family(uuid, uuid) from public;
grant execute on function public.member_reserve_for_family(uuid, uuid) to authenticated;
grant execute on function public.member_cancel_for_family(uuid, uuid) to authenticated;
