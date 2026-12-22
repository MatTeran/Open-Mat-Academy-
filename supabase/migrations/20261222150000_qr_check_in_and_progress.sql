-- QR check-in at the front desk, and "My Progress" numbers built from check-ins.
--
-- The front-desk screen (Coach Web) shows a QR code for the class that is open
-- for check-in. The code is signed with a per-gym secret and changes every
-- 30 seconds, so a photo of it stops working almost right away. Scanning it
-- checks the member in exactly like the coach roster or the app does.

create extension if not exists "pgcrypto";

create table if not exists public.academy_checkin_secrets (
  academy_id text primary key references public.academies (id) on delete cascade,
  secret text not null default encode(gen_random_bytes(32), 'hex'),
  created_at timestamptz not null default timezone('utc', now())
);

-- Only the functions below read secrets; no one can select them directly.
alter table public.academy_checkin_secrets enable row level security;
revoke all on public.academy_checkin_secrets from anon, authenticated;

create or replace function public.checkin_signature(p_class_id uuid, p_window bigint)
returns text
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_academy text;
  v_secret text;
begin
  select academy_id into v_academy from public.coach_classes where id = p_class_id;
  if v_academy is null then
    return null;
  end if;
  insert into public.academy_checkin_secrets (academy_id) values (v_academy)
  on conflict (academy_id) do nothing;
  select secret into v_secret from public.academy_checkin_secrets where academy_id = v_academy;
  return left(encode(hmac(p_class_id::text || '.' || p_window::text, v_secret, 'sha256'), 'hex'), 20);
end;
$$;

revoke all on function public.checkin_signature(uuid, bigint) from public, anon, authenticated;

create or replace function public.checkin_window(p_at timestamptz default now())
returns bigint
language sql
stable
as $$
  select floor(extract(epoch from p_at) / 30)::bigint;
$$;

