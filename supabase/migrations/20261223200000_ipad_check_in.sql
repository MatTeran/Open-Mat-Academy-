-- iPad check-in at the front desk, for people without their phone.
--
-- A coach leaves an iPad on the check-in screen. Students enter a 4-digit PIN
-- or tap their name. It counts exactly like a QR scan. Every kiosk function
-- needs a signed-in coach at that gym: the iPad is signed in as one.
-- PINs only check people in. They never sign anyone in to My Gi.

create table if not exists public.checkin_pins (
  id uuid primary key default gen_random_uuid(),
  academy_id text not null references public.academies (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  family_member_id uuid references public.family_members (id) on delete cascade,
  pin text not null check (pin ~ '^[0-9]{4}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((user_id is null) <> (family_member_id is null)),
  unique (academy_id, pin)
);
create unique index if not exists checkin_pins_user_uidx
  on public.checkin_pins (academy_id, user_id) where user_id is not null;
create unique index if not exists checkin_pins_family_uidx
  on public.checkin_pins (academy_id, family_member_id) where family_member_id is not null;

create table if not exists public.academy_kiosk_settings (
  academy_id text primary key references public.academies (id) on delete cascade,
  name_needs_pin boolean not null default false,
  coach_pin text check (coach_pin ~ '^[0-9]{4}$'),
  updated_at timestamptz not null default now()
);

-- Only the functions below read or write these.
alter table public.checkin_pins enable row level security;
alter table public.academy_kiosk_settings enable row level security;
revoke all on public.checkin_pins, public.academy_kiosk_settings from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers (not callable from the apps)
-- ---------------------------------------------------------------------------

-- Everyone who can check in at a gym: active members, and the family of active members.
create or replace function public.checkin_people(p_academy_id text)
returns table (kind text, id uuid, parent_id uuid, full_name text, belt text)
language sql
stable
security definer
set search_path = public
as $$
  select 'member', m.user_id, null::uuid,
         coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email::text, '@', 1), 'Member'),
         d.belt::text
  from public.academy_memberships m
  join auth.users u on u.id = m.user_id
  left join public.member_development d on d.member_id = m.user_id and d.academy_id = p_academy_id
  where m.academy_id = p_academy_id and m.status = 'active'
  union all
  select 'family', f.id, f.parent_user_id, btrim(f.full_name), f.belt
  from public.family_members f
  join public.academy_memberships m
    on m.academy_id = f.academy_id and m.user_id = f.parent_user_id and m.status = 'active'
  where f.academy_id = p_academy_id;
$$;

-- "Emma Smith" -> "Emma S.": the screen faces the room.
create or replace function public.checkin_short_name(p_name text)
returns text
language sql
immutable
as $$
  select case when array_length(w, 1) > 1
              then w[1] || ' ' || upper(left(w[array_length(w, 1)], 1)) || '.'
              else coalesce(w[1], 'Member') end
  from (select regexp_split_to_array(nullif(btrim(p_name), ''), '\s+') as w) s;
$$;

-- The person's PIN, made the first time it's needed. p_new swaps it for another.
create or replace function public.checkin_pin_for(p_academy_id text, p_kind text, p_id uuid, p_new boolean default false)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_pin text;
  v_row uuid;
begin
  select id, pin into v_row, v_pin from public.checkin_pins
  where academy_id = p_academy_id
    and ((p_kind = 'member' and user_id = p_id) or (p_kind = 'family' and family_member_id = p_id));
  if v_row is not null and not p_new then
    return v_pin;
  end if;

  for i in 1..200 loop
    v_pin := lpad(floor(random() * 10000)::int::text, 4, '0');
    -- Skip the ones people try first.
    continue when v_pin ~ '^(.)\1{3}$' or v_pin in ('1234', '4321', '0123');
    begin
      if v_row is not null then
        update public.checkin_pins set pin = v_pin, updated_at = now() where id = v_row;
      else
        insert into public.checkin_pins (academy_id, user_id, family_member_id, pin)
        values (p_academy_id,
                case when p_kind = 'member' then p_id end,
                case when p_kind = 'family' then p_id end,
                v_pin);
      end if;
      return v_pin;
    exception when unique_violation then
      -- Taken, or made for this person at the same moment on another device.
      if v_row is null then
        select id, pin into v_row, v_pin from public.checkin_pins
        where academy_id = p_academy_id
          and ((p_kind = 'member' and user_id = p_id) or (p_kind = 'family' and family_member_id = p_id));
        if v_row is not null and not p_new then
          return v_pin;
        end if;
      end if;
    end;
  end loop;
  raise exception 'Could not make a PIN. Please try again.' using errcode = 'P0001';
