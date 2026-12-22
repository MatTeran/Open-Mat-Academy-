-- Command Center: people directory, admin management, search, stats, health.
-- Everything here is gated to platform admins. Writes need superadmin/ops
-- (can_write_platform); managing platform admins needs superadmin.
-- Private coach notes are never exposed.

-- Plan prices (editable in Command Center; null = not set yet)
alter table public.platform_plans
  add column if not exists monthly_price_cents int check (monthly_price_cents is null or monthly_price_cents >= 0);

-- Platform admins can read announcements across academies (content moderation)
drop policy if exists "Platform admins can read announcements" on public.announcements;
create policy "Platform admins can read announcements"
  on public.announcements for select to authenticated
  using (public.is_platform_admin());

drop policy if exists "Platform writers can update announcements" on public.announcements;
create policy "Platform writers can update announcements"
  on public.announcements for update to authenticated
  using (public.can_write_platform())
  with check (public.can_write_platform());

-- ---------------------------------------------------------------------------
-- Users directory
-- ---------------------------------------------------------------------------
create or replace function public.platform_list_users()
returns table (
  user_id uuid,
  email text,
  full_name text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  is_sample boolean,
  platform_role text,
  memberships jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select u.id,
         u.email::text,
         coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1))::text,
         u.created_at,
         u.last_sign_in_at,
         coalesce((u.raw_app_meta_data ->> 'sample')::boolean, false),
         pa.role::text,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'academy_id', m.academy_id, 'academy_name', a.name,
                    'role', m.role, 'status', m.status,
                    'belt', md.belt, 'stripes', md.stripes)
                  order by a.name)
           from public.academy_memberships m
           join public.academies a on a.id = m.academy_id
           left join public.member_development md
             on md.member_id = m.user_id and md.academy_id = m.academy_id
           where m.user_id = u.id
         ), '[]'::jsonb)
  from auth.users u
  left join public.platform_admins pa on pa.user_id = u.id
  order by u.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Coaches directory
-- ---------------------------------------------------------------------------
create or replace function public.platform_list_coaches()
returns table (
  membership_id uuid,
  user_id uuid,
  email text,
  full_name text,
  academy_id text,
  academy_name text,
  role text,
  status text,
  belt text,
  stripes smallint,
  classes_next_30 bigint,
  classes_last_30 bigint,
  is_sample boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select m.id,
         m.user_id,
         u.email::text,
         coalesce(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1))::text,
         m.academy_id,
         a.name,
         m.role,
         m.status,
         md.belt,
         md.stripes,
         (select count(*) from public.coach_classes c
            where c.instructor_id = m.user_id and c.academy_id = m.academy_id
              and c.date between current_date and current_date + 30 and c.status <> 'cancelled'),
         (select count(*) from public.coach_classes c
            where c.instructor_id = m.user_id and c.academy_id = m.academy_id
              and c.date between current_date - 30 and current_date - 1 and c.status <> 'cancelled'),
         coalesce((u.raw_app_meta_data ->> 'sample')::boolean, false)
  from public.academy_memberships m
  join public.academies a on a.id = m.academy_id
  join auth.users u on u.id = m.user_id
  left join public.member_development md on md.member_id = m.user_id and md.academy_id = m.academy_id
  where m.role in ('coach', 'manager', 'owner', 'admin', 'staff')
  order by a.name, m.role, 2;
end;
$$;

-- ---------------------------------------------------------------------------
-- Platform admins
-- ---------------------------------------------------------------------------
create or replace function public.platform_list_admins()
returns table (user_id uuid, email text, full_name text, role text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select p.user_id, u.email::text,
         coalesce(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1))::text,
         p.role, p.created_at, u.last_sign_in_at
  from public.platform_admins p
  join auth.users u on u.id = p.user_id
  order by p.created_at;
end;
$$;

create or replace function public.platform_set_admin(p_email text, p_role text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  if public.platform_admin_role() is distinct from 'superadmin' then
    raise exception 'Only a superadmin can change platform admins' using errcode = '42501';
  end if;
  if p_role not in ('superadmin', 'ops', 'support') then
    raise exception 'Unknown role %', p_role;
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    return 'no_account';
  end if;
  if v_user = auth.uid() and p_role <> 'superadmin' then
    raise exception 'You cannot lower your own role' using errcode = '42501';
  end if;
  insert into public.platform_admins (user_id, role) values (v_user, p_role)
  on conflict (user_id) do update set role = excluded.role, updated_at = timezone('utc', now());
  insert into public.platform_audit_logs (actor_user_id, actor_platform_role, action, target_type, target_id, metadata)
  values (auth.uid(), 'superadmin', 'platform_admin.set', 'user', v_user::text, jsonb_build_object('role', p_role));
  return 'ok';
end;
$$;

create or replace function public.platform_remove_admin(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.platform_admin_role() is distinct from 'superadmin' then
    raise exception 'Only a superadmin can change platform admins' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot remove yourself' using errcode = '42501';
  end if;
  delete from public.platform_admins where user_id = p_user_id;
  insert into public.platform_audit_logs (actor_user_id, actor_platform_role, action, target_type, target_id)
  values (auth.uid(), 'superadmin', 'platform_admin.remove', 'user', p_user_id::text);
end;
$$;

-- ---------------------------------------------------------------------------
-- Search across academies, organizations and people
-- ---------------------------------------------------------------------------
create or replace function public.platform_search(p_query text)
returns table (kind text, id text, title text, subtitle text, href text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q text := '%' || lower(trim(coalesce(p_query, ''))) || '%';
begin
  if not public.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_query, ''))) < 2 then
    return;
  end if;
  return query
  (select 'academy'::text, a.id, a.name, coalesce(l.city || ', ' || l.state, a.slug, ''), '/academies/' || a.id
     from public.academies a left join public.locations l on l.id = a.primary_location_id
     where lower(a.name) like q or lower(a.id) like q or upper(coalesce(a.join_code, '')) = upper(trim(p_query))
     limit 20)
  union all
  (select 'organization', o.id, o.name, o.slug, '/orgs/' || o.id
     from public.organizations o where lower(o.name) like q or lower(o.slug) like q limit 20)
  union all
  (select 'person', u.id::text,
          coalesce(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1)),
          u.email::text, '/users?q=' || u.email
     from auth.users u
     where lower(u.email) like q or lower(coalesce(u.raw_user_meta_data ->> 'full_name', '')) like q
     limit 30);