-- Front desk: the class open for check-in right now (30 min before start
-- until it ends), or the next one today, with a fresh code and who just arrived.
create or replace function public.coach_front_desk(p_academy_id text)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_class public.coach_classes%rowtype;
  v_open boolean := false;
  v_window bigint := public.checkin_window();
  v_starts timestamptz;
  v_result json;
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  select c.* into v_class
  from public.coach_classes c
  where c.academy_id = p_academy_id
    and c.status <> 'cancelled'
    and c.date between current_date - 1 and current_date + 1
    and now() between public.class_starts_at(c.id) - interval '30 minutes' and public.class_ends_at(c.id)
  order by public.class_starts_at(c.id)
  limit 1;

  if found then
    v_open := true;
  else
    select c.* into v_class
    from public.coach_classes c
    where c.academy_id = p_academy_id
      and c.status <> 'cancelled'
      and c.date between current_date - 1 and current_date + 2
      and public.class_starts_at(c.id) > now()
    order by public.class_starts_at(c.id)
    limit 1;
  end if;

  if v_class.id is null then
    return json_build_object('academy_name', (select name from public.academies where id = p_academy_id), 'class', null);
  end if;

  v_starts := public.class_starts_at(v_class.id);

  select json_build_object(
    'academy_name', (select name from public.academies where id = p_academy_id),
    'open', v_open,
    'server_time', now(),
    'seconds_left', 30 - (floor(extract(epoch from now()))::bigint % 30),
    'token', case when v_open
      then v_class.id::text || '.' || v_window::text || '.' || public.checkin_signature(v_class.id, v_window)
      else null end,
    'class', json_build_object(
      'id', v_class.id,
      'title', v_class.title,
      'starts_at', v_starts,
      'ends_at', public.class_ends_at(v_class.id),
      'instructor_name', v_class.instructor_name,
      'opens_at', v_starts - interval '30 minutes'
    ),
    'checked_in', (
      select count(*) from public.attendance a
      where a.class_id = v_class.id and a.status in ('present', 'late', 'visitor', 'walk_in')
    ),
    'reserved', (
      select count(*) from public.attendance a
      where a.class_id = v_class.id and a.status = 'reserved'
    ),
    'arrivals', coalesce((
      select json_agg(x order by x.at desc)
      from (
        select a.member_name as name, coalesce(a.checked_in_at, a.updated_at) as at
        from public.attendance a
        where a.class_id = v_class.id and a.status in ('present', 'late', 'visitor', 'walk_in')
        order by coalesce(a.checked_in_at, a.updated_at) desc
        limit 6
      ) x
    ), '[]'::json)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.coach_front_desk(text) from public, anon;
grant execute on function public.coach_front_desk(text) to authenticated;

-- Progress numbers for one member at one gym, built only from check-ins and
-- belt promotions. Used by "My Progress" and the after-scan screen.
create or replace function public.member_progress(p_academy_id text)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_week date := date_trunc('week', current_date)::date;
  v_streak int := 0;
  v_cursor date;
  v_last_promo date;
  v_result json;
begin
  if v_uid is null or not public.is_academy_member(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  create temporary table if not exists pg_temp.my_visits (
    class_id uuid, day date, starts_at timestamptz, minutes int, gi_type text, is_open_mat boolean
  ) on commit drop;
  delete from pg_temp.my_visits;

  insert into pg_temp.my_visits
  select c.id, c.date, public.class_starts_at(c.id),
         greatest(0, extract(epoch from public.class_ends_at(c.id) - public.class_starts_at(c.id)) / 60)::int,
         c.gi_type, coalesce(c.is_open_mat, false)
  from public.attendance a
  join public.coach_classes c on c.id = a.class_id
  where a.member_id = v_uid
    and c.academy_id = p_academy_id
    and a.status in ('present', 'late', 'visitor', 'walk_in');

  -- Weekly streak: weeks in a row with at least one class. This week counts
  -- once trained; until then the streak runs to last week.
  v_cursor := case when exists (select 1 from pg_temp.my_visits where day >= v_week)
                   then v_week else v_week - 7 end;
  while exists (select 1 from pg_temp.my_visits where day >= v_cursor and day < v_cursor + 7) loop
    v_streak := v_streak + 1;
    v_cursor := v_cursor - 7;
  end loop;

  select greatest(
    (select max(p.date) from public.promotion_history p where p.member_id = v_uid and p.academy_id = p_academy_id),
    (select d.promotion_date::date from public.member_development d where d.member_id = v_uid and d.academy_id = p_academy_id)
  ) into v_last_promo;

  select json_build_object(
    'streak_weeks', v_streak,
    'classes_total', (select count(*) from pg_temp.my_visits),
    'classes_this_month', (select count(*) from pg_temp.my_visits where day >= date_trunc('month', current_date)::date),
    'mat_minutes_year', (select coalesce(sum(minutes), 0) from pg_temp.my_visits where day >= date_trunc('year', current_date)::date),
    'classes_since_promotion', case when v_last_promo is null then null
      else (select count(*) from pg_temp.my_visits where day > v_last_promo) end,
    'last_promotion', v_last_promo,
    'belt', (select d.belt from public.member_development d where d.member_id = v_uid and d.academy_id = p_academy_id),
    'stripes', (select d.stripes from public.member_development d where d.member_id = v_uid and d.academy_id = p_academy_id),
    'belt_since', (select coalesce(d.time_at_belt_started_at::date, d.promotion_date::date)
                   from public.member_development d where d.member_id = v_uid and d.academy_id = p_academy_id),
    'weeks', (
      select json_agg(json_build_object('week', w::date, 'classes',
        (select count(*) from pg_temp.my_visits v where v.day >= w::date and v.day < w::date + 7)) order by w)
      from generate_series(v_week - 77, v_week, interval '7 days') w
    ),
    'mix_30', json_build_object(
      'gi', (select count(*) from pg_temp.my_visits where day >= current_date - 30 and not is_open_mat and gi_type in ('gi', 'gi_no_gi')),
      'no_gi', (select count(*) from pg_temp.my_visits where day >= current_date - 30 and not is_open_mat and gi_type = 'no_gi'),
      'open_mat', (select count(*) from pg_temp.my_visits where day >= current_date - 30 and is_open_mat),
      'other', (select count(*) from pg_temp.my_visits where day >= current_date - 30 and not is_open_mat and gi_type = 'none')
    ),
    'usual', coalesce((
      select json_agg(json_build_object('dow', dow, 'part', part, 'open_mat', open_mat, 'count', n) order by n desc)
      from (
        select extract(isodow from starts_at at time zone public.class_timezone(class_id))::int as dow,
               case when extract(hour from starts_at at time zone public.class_timezone(class_id)) < 12 then 'morning'
                    when extract(hour from starts_at at time zone public.class_timezone(class_id)) < 17 then 'afternoon'
                    else 'evening' end as part,
               bool_or(is_open_mat) as open_mat,
               count(*) as n
        from pg_temp.my_visits
        where day >= current_date - 90
        group by 1, 2
        order by n desc
        limit 3
      ) u
      where n >= 2
    ), '[]'::json)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.member_progress(text) from public, anon;
grant execute on function public.member_progress(text) to authenticated;

-- Scan: check in with a front-desk code. Not a member of that gym yet?
-- Returns the gym so the app can show "Join <gym>" instead.
create or replace function public.member_qr_check_in(p_token text)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_parts text[];
  v_class_id uuid;
  v_window bigint;
  v_now bigint := public.checkin_window();
  v_class public.coach_classes%rowtype;
  v_academy record;
  v_progress json;
begin
  if v_uid is null then
    raise exception 'Sign in to check in.' using errcode = '42501';
  end if;

  v_parts := string_to_array(coalesce(p_token, ''), '.');
  if array_length(v_parts, 1) <> 3 or v_parts[2] !~ '^[0-9]{1,12}$' or v_parts[1] !~* '^[0-9a-f-]{36}$' then
    raise exception 'That code isn''t a My Gi check-in code.' using errcode = 'P0001';
  end if;
  v_class_id := v_parts[1]::uuid;
  v_window := v_parts[2]::bigint;

  -- Current code or the one just before it (scan right as it changes).
  if v_window not in (v_now, v_now - 1)
     or public.checkin_signature(v_class_id, v_window) is distinct from v_parts[3] then
    raise exception 'That code has expired. Scan the screen again.' using errcode = 'P0001';
  end if;

  select * into v_class from public.coach_classes where id = v_class_id;
  select a.id, a.name, a.join_code into v_academy from public.academies a where a.id = v_class.academy_id;

  if not public.is_academy_member(v_class.academy_id) then
    return json_build_object(
      'status', 'join',
      'academy_id', v_academy.id,
      'academy_name', v_academy.name,
      'join_code', v_academy.join_code
    );
  end if;

  perform public.member_check_in(v_class_id);
  v_progress := public.member_progress(v_class.academy_id);

  return json_build_object(
    'status', 'checked_in',
    'academy_id', v_academy.id,
    'academy_name', v_academy.name,
    'class_id', v_class.id,
    'class_title', v_class.title,
    'starts_at', public.class_starts_at(v_class.id),
    'progress', v_progress
  );
end;
$$;

revoke all on function public.member_qr_check_in(text) from public, anon;
grant execute on function public.member_qr_check_in(text) to authenticated;
