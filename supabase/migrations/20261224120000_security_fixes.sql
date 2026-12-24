-- Security fixes before the first testers. Each one has an attack test in
-- supabase/tests/security_checks.sql.

-- 1) Leftovers made by hand on the live database, before this repo tracked it.
--    New accounts were put straight into the first gym as active members, and
--    one function trusted a role that people can set on their own account.
--    "cascade" also removes the trigger on auth.users.
drop function if exists public.handle_new_auth_user() cascade;
drop function if exists public.ensure_member_roster_profile(uuid, text, text, text);

do $$ begin
  if to_regclass('public.profiles') is not null then
    -- Old copy of names and emails. No app reads it.
    drop policy if exists "Users can read own profile" on public.profiles;
    drop policy if exists "Coaches can update academy profiles" on public.profiles;
    alter table public.profiles enable row level security;
    revoke all on public.profiles from anon, authenticated;
  end if;
end $$;

drop function if exists public.is_academy_staff(text);
drop function if exists public.is_manager_role();
drop function if exists public.is_coach_role();
drop function if exists public.current_user_role();

-- 2) A gym can't add someone who never asked to join. People join by asking,
--    with a code, or by accepting an invite. Adding them directly showed the
--    gym's owner their name and email.
drop policy if exists "Managers can insert academy memberships" on public.academy_memberships;

-- Being a gym's coach only counts for people who are active there.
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
    join public.academy_memberships theirs on theirs.academy_id = mine.academy_id
    where mine.user_id = auth.uid()
      and mine.status = 'active'
      and mine.role in ('owner', 'manager', 'coach', 'staff', 'admin')
      and theirs.user_id = p_other_user_id
      and theirs.status = 'active'
  );
$$;

drop policy if exists "Managers sharing academy can delete competition profiles" on public.competition_profiles;
create policy "Managers sharing academy can delete competition profiles"
  on public.competition_profiles for delete to authenticated
  using (
    exists (
      select 1
      from public.academy_memberships theirs
      where theirs.user_id = competition_profiles.member_id
        and theirs.status = 'active'
        and public.can_manage_academy(theirs.academy_id)
    )
  );

-- 3) New members wait for a coach's OK, at every gym. A gym can still turn
--    this off for itself.
alter table public.academies alter column requires_member_approval set default true;
update public.academies set requires_member_approval = true
where not requires_member_approval and signup_source is distinct from 'self_signup';

-- The old test gyms don't belong in search.
update public.academies set is_listed = false
where name in ('Tenant Test Academy A', 'Tenant Test Academy B');
