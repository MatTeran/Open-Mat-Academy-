-- Security hardening from the Dec 20, 2026 review.
--
-- 1) Only an owner can grant, change or remove the owner role.
-- 2) Platform "support" staff are read-only in the database (except support
--    cases and notes). Before, RLS let every platform admin write everything.
-- 3) The platform audit log is append-only: nobody can edit or delete entries.
-- 4) recalculate_onboarding_percent requires a platform admin.
-- 5) Coaches can only record attendance / development / promotions for people
--    who actually belong to their academy.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.can_write_platform()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.platform_admins p
    where p.user_id = auth.uid()
      and p.role in ('superadmin', 'ops')
  );
$$;

revoke all on function public.can_write_platform() from public;
grant execute on function public.can_write_platform() to authenticated;

-- True when p_user_id has any membership (active or pending) at the academy.
create or replace function public.user_in_academy(p_user_id uuid, p_academy_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.academy_memberships m
    where m.user_id = p_user_id
      and m.academy_id = p_academy_id
  );
$$;

revoke all on function public.user_in_academy(uuid, text) from public;
grant execute on function public.user_in_academy(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 1) Owner role protection on academy_memberships
-- ---------------------------------------------------------------------------
create or replace function public.academy_memberships_guard_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_academy text := coalesce(new.academy_id, old.academy_id);
  v_touches_owner boolean;
begin
  -- Server-side code (service role, security definer functions run by the
  -- platform) has no auth.uid(); platform admins may manage owners.
  if auth.uid() is null or public.can_write_platform() then
    return coalesce(new, old);
  end if;

  v_touches_owner :=
    (tg_op in ('UPDATE', 'DELETE') and old.role = 'owner')
    or (tg_op in ('INSERT', 'UPDATE') and new.role = 'owner');

  if v_touches_owner and not public.has_academy_role(v_academy, 'owner') then
    raise exception 'Only an academy owner can grant, change or remove the owner role'
      using errcode = '42501';
  end if;

  -- Nobody may move a membership to another academy or user.
  if tg_op = 'UPDATE' and (new.academy_id <> old.academy_id or new.user_id <> old.user_id) then
    raise exception 'Memberships cannot be moved' using errcode = '42501';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists academy_memberships_guard_owner on public.academy_memberships;
create trigger academy_memberships_guard_owner
  before insert or update or delete on public.academy_memberships
  for each row execute function public.academy_memberships_guard_owner();

-- join_academy / provision_academy run as security definer with the caller's
-- auth.uid(): joining as 'member'/'coach' never touches owner, and provisioning
-- is done by a platform admin, so both still pass the guard.

-- ---------------------------------------------------------------------------
-- 2) Platform write policies: superadmin/ops only (support is read-only)
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
  v_using text;
  v_check text;
  v_roles text;
begin
  for r in
    select schemaname, tablename, policyname, cmd, permissive, roles, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
      and tablename not in ('academy_support_cases', 'academy_support_notes', 'platform_audit_logs')
      and (
        coalesce(qual, '') like '%is_platform_admin()%'
        or coalesce(with_check, '') like '%is_platform_admin()%'
      )
  loop
    v_using := replace(r.qual, 'is_platform_admin()', 'can_write_platform()');
    v_check := replace(r.with_check, 'is_platform_admin()', 'can_write_platform()');
    v_roles := array_to_string(
      array(select quote_ident(x) from unnest(r.roles) as x), ', '
    );

    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    execute format(
      'create policy %I on %I.%I as %s for %s to %s%s%s',
      r.policyname, r.schemaname, r.tablename,
      r.permissive, r.cmd, v_roles,
      case when v_using is not null then format(' using (%s)', v_using) else '' end,
      case when v_check is not null then format(' with check (%s)', v_check) else '' end
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3) Append-only audit log
-- ---------------------------------------------------------------------------
drop policy if exists "Platform admins can write platform audit logs" on public.platform_audit_logs;
drop policy if exists "Platform admins can append platform audit logs" on public.platform_audit_logs;
create policy "Platform admins can append platform audit logs"
  on public.platform_audit_logs for insert to authenticated
  with check (public.is_platform_admin());

revoke update, delete on public.platform_audit_logs from authenticated, anon;

-- ---------------------------------------------------------------------------
-- 4) recalculate_onboarding_percent: platform admins only
-- ---------------------------------------------------------------------------
revoke all on function public.recalculate_onboarding_percent(text) from public, anon, authenticated;
grant execute on function public.recalculate_onboarding_percent(text) to service_role;

-- Callable wrapper for the Command Center that checks the caller first.
create or replace function public.platform_recalculate_onboarding_percent(p_academy_id text)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_write_platform() then
    raise exception 'not authorized: platform admin required' using errcode = '42501';
  end if;
  return public.recalculate_onboarding_percent(p_academy_id);
end;
$$;

revoke all on function public.platform_recalculate_onboarding_percent(text) from public;
grant execute on function public.platform_recalculate_onboarding_percent(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Coaches only write records for people in their academy
-- ---------------------------------------------------------------------------
drop policy if exists "Coaches can insert attendance" on public.attendance;
create policy "Coaches can insert attendance"
  on public.attendance for insert to authenticated
  with check (
    public.can_coach_at_academy(public.class_academy_id(class_id))
    and (
      member_id is null -- visitors / walk-ins without an account
      or public.user_in_academy(member_id, public.class_academy_id(class_id))
    )
  );

drop policy if exists "Coaches can update attendance" on public.attendance;
create policy "Coaches can update attendance"
  on public.attendance for update to authenticated
  using (public.can_coach_at_academy(public.class_academy_id(class_id)))
  with check (
    public.can_coach_at_academy(public.class_academy_id(class_id))
    and (
      member_id is null
      or public.user_in_academy(member_id, public.class_academy_id(class_id))
    )
  );

drop policy if exists "Coaches can insert development" on public.member_development;
create policy "Coaches can insert development"
  on public.member_development for insert to authenticated
  with check (
    public.can_coach_at_academy(academy_id)
    and public.user_in_academy(member_id, academy_id)
  );

drop policy if exists "Coaches can update development" on public.member_development;
create policy "Coaches can update development"
  on public.member_development for update to authenticated
  using (public.can_coach_at_academy(academy_id))
  with check (
    public.can_coach_at_academy(academy_id)
    and public.user_in_academy(member_id, academy_id)
  );

drop policy if exists "Coaches can insert promotion history" on public.promotion_history;
create policy "Coaches can insert promotion history"
  on public.promotion_history for insert to authenticated
  with check (
    public.can_coach_at_academy(academy_id)
    and coach_id = auth.uid()
    and public.user_in_academy(member_id, academy_id)
  );
