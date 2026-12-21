-- Gym-side tools for member self-signup (Coach Web "Add members" page):
-- read the join settings, list people waiting for approval (with their name
-- and email), and turn approval on or off.

-- Join code + approval setting for an academy (any coach at that academy).
create or replace function public.academy_join_settings(p_academy_id text)
returns table (
  join_code text,
  requires_approval boolean,
  pending_count integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.join_code,
    a.requires_member_approval,
    (
      select count(*)::int
      from public.academy_memberships m
      where m.academy_id = a.id and m.status = 'pending'
    )
  from public.academies a
  where a.id = p_academy_id
    and public.can_coach_at_academy(p_academy_id);
$$;

-- People waiting for approval, newest first (any coach at that academy).
create or replace function public.list_pending_academy_members(p_academy_id text)
returns table (
  membership_id uuid,
  user_id uuid,
  full_name text,
  email text,
  requested_at timestamptz,
  joined_via text
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    m.id,
    m.user_id,
    nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    u.email::text,
    m.created_at,
    m.joined_via
  from public.academy_memberships m
  join auth.users u on u.id = m.user_id
  where m.academy_id = p_academy_id
    and m.status = 'pending'
    and public.can_coach_at_academy(p_academy_id)
  order by m.created_at desc;
$$;

-- Owners/managers choose whether new members need approval.
create or replace function public.set_academy_member_approval(
  p_academy_id text,
  p_required boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if not public.can_manage_academy(p_academy_id) then
    raise exception 'Only an owner or manager can change this setting'
      using errcode = '42501';
  end if;
  update public.academies
  set requires_member_approval = p_required,
      updated_at = timezone('utc', now())
  where id = p_academy_id;
end;
$$;

revoke all on function public.academy_join_settings(text) from public;
revoke all on function public.list_pending_academy_members(text) from public;
revoke all on function public.set_academy_member_approval(text, boolean) from public;

grant execute on function public.academy_join_settings(text) to authenticated;
grant execute on function public.list_pending_academy_members(text) to authenticated;
grant execute on function public.set_academy_member_approval(text, boolean) to authenticated;
