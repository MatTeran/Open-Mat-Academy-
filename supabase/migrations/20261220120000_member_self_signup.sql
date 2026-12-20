-- Member self-signup: members join an academy from the My Gi app by
-- searching for it, entering its join code, or opening an invite link.
-- Each academy chooses whether new members need approval (default: no).
--
-- Additive. Existing memberships become status = 'active'.

-- ---------------------------------------------------------------------------
-- 1) Membership status (pending members get no academy access)
-- ---------------------------------------------------------------------------
alter table public.academy_memberships
  add column if not exists status text not null default 'active',
  add column if not exists joined_via text,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users (id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'academy_memberships_status_check'
  ) then
    alter table public.academy_memberships
      add constraint academy_memberships_status_check
      check (status in ('active', 'pending'));
  end if;
end $$;

create index if not exists academy_memberships_academy_status_idx
  on public.academy_memberships (academy_id, status);

-- ---------------------------------------------------------------------------
-- 2) Academy join settings
-- ---------------------------------------------------------------------------
alter table public.academies
  add column if not exists join_code text,
  add column if not exists requires_member_approval boolean not null default false,
  add column if not exists is_listed boolean not null default true;

create unique index if not exists academies_join_code_uidx
  on public.academies (upper(join_code))
  where join_code is not null;

-- Unambiguous 6-character codes (no 0/O, 1/I/L).
create or replace function public.generate_join_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  candidate text;
  i int;
begin
  loop
    candidate := '';
    for i in 1..6 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (
      select 1 from public.academies a where upper(a.join_code) = candidate
    );
  end loop;
  return candidate;
end;
$$;

update public.academies
set join_code = public.generate_join_code()
where join_code is null;

-- New academies get a code automatically.
create or replace function public.academies_set_join_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.join_code is null or btrim(new.join_code) = '' then
    new.join_code := public.generate_join_code();
  else
    new.join_code := upper(btrim(new.join_code));
  end if;
  return new;
end;
$$;

drop trigger if exists academies_set_join_code on public.academies;
create trigger academies_set_join_code
  before insert on public.academies
  for each row execute function public.academies_set_join_code();