end;
$$;

-- ---------------------------------------------------------------------------
-- Per-academy activity stats (powers Data pages and health)
-- ---------------------------------------------------------------------------
create or replace function public.platform_academy_stats()
returns table (
  academy_id text,
  academy_name text,
  status text,
  created_at timestamptz,
  plan_id text,
  subscription_status text,
  onboarding_status text,
  onboarding_percent int,
  members bigint,
  coaches bigint,
  pending bigint,
  classes_last_30 bigint,
  classes_next_30 bigint,
  checkins_last_30 bigint,
  checkins_prev_30 bigint,
  active_members_30 bigint,
  last_checkin_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select a.id, a.name, a.status, a.created_at,
         s.plan_id, s.status, o.status, o.percent_complete,
         (select count(*) from public.academy_memberships m where m.academy_id = a.id and m.status = 'active' and m.role = 'member'),
         (select count(*) from public.academy_memberships m where m.academy_id = a.id and m.status = 'active' and m.role <> 'member'),
         (select count(*) from public.academy_memberships m where m.academy_id = a.id and m.status = 'pending'),
         (select count(*) from public.coach_classes c where c.academy_id = a.id and c.date between current_date - 30 and current_date - 1 and c.status <> 'cancelled'),
         (select count(*) from public.coach_classes c where c.academy_id = a.id and c.date between current_date and current_date + 30 and c.status <> 'cancelled'),
         (select count(*) from public.attendance t join public.coach_classes c on c.id = t.class_id
            where c.academy_id = a.id and t.status in ('present', 'late', 'visitor', 'walk_in') and c.date between current_date - 30 and current_date - 1),
         (select count(*) from public.attendance t join public.coach_classes c on c.id = t.class_id
            where c.academy_id = a.id and t.status in ('present', 'late', 'visitor', 'walk_in') and c.date between current_date - 60 and current_date - 31),
         (select count(distinct t.member_id) from public.attendance t join public.coach_classes c on c.id = t.class_id
            where c.academy_id = a.id and t.member_id is not null and t.status in ('present', 'late') and c.date between current_date - 30 and current_date - 1),
         (select max(t.checked_in_at) from public.attendance t join public.coach_classes c on c.id = t.class_id where c.academy_id = a.id)
  from public.academies a
  left join public.academy_subscriptions s on s.academy_id = a.id
  left join public.academy_onboarding o on o.academy_id = a.id
  order by a.name;
end;
$$;

-- Daily check-ins across the platform for the last N days (engagement chart)
create or replace function public.platform_daily_checkins(p_days int default 30)
returns table (day date, checkins bigint, active_members bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select d::date,
         (select count(*) from public.attendance t join public.coach_classes c on c.id = t.class_id
            where c.date = d::date and t.status in ('present', 'late', 'visitor', 'walk_in')),
         (select count(distinct t.member_id) from public.attendance t join public.coach_classes c on c.id = t.class_id
            where c.date = d::date and t.status in ('present', 'late'))
  from generate_series(current_date - greatest(1, least(p_days, 180)), current_date - 1, interval '1 day') d
  order by 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- System health snapshot
-- ---------------------------------------------------------------------------
create or replace function public.platform_system_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'db_time', timezone('utc', now()),
    'latest_migration', (select max(version) from supabase_migrations.schema_migrations),
    'migrations_applied', (select count(*) from supabase_migrations.schema_migrations),
    'auth_users', (select count(*) from auth.users),
    'signed_in_last_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'academies', (select count(*) from public.academies),
    'pending_members', (select count(*) from public.academy_memberships where status = 'pending'),
    'classes_today', (select count(*) from public.coach_classes where date = current_date and status <> 'cancelled'),
    'checkins_today', (select count(*) from public.attendance t join public.coach_classes c on c.id = t.class_id
                         where c.date = current_date and t.status in ('present', 'late', 'visitor', 'walk_in')),
    'open_support_cases', (select count(*) from public.academy_support_cases where status in ('open', 'pending')),
    'unread_notifications', (select count(*) from public.platform_notifications where not is_read),
    'academies_without_owner', (select count(*) from public.academies a where not exists (
        select 1 from public.academy_memberships m where m.academy_id = a.id and m.role = 'owner' and m.status = 'active')),
    'trials_ending_7d', (select count(*) from public.academy_subscriptions where status = 'trial'
                           and trial_ends_at between now() and now() + interval '7 days'),
    'past_due', (select count(*) from public.academy_subscriptions where status = 'past_due')
  ) into v;
  return v;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'platform_list_users()', 'platform_list_coaches()', 'platform_list_admins()',
    'platform_set_admin(text, text)', 'platform_remove_admin(uuid)', 'platform_search(text)',
    'platform_academy_stats()', 'platform_daily_checkins(int)', 'platform_system_health()'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
