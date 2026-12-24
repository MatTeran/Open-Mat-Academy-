-- Age question at sign-up. The app asks for a birth month and year and keeps
-- only the answer: "adult" or "teen", saved on the person's own account.
-- Teens (13-17) also need a parent's yes, given from a link in the parent's email.
-- Under 13s never get this far: a parent adds them as family.

create table if not exists public.parent_permissions (
  id uuid primary key default gen_random_uuid(),
  parent_email text not null,
  -- Only fingerprints are kept. secret: the teen's phone. approve: the parent's email link.
  secret_hash text not null unique,
  approve_hash text not null unique,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  used_by uuid references auth.users (id) on delete cascade
);
create index if not exists parent_permissions_email_idx on public.parent_permissions (parent_email, created_at);

-- Only the functions below read or write it.
alter table public.parent_permissions enable row level security;
revoke all on public.parent_permissions from anon, authenticated;

create or replace function public.token_fingerprint(p_token text)
returns text language sql immutable set search_path = public
as $$ select encode(sha256(convert_to(coalesce(p_token, ''), 'utf8')), 'hex') $$;
revoke all on function public.token_fingerprint(text) from public, anon, authenticated;

-- Called by the My Gi website, which then emails the parent.
create or replace function public.request_parent_permission(p_email text, p_secret_hash text, p_approve_hash text)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v_email) > 200 then
    raise exception 'That email doesn''t look right. Check it and try again.' using errcode = 'P0001';
  end if;
  if p_secret_hash !~ '^[0-9a-f]{64}$' or p_approve_hash !~ '^[0-9a-f]{64}$' or p_secret_hash = p_approve_hash then
    raise exception 'Something went wrong. Please try again.' using errcode = 'P0001';
  end if;
  -- One at a time, so the limits hold.
  perform pg_advisory_xact_lock(hashtext('parent_permission'));
  -- Don't keep a parent's email if they never said yes, or the account was never made.
  delete from public.parent_permissions
  where used_by is null and created_at < now() - interval '7 days';
  if (select count(*) from public.parent_permissions
      where parent_email = v_email and created_at > now() - interval '1 day') >= 3 then
    raise exception 'We''ve already emailed them 3 times today. Ask them to check their spam folder.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.parent_permissions where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'We''re a bit busy. Please try again in an hour.' using errcode = 'P0001';
  end if;
  insert into public.parent_permissions (parent_email, secret_hash, approve_hash)
  values (v_email, p_secret_hash, p_approve_hash);
end;
$$;

-- The teen's phone asks: has my parent said yes?
create or replace function public.parent_permission_status(p_secret text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case when p.approved_at is not null then 'approved' else 'waiting' end
    from public.parent_permissions p
    where p.secret_hash = public.token_fingerprint(p_secret)
      and p.used_by is null
      and p.created_at > now() - interval '7 days'
  ), 'expired');
$$;

-- The parent's link. p_approve false only checks that the link works.
create or replace function public.answer_parent_permission(p_token text, p_approve boolean default false)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.parent_permissions
  where approve_hash = public.token_fingerprint(p_token)
    and (approved_at is not null or created_at > now() - interval '7 days');
  if v_id is null then
    return false;
  end if;
  if p_approve then
    update public.parent_permissions set approved_at = coalesce(approved_at, now()) where id = v_id;
  end if;
  return true;
end;
$$;

do $$ declare f text; begin
  foreach f in array array[
    'request_parent_permission(text, text, text)', 'parent_permission_status(text)', 'answer_parent_permission(text, boolean)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

-- Nobody joins a gym as a student without answering. The gym adding its own
-- staff, and coaches accepting an invite, are not affected.
create or replace function public.academy_memberships_check_age()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meta jsonb;
begin
  if auth.uid() is null or new.user_id <> auth.uid() or new.role <> 'member' then
    return new;
  end if;
  select coalesce(u.raw_user_meta_data, '{}'::jsonb) into v_meta from auth.users u where u.id = new.user_id;
  if v_meta ->> 'age_group' = 'adult' then
    return new;
  end if;
  if v_meta ->> 'age_group' = 'teen' then
    update public.parent_permissions
    set used_by = new.user_id
    where secret_hash = public.token_fingerprint(v_meta ->> 'parent_permission')
      and approved_at is not null
      and (used_by is null or used_by = new.user_id);
    if found then
      return new;
    end if;
    raise exception 'We still need a parent''s OK before you can join a gym.' using errcode = 'P0001';
  end if;
  raise exception 'Update the My Gi app, then answer one question about your age to join.' using errcode = 'P0001';
end;
$$;
revoke all on function public.academy_memberships_check_age() from public, anon, authenticated;

drop trigger if exists academy_memberships_check_age on public.academy_memberships;
create trigger academy_memberships_check_age
  before insert on public.academy_memberships
  for each row execute function public.academy_memberships_check_age();