-- ---------------------------------------------------------------------------
-- 3) Access helpers: only ACTIVE memberships grant academy access
-- ---------------------------------------------------------------------------
create or replace function public.is_academy_member(p_academy_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.academy_memberships m
    where m.academy_id = p_academy_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.academy_membership_role(p_academy_id text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select m.role
  from public.academy_memberships m
  where m.academy_id = p_academy_id
    and m.user_id = auth.uid()
    and m.status = 'active'
  limit 1;
$$;

create or replace function public.has_academy_role(p_academy_id text, variadic p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.academy_memberships m
    where m.academy_id = p_academy_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$$;

-- Coaches (active) can see profiles of anyone at their academy, including
-- pending members they need to review.
create or replace function public.shares_academy_with(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.academy_memberships mine
    join public.academy_memberships theirs
      on theirs.academy_id = mine.academy_id
    where mine.user_id = auth.uid()
      and mine.status = 'active'
      and theirs.user_id = p_other_user_id
      and mine.role in ('owner', 'manager', 'coach', 'staff', 'admin')
  );
$$;

-- ---------------------------------------------------------------------------
-- 4) Invites (link a coach sends by email or text)
-- ---------------------------------------------------------------------------
create table if not exists public.academy_invites (
  id uuid primary key default gen_random_uuid(),
  academy_id text not null references public.academies (id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  email text,
  role text not null default 'member' check (role in ('member', 'coach')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz not null default timezone('utc', now()) + interval '30 days',
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz
);

create index if not exists academy_invites_academy_idx
  on public.academy_invites (academy_id, created_at desc);

alter table public.academy_invites enable row level security;

drop policy if exists "Coaches read academy invites" on public.academy_invites;
create policy "Coaches read academy invites"
  on public.academy_invites for select to authenticated
  using (public.can_coach_at_academy(academy_id));

drop policy if exists "Coaches create academy invites" on public.academy_invites;
create policy "Coaches create academy invites"
  on public.academy_invites for insert to authenticated
  with check (
    public.can_coach_at_academy(academy_id)
    and created_by = auth.uid()
    -- Only managers may invite coaches.
    and (role = 'member' or public.can_manage_academy(academy_id))
  );

drop policy if exists "Coaches revoke academy invites" on public.academy_invites;
create policy "Coaches revoke academy invites"
  on public.academy_invites for update to authenticated
  using (public.can_coach_at_academy(academy_id))
  with check (public.can_coach_at_academy(academy_id));

grant select, insert, update on public.academy_invites to authenticated;

-- ---------------------------------------------------------------------------
-- 5) RPCs for the member app
-- ---------------------------------------------------------------------------

-- Public academy directory for the "find your gym" search.
create or replace function public.search_academies(p_query text default '')
returns table (
  academy_id text,
  academy_name text,
  city text,
  state text,
  requires_approval boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.id,
    a.name,
    l.city,
    l.state,
    a.requires_member_approval
  from public.academies a
  left join public.locations l on l.id = a.primary_location_id
  where a.is_listed
    and a.status = 'active'
    and (
      coalesce(btrim(p_query), '') = ''
      or a.name ilike '%' || btrim(p_query) || '%'
      or l.city ilike '%' || btrim(p_query) || '%'
    )
  order by a.name
  limit 50;
$$;

-- What the app shows before joining via a code or invite link.
create or replace function public.preview_academy_join(
  p_join_code text default null,
  p_invite_token text default null
)
returns table (
  academy_id text,
  academy_name text,
  city text,
  state text,
  requires_approval boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.name, l.city, l.state,
    case when p_invite_token is not null then false else a.requires_member_approval end
  from public.academies a
  left join public.locations l on l.id = a.primary_location_id
  where a.status = 'active'
    and (
      (p_invite_token is not null and exists (
        select 1 from public.academy_invites i
        where i.academy_id = a.id
          and i.token = p_invite_token
          and i.used_at is null
          and i.revoked_at is null
          and i.expires_at > timezone('utc', now())
      ))
      or (p_invite_token is null and p_join_code is not null
          and upper(a.join_code) = upper(btrim(p_join_code)))
    )
  limit 1;
$$;

-- Join an academy as the signed-in user. Exactly one of the arguments is used,
-- in priority order: invite token, join code, listed academy id.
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

-- The signed-in user's academies (any status), for the app's gate.
create or replace function public.my_academy_memberships()
returns table (
  academy_id text,
  academy_name text,
  role text,
  membership_status text
)
language sql
stable
security definer
set search_path = public
as $$
  select m.academy_id, a.name, m.role, m.status
  from public.academy_memberships m
  join public.academies a on a.id = m.academy_id
  where m.user_id = auth.uid()
  order by (m.status = 'active') desc, m.created_at;
$$;

-- Coaches approve or decline pending members.
create or replace function public.review_academy_member(
  p_membership_id uuid,
  p_approve boolean
)
returns void
language plpgsql
volatile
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
    delete from public.academy_memberships m where m.id = p_membership_id;
  end if;
end;
$$;

-- Managers rotate the join code (e.g. after it was shared too widely).
create or replace function public.regenerate_academy_join_code(p_academy_id text)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if not public.can_manage_academy(p_academy_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  v_code := public.generate_join_code();
  update public.academies set join_code = v_code where id = p_academy_id;
  return v_code;
end;
$$;

revoke all on function public.generate_join_code() from public, anon, authenticated;
revoke all on function public.search_academies(text) from public;
revoke all on function public.preview_academy_join(text, text) from public;
revoke all on function public.join_academy(text, text, text) from public;
revoke all on function public.my_academy_memberships() from public;
revoke all on function public.review_academy_member(uuid, boolean) from public;
revoke all on function public.regenerate_academy_join_code(text) from public;

grant execute on function public.search_academies(text) to authenticated;
grant execute on function public.preview_academy_join(text, text) to authenticated;
grant execute on function public.join_academy(text, text, text) to authenticated;
grant execute on function public.my_academy_memberships() to authenticated;
grant execute on function public.review_academy_member(uuid, boolean) to authenticated;
grant execute on function public.regenerate_academy_join_code(text) to authenticated;