end;
$$;

revoke all on function public.checkin_people(text) from public, anon, authenticated;
revoke all on function public.checkin_short_name(text) from public, anon, authenticated;
revoke all on function public.checkin_pin_for(text, text, uuid, boolean) from public, anon, authenticated;

-- A person and their family, with PINs.
create or replace function public.checkin_pin_list(p_academy_id text, p_user_id uuid)
returns json
language sql
volatile
security definer
set search_path = public
as $$
  select coalesce(json_agg(json_build_object(
    'kind', p.kind, 'id', p.id, 'name', p.full_name,
    'pin', public.checkin_pin_for(p_academy_id, p.kind, p.id)
  ) order by p.kind desc, p.full_name), '[]'::json)
  from public.checkin_people(p_academy_id) p
  where (p.kind = 'member' and p.id = p_user_id) or (p.kind = 'family' and p.parent_id = p_user_id);
$$;
revoke all on function public.checkin_pin_list(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Member app: my PIN and my family's
-- ---------------------------------------------------------------------------
create or replace function public.my_checkin_pins(p_academy_id text)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_academy_member(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  return public.checkin_pin_list(p_academy_id, auth.uid());
end;
$$;

create or replace function public.set_my_checkin_pin(p_academy_id text, p_kind text, p_id uuid, p_pin text)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_academy_member(p_academy_id) or not exists (
    select 1 from public.checkin_people(p_academy_id) p
    where p.kind = p_kind and p.id = p_id
      and ((p.kind = 'member' and p.id = auth.uid()) or (p.kind = 'family' and p.parent_id = auth.uid()))
  ) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then
    raise exception 'A PIN is 4 numbers.' using errcode = 'P0001';
  end if;
  perform public.checkin_pin_for(p_academy_id, p_kind, p_id);
  begin
    update public.checkin_pins set pin = p_pin, updated_at = now()
    where academy_id = p_academy_id
      and ((p_kind = 'member' and user_id = p_id) or (p_kind = 'family' and family_member_id = p_id));
  exception when unique_violation then
    raise exception 'That PIN can''t be used. Try a different one.' using errcode = 'P0001';
  end;
  return public.checkin_pin_list(p_academy_id, auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- Coach app: look up or replace a student's PIN, and the iPad's settings
-- ---------------------------------------------------------------------------
create or replace function public.coach_checkin_pins(p_academy_id text, p_user_id uuid)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  return public.checkin_pin_list(p_academy_id, p_user_id);
end;
$$;

create or replace function public.coach_new_checkin_pin(p_academy_id text, p_kind text, p_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if not public.can_coach_at_academy(p_academy_id)
     or not exists (select 1 from public.checkin_people(p_academy_id) p where p.kind = p_kind and p.id = p_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  return public.checkin_pin_for(p_academy_id, p_kind, p_id, true);
end;
$$;

create or replace function public.kiosk_settings(p_academy_id text)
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
  return coalesce(
    (select json_build_object('name_needs_pin', s.name_needs_pin, 'coach_pin', s.coach_pin)
     from public.academy_kiosk_settings s where s.academy_id = p_academy_id),
    json_build_object('name_needs_pin', false, 'coach_pin', null));
end;
$$;

create or replace function public.set_kiosk_settings(p_academy_id text, p_name_needs_pin boolean, p_coach_pin text)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if coalesce(p_coach_pin, '') !~ '^[0-9]{4}$' then
    raise exception 'The coach PIN is 4 numbers.' using errcode = 'P0001';
  end if;
  insert into public.academy_kiosk_settings (academy_id, name_needs_pin, coach_pin)
  values (p_academy_id, coalesce(p_name_needs_pin, false), p_coach_pin)
  on conflict (academy_id) do update
    set name_needs_pin = excluded.name_needs_pin, coach_pin = excluded.coach_pin, updated_at = now();
  return public.kiosk_settings(p_academy_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- The iPad itself
-- ---------------------------------------------------------------------------

-- Every class open for check-in right now (30 minutes before start until it
-- ends), each with its own QR code, plus the next one coming up.
create or replace function public.kiosk_classes(p_academy_id text)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_window bigint := public.checkin_window();
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  return json_build_object(
    'academy_name', (select name from public.academies where id = p_academy_id),
    'seconds_left', 30 - (floor(extract(epoch from now()))::bigint % 30),
    'classes', coalesce((
      select json_agg(json_build_object(
        'id', c.id, 'title', c.title, 'instructor_name', c.instructor_name,
        'starts_at', public.class_starts_at(c.id), 'ends_at', public.class_ends_at(c.id),
        'token', c.id::text || '.' || v_window::text || '.' || public.checkin_signature(c.id, v_window)
      ) order by public.class_starts_at(c.id), c.title)
      from public.coach_classes c
      where c.academy_id = p_academy_id
        and c.status <> 'cancelled'
        and c.date between current_date - 1 and current_date + 1
        and now() between public.class_starts_at(c.id) - interval '30 minutes' and public.class_ends_at(c.id)
    ), '[]'::json),
    'next', (
      select json_build_object('title', c.title, 'starts_at', public.class_starts_at(c.id),
                               'opens_at', public.class_starts_at(c.id) - interval '30 minutes')
      from public.coach_classes c
      where c.academy_id = p_academy_id
        and c.status <> 'cancelled'
        and c.date between current_date - 1 and current_date + 7
        and public.class_starts_at(c.id) - interval '30 minutes' > now()
      order by public.class_starts_at(c.id)
      limit 1
    )
  );
end;
$$;

-- Name search: two letters or more, first name and last initial only.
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
      where left(lower(p.full_name), length(v_q)) = v_q
         or exists (
           select 1 from regexp_split_to_table(lower(p.full_name), '\s+') w
           where left(w, length(v_q)) = v_q)
      order by p.full_name, p.id
      limit 4
    )
    select json_agg(json_build_object(
      'kind', kind, 'id', id, 'name', label,
      -- Two people called "Emma S."? Show belts to tell them apart.
      'note', case when (select count(*) from hits h where h.label = hits.label) > 1 and belt is not null
                   then initcap(belt) || ' belt' end
    ) order by full_name, id) from hits
  ), '[]'::json);
end;
$$;

-- Check in with a PIN, or by tapping a name. Returns what the iPad shows next:
--   no_match | need_pin | family | pick_class | no_class | checked_in
create or replace function public.kiosk_check_in(
  p_academy_id text,
  p_pin text default null,
  p_kind text default null,
  p_id uuid default null,
  p_people uuid[] default null,
  p_class_id uuid default null
)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_here constant text[] := array['present', 'late', 'visitor', 'walk_in'];
  v_owner record;
  v_person record;
  v_people uuid[];
  v_classes uuid[];
  v_reserved uuid[];
  v_class public.coach_classes%rowtype;
  v_row public.attendance%rowtype;
  v_names text[] := '{}';
  v_undo uuid[] := '{}';
  v_month int;
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  -- Whose PIN is it?
  if p_pin is not null then
    select p.* into v_owner
    from public.checkin_pins k
    join public.checkin_people(p_academy_id) p
      on (p.kind = 'member' and p.id = k.user_id) or (p.kind = 'family' and p.id = k.family_member_id)
    where k.academy_id = p_academy_id and k.pin = p_pin;
    if not found then
      return json_build_object('status', 'no_match');
    end if;
  end if;

  if p_id is not null then
    -- Tapped a name.
    select p.* into v_person from public.checkin_people(p_academy_id) p where p.kind = p_kind and p.id = p_id;
    if not found then
      return json_build_object('status', 'no_match');
    end if;
    if coalesce((select s.name_needs_pin from public.academy_kiosk_settings s where s.academy_id = p_academy_id), false) then
      if p_pin is null then
        return json_build_object('status', 'need_pin');
      end if;
      -- Their own PIN, or their parent's.
      if v_owner.id <> v_person.id and v_owner.id is distinct from v_person.parent_id then
        return json_build_object('status', 'no_match');
      end if;
    end if;
    v_people := array[v_person.id];
  elsif p_pin is null then
    return json_build_object('status', 'no_match');
  elsif p_people is not null then
    -- Chosen from the family list: only this PIN's own family.
    select array_agg(p.id) into v_people
    from public.checkin_people(p_academy_id) p
    where p.id = any (p_people) and (p.id = v_owner.id or p.parent_id = v_owner.id);
    if v_people is null then
      return json_build_object('status', 'no_match');
    end if;
  elsif v_owner.kind = 'member' and exists (
    select 1 from public.checkin_people(p_academy_id) p where p.parent_id = v_owner.id
  ) then
    return json_build_object('status', 'family', 'people', (
      select json_agg(json_build_object('id', p.id, 'name', public.checkin_short_name(p.full_name), 'is_parent', p.id = v_owner.id)
                      order by p.id = v_owner.id, p.full_name)
      from public.checkin_people(p_academy_id) p
      where p.id = v_owner.id or p.parent_id = v_owner.id
    ));
  else
    v_people := array[v_owner.id];
  end if;

  -- Which class? The only one open, or the only one they reserved. Else ask.
  select coalesce(array_agg(c.id order by public.class_starts_at(c.id), c.title), '{}') into v_classes
  from public.coach_classes c
  where c.academy_id = p_academy_id
    and c.status <> 'cancelled'
    and c.date between current_date - 1 and current_date + 1
    and now() between public.class_starts_at(c.id) - interval '30 minutes' and public.class_ends_at(c.id);
  if cardinality(v_classes) = 0 or (p_class_id is not null and not (p_class_id = any (v_classes))) then
    return json_build_object('status', 'no_class');
  end if;
  if p_class_id is not null then
    v_classes := array[p_class_id];
  elsif cardinality(v_classes) > 1 then
    select array_agg(distinct a.class_id) into v_reserved
    from public.attendance a
    where a.class_id = any (v_classes)
      and (a.member_id = any (v_people) or a.family_member_id = any (v_people))
      and a.status = 'reserved';
    if cardinality(v_reserved) = 1 then
      v_classes := v_reserved;
    else
      return json_build_object('status', 'pick_class', 'classes', (
        select json_agg(json_build_object('id', c.id, 'title', c.title, 'starts_at', public.class_starts_at(c.id),
                                          'instructor_name', c.instructor_name)
                        order by public.class_starts_at(c.id), c.title)
        from public.coach_classes c where c.id = any (v_classes)
      ));
    end if;
  end if;

  select * into v_class from public.coach_classes where id = v_classes[1] for update;

  for v_person in
    select p.* from public.checkin_people(p_academy_id) p where p.id = any (v_people) order by p.kind, p.full_name
  loop
    v_names := v_names || split_part(v_person.full_name, ' ', 1);
    select * into v_row from public.attendance a
    where a.class_id = v_class.id
      and ((v_person.kind = 'member' and a.member_id = v_person.id)
        or (v_person.kind = 'family' and a.family_member_id = v_person.id))
    order by a.created_at limit 1;
    if found then
      if not (v_row.status = any (v_here)) then
        update public.attendance set status = 'present', checked_in_at = now(), updated_at = now() where id = v_row.id;
        v_undo := v_undo || v_row.id;
      end if;
    else
      insert into public.attendance (class_id, member_id, family_member_id, member_name, member_email, status, checked_in_at, created_at)
      values (
        v_class.id,
        case when v_person.kind = 'member' then v_person.id end,
        case when v_person.kind = 'family' then v_person.id end,
        v_person.full_name,
        case when v_person.kind = 'member' then (select u.email::text from auth.users u where u.id = v_person.id) end,
        'present', now(), now()
      ) returning * into v_row;
      v_undo := v_undo || v_row.id;
    end if;
  end loop;

  if cardinality(v_people) = 1 then
    select count(*) into v_month
    from public.attendance a join public.coach_classes c on c.id = a.class_id
    where c.academy_id = p_academy_id
      and c.date >= date_trunc('month', v_class.date)::date
      and a.status = any (v_here)
      and (a.member_id = v_people[1] or a.family_member_id = v_people[1]);
  end if;

  return json_build_object(
    'status', 'checked_in',
    'names', to_json(v_names),
    'already', cardinality(v_undo) = 0,
    'undo', to_json(v_undo),
    'class_title', v_class.title,
    'starts_at', public.class_starts_at(v_class.id),
    'classes_this_month', v_month
  );
end;
$$;

-- "Not you? Undo": only check-ins made in the last few minutes.
create or replace function public.kiosk_undo(p_academy_id text, p_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_row public.attendance%rowtype;
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  for v_row in
    select a.* from public.attendance a
    join public.coach_classes c on c.id = a.class_id
    where a.id = any (p_ids) and c.academy_id = p_academy_id
      and a.status = 'present' and a.checked_in_at > now() - interval '5 minutes'
  loop
    if v_row.created_at < v_row.checked_in_at - interval '1 second' then
      update public.attendance set status = 'reserved', checked_in_at = null, updated_at = now() where id = v_row.id;
    else
      delete from public.attendance where id = v_row.id;
    end if;
  end loop;
end;
$$;

do $$ declare f text; begin
  foreach f in array array[
    'my_checkin_pins(text)', 'set_my_checkin_pin(text, text, uuid, text)',
    'coach_checkin_pins(text, uuid)', 'coach_new_checkin_pin(text, text, uuid)',
    'kiosk_settings(text)', 'set_kiosk_settings(text, boolean, text)',
    'kiosk_classes(text)', 'kiosk_find_names(text, text)',
    'kiosk_check_in(text, text, text, uuid, uuid[], uuid)', 'kiosk_undo(text, uuid[])'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
