-- 1) The gym's own code or link lets an adult straight in. People who found the
--    gym by searching, and teens who sign up by themselves, wait for a coach.
-- 2) Every gym has its own logo, banner and welcome message.
-- 3) Coaches see who joined this week and can take someone off the list.

-- ---------------------------------------------------------------------------
-- 1) Joining
-- ---------------------------------------------------------------------------
create or replace function public.signed_up_as_teen(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select u.raw_user_meta_data ->> 'age_group' from auth.users u where u.id = p_user_id), '') <> 'adult';
$$;
revoke all on function public.signed_up_as_teen(uuid) from public, anon, authenticated;

create or replace function public.join_academy(
  p_academy_id text default null,
  p_join_code text default null,
  p_invite_token text default null
)
returns table (academy_id text, academy_name text, membership_status text, role text)
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_academy public.academies%rowtype;
  v_invite public.academy_invites%rowtype;
  v_status text;
  v_role text := 'member';
  v_via text;
  v_existing public.academy_memberships%rowtype;
begin
  if v_user is null then
    raise exception 'Sign in to join an academy' using errcode = '28000';
  end if;

  if p_invite_token is not null and btrim(p_invite_token) <> '' then
    select * into v_invite
    from public.academy_invites i
    where i.token = btrim(p_invite_token)
      and i.role = 'member' -- coach invites go through accept_coach_invite
      and i.used_at is null
      and i.revoked_at is null
      and i.expires_at > timezone('utc', now())
    for update;
    if not found then
      raise exception 'This invite link has expired or was already used' using errcode = 'P0002';
    end if;
    select * into v_academy from public.academies a where a.id = v_invite.academy_id and a.status = 'active';
    v_role := v_invite.role;
    v_via := 'invite';
    v_status := 'active';
  elsif p_join_code is not null and btrim(p_join_code) <> '' then
    select * into v_academy
    from public.academies a
    where upper(a.join_code) = upper(btrim(p_join_code)) and a.status = 'active';
    v_via := 'code';
    -- The code hangs on a wall, so a coach still meets teens who join alone.
    v_status := case when public.signed_up_as_teen(v_user) and v_academy.requires_member_approval then 'pending' else 'active' end;
  elsif p_academy_id is not null then
    select * into v_academy
    from public.academies a
    where a.id = p_academy_id and a.status = 'active' and a.is_listed;
    v_via := 'search';
  else
    raise exception 'Choose an academy to join' using errcode = '22023';
  end if;

  if v_academy.id is null then
    raise exception 'We could not find that academy' using errcode = 'P0002';
  end if;

  if v_status is null then
    v_status := case when v_academy.requires_member_approval then 'pending' else 'active' end;
  end if;

  select * into v_existing
  from public.academy_memberships m
  where m.academy_id = v_academy.id and m.user_id = v_user;

  if found then
    -- Never downgrade an existing role. A code or invite can end the wait.
    if v_existing.status = 'pending' and v_status = 'active' then
      update public.academy_memberships m
      set status = 'active', approved_at = timezone('utc', now()), joined_via = v_via
      where m.id = v_existing.id;
      v_existing.status := 'active';
    end if;
    v_status := v_existing.status;
    v_role := v_existing.role;
  else
    insert into public.academy_memberships (academy_id, user_id, role, status, joined_via, approved_at)
    values (
      v_academy.id, v_user, v_role, v_status, v_via,
      case when v_status = 'active' then timezone('utc', now()) end
    );
  end if;

  if v_invite.id is not null then
    update public.academy_invites i
    set used_at = timezone('utc', now()), used_by = v_user
    where i.id = v_invite.id;
  end if;

  return query select v_academy.id, v_academy.name, v_status, v_role;
end;
$$;

