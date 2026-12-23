-- Coach invites: an owner or manager invites a coach by email; only the person
-- with that email can accept. Student invites keep working as before.

-- ---------------------------------------------------------------------------
-- 1) Close two gaps in the existing invites table
-- ---------------------------------------------------------------------------
-- Coaches could read coach invites, and could turn a student invite into a
-- coach invite. Only managers may see or change coach invites.
drop policy if exists "Coaches read academy invites" on public.academy_invites;
create policy "Coaches read academy invites"
  on public.academy_invites for select to authenticated
  using (
    public.can_coach_at_academy(academy_id)
    and (role = 'member' or public.can_manage_academy(academy_id))
  );

drop policy if exists "Coaches revoke academy invites" on public.academy_invites;
create policy "Coaches revoke academy invites"
  on public.academy_invites for update to authenticated
  using (
    public.can_coach_at_academy(academy_id)
    and (role = 'member' or public.can_manage_academy(academy_id))
  )
  with check (
    public.can_coach_at_academy(academy_id)
    and (role = 'member' or public.can_manage_academy(academy_id))
  );

-- A coach invite link can't be used through the student join, which doesn't
-- check whose email it was sent to.
create or replace function public.join_academy(
  p_academy_id text default null,
  p_join_code text default null,
  p_invite_token text default null
)
returns table (
  academy_id text,
  academy_name text,
  membership_status text,
  role text
)
language plpgsql
volatile
security definer
set search_path = public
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
    -- Never downgrade an existing role. An invite can activate a pending member.
    if v_existing.status = 'pending' and v_status = 'active' then
      update public.academy_memberships m
      set status = 'active', approved_at = timezone('utc', now())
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

-- ---------------------------------------------------------------------------
-- 2) Invite, preview, accept
-- ---------------------------------------------------------------------------
create or replace function public.create_coach_invite(p_academy_id text, p_email text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text;
  v_gym text;
  v_inviter text;
begin
  if auth.uid() is null or not public.can_manage_academy(p_academy_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v_email) > 200 then
    raise exception 'That email doesn''t look right. Check it and try again.' using errcode = 'P0001';
  end if;
  -- One request at a time per gym, so the daily limit holds.
  perform pg_advisory_xact_lock(hashtext('coach_invite:' || p_academy_id));
  if (select count(*) from public.academy_invites i
      where i.academy_id = p_academy_id and i.role = 'coach'
        and i.created_at > timezone('utc', now()) - interval '1 day') >= 20 then
    raise exception 'You''ve sent 20 coach invites today. Please try again tomorrow.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.academy_memberships m
    join auth.users u on u.id = m.user_id
    where m.academy_id = p_academy_id and lower(u.email) = v_email
      and m.status = 'active' and m.role <> 'member'
  ) then
    raise exception 'That person is already on your staff.' using errcode = 'P0001';
  end if;

  -- A new invite replaces the old one, so only the latest link works.
  update public.academy_invites i
  set revoked_at = timezone('utc', now())
  where i.academy_id = p_academy_id and i.role = 'coach' and lower(i.email) = v_email
    and i.used_at is null and i.revoked_at is null;

  insert into public.academy_invites (academy_id, email, role, created_by, expires_at)
  values (p_academy_id, v_email, 'coach', auth.uid(), timezone('utc', now()) + interval '7 days')
  returning token into v_token;

  select a.name into v_gym from public.academies a where a.id = p_academy_id;
  select nullif(btrim(u.raw_user_meta_data ->> 'full_name'), '') into v_inviter
  from auth.users u where u.id = auth.uid();

  return jsonb_build_object('token', v_token, 'email', v_email, 'gym', v_gym, 'inviter', v_inviter);
end;
$$;

