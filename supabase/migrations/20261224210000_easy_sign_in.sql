-- Checking in is tapping your name. No PIN, for kids or adults.
-- A parent can check in the whole family, from the iPad or their phone, and
-- can add their kids while they wait for the gym to let them in.

-- Parents who don't train don't show up as someone to check in.
alter table public.member_settings add column if not exists trains boolean not null default true;

update public.academy_kiosk_settings set name_needs_pin = false where name_needs_pin;

create or replace function public.checkin_trains(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce((select s.trains from public.member_settings s where s.user_id = p_user_id), true) $$;
revoke all on function public.checkin_trains(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1) The iPad by the door
-- ---------------------------------------------------------------------------

-- Who booked each class that's open now, and who's already here.
create or replace function public.kiosk_roster(p_academy_id text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  return coalesce((
    with rows as (
      select distinct on (c.id, p.id)
             c.id as class_id, p.kind, p.id, p.belt, p.full_name,
             public.checkin_short_name(p.full_name) as name,
             a.status in ('present', 'late', 'visitor', 'walk_in') as here
      from public.coach_classes c
      join public.attendance a on a.class_id = c.id and a.status in ('reserved', 'present', 'late', 'visitor', 'walk_in')
      join public.checkin_people(p_academy_id) p
        on (p.kind = 'member' and p.id = a.member_id) or (p.kind = 'family' and p.id = a.family_member_id)
      where c.academy_id = p_academy_id
        and c.status <> 'cancelled'
        and c.date between current_date - 1 and current_date + 1
        and now() between public.class_starts_at(c.id) - interval '30 minutes' and public.class_ends_at(c.id)
      order by c.id, p.id, here desc
    ), named as (
      select r.*, count(*) over (partition by r.class_id, r.name) > 1 as twin from rows r
    )
    select json_agg(json_build_object(
      'class_id', class_id, 'kind', kind, 'id', id, 'name', name, 'here', here,
      -- Two people called "Emma S."? Show belts to tell them apart.
      'note', case when twin and belt is not null then initcap(belt) || ' belt' end
    ) order by full_name, id) from named
  ), '[]'::json);
end;
$$;

-- Someone tapped a name. Never asks for a PIN. Says who else in the family
-- isn't here yet, so they're one more tap.
create or replace function public.kiosk_tap(p_academy_id text, p_kind text, p_id uuid, p_class_id uuid default null)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_person record;
  v_result json;
  v_class uuid;
  v_root uuid;
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  select p.* into v_person from public.checkin_people(p_academy_id) p where p.kind = p_kind and p.id = p_id;
  if not found then
    return json_build_object('status', 'no_match');
  end if;
  -- An older iPad may still have "names need a PIN" on. Then their own PIN goes along.
  v_result := public.kiosk_check_in(
    p_academy_id,
    case when (select s.name_needs_pin from public.academy_kiosk_settings s where s.academy_id = p_academy_id)
         then public.checkin_pin_for(p_academy_id, p_kind, p_id) end,
    p_kind, p_id, null, p_class_id);
  if v_result ->> 'status' <> 'checked_in' then
    return v_result;
  end if;

  select a.class_id into v_class
  from public.attendance a join public.coach_classes c on c.id = a.class_id
  where c.academy_id = p_academy_id
    and (a.member_id = p_id or a.family_member_id = p_id)
    and a.status in ('present', 'late', 'visitor', 'walk_in')
    and (p_class_id is null or a.class_id = p_class_id)
    and now() between public.class_starts_at(c.id) - interval '30 minutes' and public.class_ends_at(c.id)
  order by a.checked_in_at desc nulls last
  limit 1;
  v_root := coalesce(v_person.parent_id, v_person.id);

  return (v_result::jsonb || jsonb_build_object(
    'class_id', v_class,
    'more', coalesce((
      select jsonb_agg(jsonb_build_object('kind', p.kind, 'id', p.id, 'name', public.checkin_short_name(p.full_name))
                       order by p.kind, p.full_name)
      from public.checkin_people(p_academy_id) p
      where (p.id = v_root or p.parent_id = v_root)
        and p.id <> p_id
        and (p.kind = 'family' or public.checkin_trains(p.id))
        and not exists (
          select 1 from public.attendance a
          where a.class_id = v_class
            and (a.member_id = p.id or a.family_member_id = p.id)
            and a.status in ('present', 'late', 'visitor', 'walk_in'))
    ), '[]'::jsonb)))::json;
end;
$$;

-- Same search as before, minus parents who don't train.
create or replace function public.kiosk_find_names(p_academy_id text, p_query text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := lower(btrim(coalesce(p_query, '')));
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if length(v_q) < 2 then
    return '[]'::json;
  end if;
  return coalesce((
    with hits as (
      select p.kind, p.id, public.checkin_short_name(p.full_name) as label, p.belt, p.full_name
      from public.checkin_people(p_academy_id) p
      where (left(lower(p.full_name), length(v_q)) = v_q
         or exists (
           select 1 from regexp_split_to_table(lower(p.full_name), '\s+') w
           where left(w, length(v_q)) = v_q))
        and (p.kind = 'family' or public.checkin_trains(p.id))
      order by p.full_name, p.id
      limit 4
    )
    select json_agg(json_build_object(
      'kind', kind, 'id', id, 'name', label,
      'note', case when (select count(*) from hits h where h.label = hits.label) > 1 and belt is not null
                   then initcap(belt) || ' belt' end
    ) order by full_name, id) from hits
  ), '[]'::json);
end;
$$;

-- ---------------------------------------------------------------------------
-- 2) Scanning with a phone: pick who's here
-- ---------------------------------------------------------------------------

-- The code on the screen changes every 30 seconds. After a good scan the phone
-- gets a pass, for this person and this class, that lasts 5 minutes: time to choose.
create or replace function public.scan_pass_signature(p_class_id uuid, p_expires bigint, p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  select encode(hmac('pass.' || p_class_id || '.' || p_expires || '.' || p_user_id, s.secret, 'sha256'), 'hex')
  from public.coach_classes c join public.academy_checkin_secrets s on s.academy_id = c.academy_id
  where c.id = p_class_id;
$$;
revoke all on function public.scan_pass_signature(uuid, bigint, uuid) from public, anon, authenticated;

create or replace function public.member_scan(p_token text)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_parts text[] := string_to_array(coalesce(p_token, ''), '.');
  v_now bigint := public.checkin_window();
  v_class public.coach_classes%rowtype;
  v_expires bigint := extract(epoch from now())::bigint + 300;
begin
  if v_uid is null then
    raise exception 'Sign in to check in.' using errcode = '42501';
  end if;
  if array_length(v_parts, 1) <> 3 or v_parts[2] !~ '^[0-9]{1,12}$' or v_parts[1] !~* '^[0-9a-f-]{36}$' then
    raise exception 'That code isn''t a My Gi check-in code.' using errcode = 'P0001';
  end if;
  if v_parts[2]::bigint not in (v_now, v_now - 1)
     or public.checkin_signature(v_parts[1]::uuid, v_parts[2]::bigint) is distinct from v_parts[3] then
    raise exception 'That code has expired. Scan the screen again.' using errcode = 'P0001';
  end if;
  select * into v_class from public.coach_classes where id = v_parts[1]::uuid;

  -- Not a member yet, or nobody else to ask about: same as before.
  if not public.is_academy_member(v_class.academy_id) or not exists (
    select 1 from public.family_members f where f.parent_user_id = v_uid and f.academy_id = v_class.academy_id
  ) then
    return public.member_qr_check_in(p_token);
  end if;

  return json_build_object(
    'status', 'choose',
    'academy_id', v_class.academy_id,
    'academy_name', (select name from public.academies where id = v_class.academy_id),
    'class_id', v_class.id,
    'class_title', v_class.title,
    'starts_at', public.class_starts_at(v_class.id),
    'pass', v_class.id || '.' || v_expires || '.' || public.scan_pass_signature(v_class.id, v_expires, v_uid),
    'people', (
      select json_agg(json_build_object(
        'id', x.id, 'name', x.name, 'is_you', x.is_you,
        'here', coalesce(x.status in ('present', 'late', 'visitor', 'walk_in'), false),
        'booked', coalesce(x.status = 'reserved', false)
      ) order by x.is_you, x.name)
      from (
        select p.id, split_part(p.full_name, ' ', 1) as name, p.kind = 'member' as is_you,
               (select a.status from public.attendance a
                where a.class_id = v_class.id and (a.member_id = p.id or a.family_member_id = p.id)
                order by a.created_at limit 1) as status
        from public.checkin_people(v_class.academy_id) p
        where (p.kind = 'member' and p.id = v_uid and public.checkin_trains(v_uid)) or p.parent_id = v_uid
      ) x
    )
  );
end;
$$;

create or replace function public.member_check_in_people(p_pass text, p_people uuid[])
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_parts text[] := string_to_array(coalesce(p_pass, ''), '.');
  v_class public.coach_classes%rowtype;
  v_person record;
  v_row public.attendance%rowtype;
  v_names text[] := '{}';
  v_undo uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'Sign in to check in.' using errcode = '42501';
  end if;
  if array_length(v_parts, 1) <> 3 or v_parts[2] !~ '^[0-9]{1,12}$' or v_parts[1] !~* '^[0-9a-f-]{36}$'
     or public.scan_pass_signature(v_parts[1]::uuid, v_parts[2]::bigint, v_uid) is distinct from v_parts[3]
     or v_parts[2]::bigint < extract(epoch from now()) then
    raise exception 'That took a little long. Scan the screen again.' using errcode = 'P0001';
  end if;
  select * into v_class from public.coach_classes where id = v_parts[1]::uuid for update;
  if v_class.status = 'cancelled' then
    raise exception 'This class was cancelled.' using errcode = 'P0001';
  end if;
  if not public.is_academy_member(v_class.academy_id) then
    raise exception 'Class not found.' using errcode = '42501';
  end if;
  if now() > public.class_ends_at(v_class.id) then
    raise exception 'This class has already ended.' using errcode = 'P0001';
  end if;

  -- Only the person who scanned and their own family.
  for v_person in
    select p.* from public.checkin_people(v_class.academy_id) p
    where p.id = any (coalesce(p_people, '{}')) and (p.id = v_uid or p.parent_id = v_uid)
    order by p.kind, p.full_name
  loop
    v_names := v_names || split_part(v_person.full_name, ' ', 1);
    select * into v_row from public.attendance a
    where a.class_id = v_class.id and (a.member_id = v_person.id or a.family_member_id = v_person.id)
    order by a.created_at limit 1;
    if found then
      if v_row.status not in ('present', 'late', 'visitor', 'walk_in') then
        update public.attendance set status = 'present', checked_in_at = now(), updated_at = now() where id = v_row.id;
        v_undo := v_undo || v_row.id;
      end if;
    else
      insert into public.attendance (class_id, member_id, family_member_id, member_name, member_email, status, checked_in_at, created_at)
      values (v_class.id,
              case when v_person.kind = 'member' then v_person.id end,
              case when v_person.kind = 'family' then v_person.id end,
              v_person.full_name,
              case when v_person.kind = 'member' then (select u.email::text from auth.users u where u.id = v_person.id) end,
              'present', now(), now())
      returning * into v_row;
      v_undo := v_undo || v_row.id;
    end if;
  end loop;
  if cardinality(v_names) = 0 then
    raise exception 'Pick who''s here.' using errcode = 'P0001';
  end if;
  return json_build_object(
    'status', 'family_checked_in', 'names', to_json(v_names), 'undo', to_json(v_undo),
    'class_id', v_class.id, 'class_title', v_class.title, 'starts_at', public.class_starts_at(v_class.id),
    'includes_you', v_uid = any (p_people));
end;
$$;

-- "Checked in by mistake?" Own family only, and only for a few minutes.
create or replace function public.member_undo_people(p_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_row public.attendance%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  for v_row in
    select a.* from public.attendance a
    left join public.family_members f on f.id = a.family_member_id
    where a.id = any (p_ids) and (a.member_id = auth.uid() or f.parent_user_id = auth.uid())
      and a.status = 'present' and a.checked_in_at > now() - interval '10 minutes'
  loop
    if v_row.created_at < v_row.checked_in_at - interval '1 second' then
      update public.attendance set status = 'reserved', checked_in_at = null, updated_at = now() where id = v_row.id;
    else
      delete from public.attendance where id = v_row.id;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3) Signing up: who's training, and the kids' names
-- ---------------------------------------------------------------------------

-- Works while waiting for approval. Kids can't be checked in or booked until
-- the gym lets the parent in.
create or replace function public.save_family_plan(p_academy_id text, p_trains boolean, p_kids text[])
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_added int := 0;
begin
  if v_uid is null or not exists (
    select 1 from public.academy_memberships m
    where m.academy_id = p_academy_id and m.user_id = v_uid and m.status in ('active', 'pending')
  ) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  -- A parent who doesn't train isn't offered as a training partner either.
  insert into public.member_settings (user_id, trains, partner_discoverable)
  values (v_uid, coalesce(p_trains, true), coalesce(p_trains, true))
  on conflict (user_id) do update
    set trains = excluded.trains,
        partner_discoverable = member_settings.partner_discoverable and excluded.trains,
        updated_at = timezone('utc', now());

  perform pg_advisory_xact_lock(hashtextextended('family:' || v_uid::text, 0));
  foreach v_name in array coalesce(p_kids, '{}') loop
    v_name := btrim(regexp_replace(coalesce(v_name, ''), '\s+', ' ', 'g'));
    continue when v_name = '' or length(v_name) > 80;
    continue when exists (select 1 from public.family_members f
                          where f.parent_user_id = v_uid and f.academy_id = p_academy_id and lower(f.full_name) = lower(v_name));
    exit when (select count(*) from public.family_members f
               where f.parent_user_id = v_uid and f.academy_id = p_academy_id) >= 12;
    insert into public.family_members (parent_user_id, academy_id, full_name, relationship)
    values (v_uid, p_academy_id, v_name, 'Child');
    v_added := v_added + 1;
  end loop;
  return v_added;
end;
$$;

-- For coaches: who's waiting, with their kids.
create or replace function public.list_new_students(p_academy_id text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  return coalesce((
    select json_agg(json_build_object(
      'membership_id', m.id,
      'name', coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email::text, '@', 1)),
      'email', u.email::text,
      'requested_at', m.created_at,
      'teen', u.raw_user_meta_data ->> 'age_group' = 'teen',
      'trains', public.checkin_trains(m.user_id),
      'kids', coalesce((select json_agg(split_part(f.full_name, ' ', 1) order by f.created_at) from public.family_members f
                        where f.parent_user_id = m.user_id and f.academy_id = m.academy_id), '[]'::json)
    ) order by m.created_at)
    from public.academy_memberships m join auth.users u on u.id = m.user_id
    where m.academy_id = p_academy_id and m.status = 'pending'
  ), '[]'::json);
end;
$$;

-- Turning someone away also removes the kids they typed in.
create or replace function public.review_academy_member(p_membership_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_membership public.academy_memberships%rowtype;
begin
  select * into v_membership from public.academy_memberships m where m.id = p_membership_id;
  if not found or not public.can_coach_at_academy(v_membership.academy_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_membership.status <> 'pending' then
    return;
  end if;
  if p_approve then
    update public.academy_memberships m
    set status = 'active', approved_at = timezone('utc', now()), approved_by = auth.uid()
    where m.id = p_membership_id;
  else
    delete from public.family_members f
    where f.parent_user_id = v_membership.user_id and f.academy_id = v_membership.academy_id;
    delete from public.academy_memberships m where m.id = p_membership_id;
  end if;
end;
$$;

-- Someone waiting can look at the week ahead: class names and times, no people.
create or replace function public.gym_week(p_academy_id text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.academy_memberships m
    where m.academy_id = p_academy_id and m.user_id = auth.uid() and m.status in ('active', 'pending')
  ) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  return coalesce((
    select json_agg(json_build_object('id', x.id, 'title', x.title, 'starts_at', x.starts_at) order by x.starts_at)
    from (
      select c.id, c.title, public.class_starts_at(c.id) as starts_at
      from public.coach_classes c
      where c.academy_id = p_academy_id and c.status <> 'cancelled'
        and c.date between current_date - 1 and current_date + 8
    ) x
    where x.starts_at between now() and now() + interval '7 days'
  ), '[]'::json);
end;
$$;

do $$ declare f text; begin
  foreach f in array array[
    'gym_week(text)', 'kiosk_roster(text)', 'kiosk_tap(text, text, uuid, uuid)', 'kiosk_find_names(text, text)',
    'member_scan(text)', 'member_check_in_people(text, uuid[])', 'member_undo_people(uuid[])',
    'save_family_plan(text, boolean, text[])', 'list_new_students(text)', 'review_academy_member(uuid, boolean)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