-- Older versions of the app ask this before joining: same rule as above.
create or replace function public.preview_academy_join(p_join_code text default null, p_invite_token text default null)
returns table (academy_id text, academy_name text, city text, state text, requires_approval boolean)
language sql stable security definer set search_path = public
as $$
  select a.id, a.name, l.city, l.state,
    p_invite_token is null and a.requires_member_approval and public.signed_up_as_teen(auth.uid())
  from public.academies a
  left join public.locations l on l.id = a.primary_location_id
  where a.status = 'active'
    and (
      (p_invite_token is not null and exists (
        select 1 from public.academy_invites i
        where i.academy_id = a.id and i.token = p_invite_token and i.role = 'member'
          and i.used_at is null and i.revoked_at is null and i.expires_at > timezone('utc', now())
      ))
      or (p_invite_token is null and p_join_code is not null and upper(a.join_code) = upper(btrim(p_join_code)))
    )
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- 2) The gym's look
-- ---------------------------------------------------------------------------
alter table public.academy_branding
  add column if not exists logo_path text,
  add column if not exists banner_path text,
  add column if not exists welcome_message text;

alter table public.academy_branding drop constraint if exists academy_branding_look_check;
alter table public.academy_branding add constraint academy_branding_look_check check (
  (logo_path is null or (starts_with(logo_path, academy_id || '/') and length(logo_path) <= 200))
  and (banner_path is null or (starts_with(banner_path, academy_id || '/') and length(banner_path) <= 200))
  and (welcome_message is null or length(welcome_message) <= 140)
);

-- Logos and banners are public, like a sign outside the gym. Pictures only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gym-look', 'gym-look', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Managers see their gym look files" on storage.objects;
create policy "Managers see their gym look files"
  on storage.objects for select to authenticated
  using (bucket_id = 'gym-look' and (public.is_platform_admin() or public.can_manage_academy((storage.foldername(name))[1])));
drop policy if exists "Managers add their gym look files" on storage.objects;
create policy "Managers add their gym look files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'gym-look' and public.can_manage_academy((storage.foldername(name))[1]));
drop policy if exists "Managers remove their gym look files" on storage.objects;
create policy "Managers remove their gym look files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'gym-look' and (public.is_platform_admin() or public.can_manage_academy((storage.foldername(name))[1])));

