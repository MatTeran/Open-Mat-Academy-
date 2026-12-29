-- Weekly classes that really repeat. A coach adds a class once, picks its days,
-- and it stays on the schedule (always 8 weeks ahead) until they stop it.

create table if not exists public.class_series (
  id uuid primary key default gen_random_uuid(),
  academy_id text not null references public.academies (id) on delete cascade,
  location_id text references public.locations (id) on delete set null,
  weekdays int[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]),
  title text not null check (btrim(title) <> ''),
  description text,
  start_time text not null check (start_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  end_time text not null check (end_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  instructor_id uuid references auth.users (id) on delete set null,
  instructor_name text not null,
  gi_type text not null,
  level text not null,
  audience text not null,
  capacity integer not null check (capacity > 0),
  is_open_mat boolean not null default false,
  is_seminar boolean not null default false,
  starts_on date not null,
  ends_on date,
  made_through date not null,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists class_series_academy_idx on public.class_series (academy_id);

alter table public.class_series enable row level security;
drop policy if exists "Coaches can read weekly classes" on public.class_series;
create policy "Coaches can read weekly classes" on public.class_series
  for select to authenticated using (public.can_coach_at_academy(academy_id));
revoke all on public.class_series from anon, authenticated;
grant select on public.class_series to authenticated;

alter table public.coach_classes
  add column if not exists series_id uuid references public.class_series (id) on delete set null;
create index if not exists coach_classes_series_idx on public.coach_classes (series_id, date);

-- When a coach deletes their account, their weekly classes stop using their name.
create or replace function public.class_series_former_coach()
returns trigger language plpgsql set search_path = public
as $$
begin
  if old.instructor_id is not null and new.instructor_id is null then
    new.instructor_name := 'Former coach';
  end if;
  return new;
end;
$$;
drop trigger if exists class_series_former_coach on public.class_series;
create trigger class_series_former_coach before update of instructor_id on public.class_series
  for each row execute function public.class_series_former_coach();

-- Adds the missing classes of one weekly class, up to 8 weeks from now.
create or replace function public.extend_class_series(p_series_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  s public.class_series%rowtype;
  v_to date;
begin
  select * into s from public.class_series where id = p_series_id for update;
  if not found then return; end if;
  v_to := least(coalesce(s.ends_on, 'infinity'::date), greatest(current_date, s.starts_on) + 56);
  if v_to <= s.made_through then return; end if;
  insert into public.coach_classes (series_id, academy_id, location_id, title, description, date, start_time, end_time,
    instructor_id, instructor_name, gi_type, level, audience, capacity, is_open_mat, is_seminar, recurrence, status)
  select s.id, s.academy_id, s.location_id, s.title, s.description, d::date, s.start_time, s.end_time,
    s.instructor_id, s.instructor_name, s.gi_type, s.level, s.audience, s.capacity, s.is_open_mat, s.is_seminar, 'weekly', 'scheduled'
  from generate_series(greatest(s.made_through + 1, current_date - 1), v_to, interval '1 day') d
  where extract(isodow from d)::int = any (s.weekdays);
  update public.class_series set made_through = v_to where id = s.id;
end;
$$;

create or replace function public.create_weekly_class(p_academy_id text, p_days int[], p_start date, p_class jsonb)
returns setof public.coach_classes language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not public.can_coach_at_academy(p_academy_id) then
    raise exception 'You do not have permission to do that at this academy.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_days), 0) = 0 then
    raise exception 'Pick at least one day.' using errcode = '22023';
  end if;
  if p_start is null or p_start < current_date - 1 or p_start > current_date + 366 then
    raise exception 'Pick a start day from today on.' using errcode = '22023';
  end if;
  if (p_class ->> 'end_time') <= (p_class ->> 'start_time') then
    raise exception 'The class has to end after it starts.' using errcode = '22023';
  end if;
  insert into public.class_series (academy_id, location_id, weekdays, title, description, start_time, end_time,
    instructor_id, instructor_name, gi_type, level, audience, capacity, is_open_mat, is_seminar, starts_on, made_through)
  values (p_academy_id,
    (select l.id from public.locations l where l.id = p_class ->> 'location_id' and l.academy_id = p_academy_id),
    array(select distinct unnest(p_days) order by 1), btrim(p_class ->> 'title'), nullif(btrim(p_class ->> 'description'), ''),
    p_class ->> 'start_time', p_class ->> 'end_time', auth.uid(), coalesce(nullif(btrim(p_class ->> 'instructor_name'), ''), 'Coach'),
    p_class ->> 'gi_type', p_class ->> 'level', p_class ->> 'audience', (p_class ->> 'capacity')::int,
    coalesce((p_class ->> 'is_open_mat')::boolean, false), coalesce((p_class ->> 'is_seminar')::boolean, false),
    p_start, p_start - 1)
  returning id into v_id;
  perform public.extend_class_series(v_id);
  return query select * from public.coach_classes where series_id = v_id order by date;
end;
$$;

-- Changes this class and every later one. Days already past stay as they were.
create or replace function public.change_weekly_class(p_class_id uuid, p_changes jsonb)
returns setof public.coach_classes language plpgsql security definer set search_path = public
as $$
declare
  c public.coach_classes%rowtype;
begin
  select * into c from public.coach_classes where id = p_class_id;
  if not found or auth.uid() is null or not public.can_coach_at_academy(c.academy_id) then
    raise exception 'You do not have permission to do that at this academy.' using errcode = '42501';
  end if;
  if c.series_id is null then
    raise exception 'This class does not repeat.' using errcode = '22023';
  end if;
  if coalesce(p_changes ->> 'end_time', c.end_time) <= coalesce(p_changes ->> 'start_time', c.start_time) then
    raise exception 'The class has to end after it starts.' using errcode = '22023';
  end if;
  perform 1 from public.class_series where id = c.series_id for update;
  update public.class_series s set
    title = coalesce(nullif(btrim(p_changes ->> 'title'), ''), s.title),
    start_time = coalesce(p_changes ->> 'start_time', s.start_time),
    end_time = coalesce(p_changes ->> 'end_time', s.end_time),
    instructor_name = coalesce(nullif(btrim(p_changes ->> 'instructor_name'), ''), s.instructor_name),
    gi_type = coalesce(p_changes ->> 'gi_type', s.gi_type),
    level = coalesce(p_changes ->> 'level', s.level),
    audience = coalesce(p_changes ->> 'audience', s.audience),
    capacity = coalesce((p_changes ->> 'capacity')::int, s.capacity),
    is_open_mat = coalesce((p_changes ->> 'is_open_mat')::boolean, s.is_open_mat),
    is_seminar = coalesce((p_changes ->> 'is_seminar')::boolean, s.is_seminar)
  where s.id = c.series_id;
  update public.coach_classes k set
    title = coalesce(nullif(btrim(p_changes ->> 'title'), ''), k.title),
    start_time = coalesce(p_changes ->> 'start_time', k.start_time),
    end_time = coalesce(p_changes ->> 'end_time', k.end_time),
    instructor_name = coalesce(nullif(btrim(p_changes ->> 'instructor_name'), ''), k.instructor_name),
    gi_type = coalesce(p_changes ->> 'gi_type', k.gi_type),
    level = coalesce(p_changes ->> 'level', k.level),
    audience = coalesce(p_changes ->> 'audience', k.audience),
    capacity = coalesce((p_changes ->> 'capacity')::int, k.capacity),
    is_open_mat = coalesce((p_changes ->> 'is_open_mat')::boolean, k.is_open_mat),
    is_seminar = coalesce((p_changes ->> 'is_seminar')::boolean, k.is_seminar),
    updated_at = now()
  where k.series_id = c.series_id and k.date >= c.date and k.status = 'scheduled';
  return query select * from public.coach_classes where series_id = c.series_id and date >= c.date order by date;
end;
$$;

-- Stops a weekly class from this day on. Days somebody booked show as
-- cancelled; empty ones simply go away. Past days and attendance are kept.
create or replace function public.stop_weekly_class(p_class_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  c public.coach_classes%rowtype;
begin
  select * into c from public.coach_classes where id = p_class_id;
  if not found or auth.uid() is null or not public.can_coach_at_academy(c.academy_id) then
    raise exception 'You do not have permission to do that at this academy.' using errcode = '42501';
  end if;
  if c.series_id is null then
    raise exception 'This class does not repeat.' using errcode = '22023';
  end if;
  perform 1 from public.class_series where id = c.series_id for update;
  update public.class_series set ends_on = least(coalesce(ends_on, c.date - 1), c.date - 1) where id = c.series_id;
  update public.coach_classes k set status = 'cancelled', cancelled_at = now(), updated_at = now()
  where k.series_id = c.series_id and k.date >= c.date and k.status = 'scheduled'
    and exists (select 1 from public.attendance a where a.class_id = k.id);
  delete from public.coach_classes k
  where k.series_id = c.series_id and k.date >= c.date
    and not exists (select 1 from public.attendance a where a.class_id = k.id);
end;
$$;

-- Keeps every weekly class of one gym going. The Coach app calls it when it
-- opens, so schedules never run dry even if the daily job doesn't run.
create or replace function public.keep_classes_going(p_academy_id text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or not public.can_coach_at_academy(p_academy_id) then return; end if;
  perform public.extend_class_series(s.id) from public.class_series s
  where s.academy_id = p_academy_id and s.made_through < current_date + 49 and (s.ends_on is null or s.ends_on > s.made_through);
end;
$$;

create or replace function public.keep_all_classes_going()
returns void language sql security definer set search_path = public
as $$
  select public.extend_class_series(s.id)
  from public.class_series s join public.academies a on a.id = s.academy_id
  where a.closed_at is null and s.made_through < current_date + 56 and (s.ends_on is null or s.ends_on > s.made_through);
$$;

revoke all on function public.class_series_former_coach() from public, anon, authenticated;
revoke all on function public.extend_class_series(uuid) from public, anon, authenticated;
revoke all on function public.keep_all_classes_going() from public, anon, authenticated;
revoke all on function public.create_weekly_class(text, int[], date, jsonb) from public, anon;
revoke all on function public.change_weekly_class(uuid, jsonb) from public, anon;
revoke all on function public.stop_weekly_class(uuid) from public, anon;
revoke all on function public.keep_classes_going(text) from public, anon;
grant execute on function public.create_weekly_class(text, int[], date, jsonb) to authenticated;
grant execute on function public.change_weekly_class(uuid, jsonb) to authenticated;
grant execute on function public.stop_weekly_class(uuid) to authenticated;
grant execute on function public.keep_classes_going(text) to authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('keep-classes-going', '7 9 * * *', 'select public.keep_all_classes_going()');
  end if;
exception when others then
  raise notice 'Could not schedule the daily class job: %', sqlerrm;
end $$;
