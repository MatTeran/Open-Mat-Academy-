-- Early access list from the My Gi website. One row per email address.

create table if not exists public.website_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  gym text not null,
  role text not null check (role in ('student', 'parent')),
  gym_on_my_gi text not null default 'unsure' check (gym_on_my_gi in ('yes', 'no', 'unsure')),
  has_iphone boolean not null default false,
  times integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists website_signups_updated_idx on public.website_signups (updated_at desc);

-- Only the function below writes it, and nobody can read it from the apps.
alter table public.website_signups enable row level security;
revoke all on public.website_signups from anon, authenticated;

-- Called by the My Gi website. Never says whether an address was already on the list.
create or replace function public.join_early_access(
  p_name text, p_email text, p_gym text, p_role text, p_gym_on_my_gi text, p_has_iphone boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
  v_gym text := btrim(regexp_replace(coalesce(p_gym, ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v_email) > 200 then
    raise exception 'That email doesn''t look right. Check it and try again.' using errcode = 'P0001';
  end if;
  if v_name = '' or length(v_name) > 100 or v_gym = '' or length(v_gym) > 160 then
    raise exception 'Please fill in your name and your gym.' using errcode = 'P0001';
  end if;
  if coalesce(p_role, '') not in ('student', 'parent') then
    raise exception 'Pick Student or Parent, then try again.' using errcode = 'P0001';
  end if;
  -- One at a time, so the limit holds.
  perform pg_advisory_xact_lock(hashtext('website_signups'));
  if (select count(*) from public.website_signups where updated_at > now() - interval '1 hour') >= 100
     or (select times from public.website_signups
         where email = v_email and updated_at > now() - interval '1 day') >= 10 then
    raise exception 'We''re a bit busy. Please try again in an hour.' using errcode = 'P0001';
  end if;
  insert into public.website_signups as s (email, name, gym, role, gym_on_my_gi, has_iphone)
  values (
    v_email, v_name, v_gym, p_role,
    case when p_gym_on_my_gi in ('yes', 'no') then p_gym_on_my_gi else 'unsure' end,
    coalesce(p_has_iphone, false)
  )
  on conflict (email) do update set
    name = excluded.name, gym = excluded.gym, role = excluded.role,
    gym_on_my_gi = excluded.gym_on_my_gi, has_iphone = excluded.has_iphone,
    times = s.times + 1, updated_at = now();
end;
$$;
revoke all on function public.join_early_access(text, text, text, text, text, boolean) from public;
grant execute on function public.join_early_access(text, text, text, text, text, boolean) to anon, authenticated;