-- Leave something out (null) to keep it. Send '' to take it away.
create or replace function public.set_gym_look(
  p_academy_id text,
  p_logo_path text default null,
  p_banner_path text default null,
  p_welcome text default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_path text;
begin
  if auth.uid() is null or not (public.can_manage_academy(p_academy_id) or public.is_platform_admin()) then
    raise exception 'Only an owner or manager can change how the gym looks.' using errcode = '42501';
  end if;
  foreach v_path in array array[p_logo_path, p_banner_path] loop
    if v_path <> '' and (not starts_with(v_path, p_academy_id || '/') or v_path !~ '^[A-Za-z0-9_./-]+$' or v_path ~ '\.\.') then
      raise exception 'That picture didn''t work. Please try another one.' using errcode = 'P0001';
    end if;
  end loop;
  if length(btrim(p_welcome)) > 140 then
    raise exception 'Keep the welcome message under 140 letters.' using errcode = 'P0001';
  end if;
  insert into public.academy_branding (academy_id) values (p_academy_id) on conflict (academy_id) do nothing;
  update public.academy_branding b set
    logo_path = case when p_logo_path is null then b.logo_path else nullif(p_logo_path, '') end,
    banner_path = case when p_banner_path is null then b.banner_path else nullif(p_banner_path, '') end,
    welcome_message = case when p_welcome is null then b.welcome_message else nullif(btrim(p_welcome), '') end,
    updated_at = timezone('utc', now())
  where b.academy_id = p_academy_id;
end;
$$;

-- What a gym shows people: no student names. For anyone who joined, is waiting,
-- or holds its code or invite.
create or replace function public.gym_look(
  p_academy_id text default null,
  p_join_code text default null,
  p_invite_token text default null
)
returns json
language plpgsql stable security definer set search_path = public
as $$
declare
  v_id text;
begin
  if auth.uid() is null then
    return null;
  end if;
  if nullif(btrim(p_invite_token), '') is not null then
    select i.academy_id into v_id from public.academy_invites i
    where i.token = btrim(p_invite_token) and i.role = 'member' and i.used_at is null
      and i.revoked_at is null and i.expires_at > timezone('utc', now());
  elsif nullif(btrim(p_join_code), '') is not null then
    select a.id into v_id from public.academies a where upper(a.join_code) = upper(btrim(p_join_code));
  elsif public.is_platform_admin() or exists (
    select 1 from public.academy_memberships m
    where m.academy_id = p_academy_id and m.user_id = auth.uid() and m.status in ('active', 'pending')
  ) then
    v_id := p_academy_id;
  end if;

  return (
    select json_build_object(
      'academy_id', a.id, 'name', a.name,
      'address', nullif(btrim(l.address_line_1), ''), 'city', l.city, 'state', l.state,
      'logo_path', b.logo_path, 'banner_path', b.banner_path, 'welcome_message', b.welcome_message,
      'waits', a.requires_member_approval and public.signed_up_as_teen(auth.uid()) and nullif(btrim(p_invite_token), '') is null,
      'coaches', coalesce((
        select json_agg(x.name order by x.created_at) from (
          select nullif(btrim(u.raw_user_meta_data ->> 'full_name'), '') as name, m.created_at
          from public.academy_memberships m join auth.users u on u.id = m.user_id
          where m.academy_id = a.id and m.status = 'active' and m.role in ('owner', 'manager', 'admin', 'coach')
          order by m.created_at limit 12
        ) x where x.name is not null), '[]'::json)
    )
    from public.academies a
    left join public.locations l on l.id = a.primary_location_id
    left join public.academy_branding b on b.academy_id = a.id
    where a.id = v_id and a.status = 'active'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3) Who joined lately
-- ---------------------------------------------------------------------------
create or replace function public.list_recent_students(p_academy_id text)
returns json
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.can_coach_at_academy(p_academy_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  return coalesce((
    select json_agg(json_build_object(
      'membership_id', m.id,
      'name', coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email::text, '@', 1)),
      'joined_via', m.joined_via,
      'joined_at', m.approved_at,
      'kids', coalesce((select json_agg(split_part(f.full_name, ' ', 1) order by f.created_at) from public.family_members f
                        where f.parent_user_id = m.user_id and f.academy_id = m.academy_id), '[]'::json)
    ) order by m.approved_at desc)
    from public.academy_memberships m join auth.users u on u.id = m.user_id
    where m.academy_id = p_academy_id and m.status = 'active' and m.role = 'member'
      and m.approved_at > timezone('utc', now()) - interval '7 days'
  ), '[]'::json);
end;
$$;

-- Someone got in who shouldn't have. Past visits stay in the gym's records.
create or replace function public.remove_recent_student(p_membership_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v public.academy_memberships%rowtype;
begin
  select * into v from public.academy_memberships m where m.id = p_membership_id for update;
  if not found or not public.can_coach_at_academy(v.academy_id) or v.role <> 'member' or v.status <> 'active' then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if not public.can_manage_academy(v.academy_id)
     and coalesce(v.approved_at, v.created_at) < timezone('utc', now()) - interval '7 days' then
    raise exception 'Ask the owner or a manager to remove this student.' using errcode = 'P0001';
  end if;
  delete from public.attendance t using public.coach_classes c
  where c.id = t.class_id and c.academy_id = v.academy_id and t.member_id = v.user_id
    and t.status in ('reserved', 'waitlist') and c.date >= current_date;
  delete from public.family_members f where f.parent_user_id = v.user_id and f.academy_id = v.academy_id;
  delete from public.academy_memberships m where m.id = v.id;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'join_academy(text, text, text)', 'set_gym_look(text, text, text, text)', 'gym_look(text, text, text)',
    'list_recent_students(text)', 'remove_recent_student(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