-- Shown before signing in. The token is the secret: without it nothing is returned.
create or replace function public.preview_coach_invite(p_token text)
returns table (gym text, inviter text, email text)
language sql
stable
security definer
set search_path = public
as $$
  select a.name, nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), i.email
  from public.academy_invites i
  join public.academies a on a.id = i.academy_id and a.status = 'active'
  left join auth.users u on u.id = i.created_by
  where i.token = btrim(p_token)
    and i.role = 'coach'
    and i.used_at is null
    and i.revoked_at is null
    and i.expires_at > timezone('utc', now());
$$;

create or replace function public.accept_coach_invite(p_token text)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_invite public.academy_invites%rowtype;
begin
  if v_user is null then
    raise exception 'Sign in to accept this invite' using errcode = '28000';
  end if;
  select lower(u.email) into v_email
  from auth.users u where u.id = v_user and u.email_confirmed_at is not null;

  select * into v_invite from public.academy_invites i
  where i.token = btrim(p_token) and i.role = 'coach'
  for update;

  -- Tapping the button twice is fine.
  if found and v_invite.used_by = v_user then
    return v_invite.academy_id;
  end if;
  if not found or v_invite.used_at is not null or v_invite.revoked_at is not null
     or v_invite.expires_at <= timezone('utc', now())
     or not exists (select 1 from public.academies a where a.id = v_invite.academy_id and a.status = 'active') then
    raise exception 'This invite has expired or was already used. Ask your gym for a new one.' using errcode = 'P0001';
  end if;
  if v_email is null or v_email is distinct from lower(v_invite.email) then
    raise exception 'This invite was sent to a different email.' using errcode = 'P0001';
  end if;

  insert into public.academy_memberships as m (academy_id, user_id, role, status, joined_via, approved_at)
  values (v_invite.academy_id, v_user, 'coach', 'active', 'invite', timezone('utc', now()))
  on conflict (academy_id, user_id) do update
    -- A student becomes a coach. Nobody with a higher role is moved down.
    set role = case when m.role = 'member' then 'coach' else m.role end,
        status = 'active',
        approved_at = coalesce(m.approved_at, excluded.approved_at);

  update public.academy_invites i
  set used_at = timezone('utc', now()), used_by = v_user
  where i.id = v_invite.id;
  return v_invite.academy_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3) Staff list, cancel an invite, remove a coach
-- ---------------------------------------------------------------------------
create or replace function public.list_academy_staff(p_academy_id text)
returns table (membership_id uuid, full_name text, email text, role text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.can_manage_academy(p_academy_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select m.id, nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), u.email::text, m.role
    from public.academy_memberships m
    join auth.users u on u.id = m.user_id
    where m.academy_id = p_academy_id and m.status = 'active' and m.role <> 'member'
    order by (m.role = 'owner') desc, (m.role = 'manager') desc, m.created_at;
end;
$$;

-- They keep their account and history, as a student.
create or replace function public.remove_academy_coach(p_membership_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_membership public.academy_memberships%rowtype;
begin
  select * into v_membership from public.academy_memberships m where m.id = p_membership_id for update;
  if not found or not public.can_manage_academy(v_membership.academy_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_membership.role <> 'coach' then
    raise exception 'Only coaches can be removed here.' using errcode = 'P0001';
  end if;
  update public.academy_memberships m set role = 'member' where m.id = p_membership_id;
end;
$$;

revoke all on function public.create_coach_invite(text, text) from public, anon;
revoke all on function public.accept_coach_invite(text) from public, anon;
revoke all on function public.list_academy_staff(text) from public, anon;
revoke all on function public.remove_academy_coach(uuid) from public, anon;
revoke all on function public.preview_coach_invite(text) from public;
revoke all on function public.join_academy(text, text, text) from public, anon;

grant execute on function public.create_coach_invite(text, text) to authenticated;
grant execute on function public.accept_coach_invite(text) to authenticated;
grant execute on function public.list_academy_staff(text) to authenticated;
grant execute on function public.remove_academy_coach(uuid) to authenticated;
grant execute on function public.preview_coach_invite(text) to anon, authenticated;
grant execute on function public.join_academy(text, text, text) to authenticated;
