-- Launch round 2: class waitlist, undo check-in, training logs saved to the
-- account, and gyms signing themselves up. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1) Waitlist: join when a class is full; the first person in line gets the
--    spot automatically when one opens.
-- ---------------------------------------------------------------------------
create or replace function public.member_join_waitlist(p_class_id uuid)
returns setof public.attendance
language plpgsql
volatile
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_class public.coach_classes%rowtype;
  v_existing public.attendance%rowtype;
  v_taken int;
  v_name text;
  v_email text;
begin
  if v_uid is null then
    raise exception 'Sign in to join the waitlist.' using errcode = '42501';
  end if;
  select * into v_class from public.coach_classes where id = p_class_id for update;
  if not found or not public.is_academy_member(v_class.academy_id) then
    raise exception 'Class not found.' using errcode = '42501';
  end if;

  select * into v_existing from public.attendance
  where class_id = p_class_id and member_id = v_uid
  order by created_at limit 1;
  if found then
    return next v_existing;
    return;
  end if;

  if v_class.status = 'cancelled' then
    raise exception 'This class was cancelled.' using errcode = 'P0001';
  end if;
  if public.class_starts_at(p_class_id) <= now() then
    raise exception 'This class has already started.' using errcode = 'P0001';
  end if;

  select count(*) into v_taken from public.attendance
  where class_id = p_class_id
    and status in ('reserved', 'present', 'late', 'visitor', 'walk_in');

  select coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email::text, '@', 1), 'Member'),
         u.email::text
  into v_name, v_email
  from auth.users u where u.id = v_uid;

  -- A spot opened while they were tapping: just give it to them.
  return query
  insert into public.attendance (class_id, member_id, member_name, member_email, status, created_at)
  values (p_class_id, v_uid, coalesce(v_name, 'Member'), v_email,
          case when v_taken < v_class.capacity then 'reserved' else 'waitlist' end,
          clock_timestamp()) -- exact moment, so the line keeps its order
  returning *;
end;
$$;
revoke all on function public.member_join_waitlist(uuid) from public, anon;
grant execute on function public.member_join_waitlist(uuid) to authenticated;

create or replace function public.attendance_promote_waitlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_holds constant text[] := array['reserved', 'present', 'late', 'visitor', 'walk_in'];
  v_class public.coach_classes%rowtype;
  v_taken int;
  v_next uuid;
begin
  if not (old.status = any (v_holds)) then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.class_id = old.class_id and new.status = any (v_holds) then
    return null;
  end if;
  select * into v_class from public.coach_classes where id = old.class_id for update;
  -- Class removed, cancelled or already started: nobody to move up.
  if not found or v_class.status = 'cancelled' or public.class_starts_at(old.class_id) <= now() then
    return null;
  end if;
  select count(*) into v_taken from public.attendance
  where class_id = old.class_id and status = any (v_holds);
  if v_taken < v_class.capacity then
    select id into v_next from public.attendance
    where class_id = old.class_id and status = 'waitlist'
    order by created_at, id limit 1;
    if v_next is not null then
      update public.attendance set status = 'reserved', updated_at = now() where id = v_next;
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.attendance_promote_waitlist() from public, anon, authenticated;

drop trigger if exists attendance_promote_waitlist on public.attendance;
create trigger attendance_promote_waitlist
  after update or delete on public.attendance
  for each row execute function public.attendance_promote_waitlist();

-- ---------------------------------------------------------------------------
-- 2) Undo a check-in made by mistake (within 30 minutes of it).
-- ---------------------------------------------------------------------------
create or replace function public.member_undo_check_in(p_class_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_row public.attendance%rowtype;
begin
  select * into v_row from public.attendance
  where class_id = p_class_id and member_id = auth.uid() and status = 'present'
  order by created_at limit 1;
  if not found then
    raise exception 'You are not checked in to this class.' using errcode = 'P0001';
  end if;
  if v_row.checked_in_at is null or v_row.checked_in_at < now() - interval '30 minutes' then
    raise exception 'It is too late to undo this. Ask your coach to change it.' using errcode = 'P0001';
  end if;
  if v_row.created_at < v_row.checked_in_at - interval '1 second' then
    -- They had a reservation first: give it back.
    update public.attendance
    set status = 'reserved', checked_in_at = null, updated_at = now()
    where id = v_row.id;
  else
    delete from public.attendance where id = v_row.id;
  end if;
end;
$$;
revoke all on function public.member_undo_check_in(uuid) from public, anon;
grant execute on function public.member_undo_check_in(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Training logs saved to the member's account. Private: only the member
--    can read them. Not coaches, not gyms, not My Gi staff.
-- ---------------------------------------------------------------------------
create table if not exists public.training_logs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 80),
  trained_on date not null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists training_logs_user_date_idx on public.training_logs (user_id, trained_on desc);
alter table public.training_logs enable row level security;
revoke all on public.training_logs from anon;
grant select, insert, update, delete on public.training_logs to authenticated;

drop policy if exists "Members manage their own training logs" on public.training_logs;
create policy "Members manage their own training logs"
  on public.training_logs for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 4) Gyms sign themselves up. The gym works right away (join code, invites,
--    QR), but it only shows in the app's gym search after My Gi has checked
--    it, so nobody can pose as someone else's gym in public.
-- ---------------------------------------------------------------------------
alter table public.academies
  add column if not exists signup_source text,
  add column if not exists listing_review text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'academies_listing_review_check') then
    alter table public.academies add constraint academies_listing_review_check
      check (listing_review is null or listing_review in ('pending', 'approved', 'declined'));
  end if;
end $$;

-- The owner-protection rule stays, with one opening: the person who just
-- created a gym through sign-up becomes its first owner, in that same step.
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

  if tg_op = 'INSERT' and new.role = 'owner' and new.user_id = auth.uid()
     and exists (
       select 1 from public.academies a
       where a.id = new.academy_id
         and a.signup_source = 'self_signup'
         and a.created_at = now() -- created in this very transaction
     )
     and not exists (select 1 from public.academy_memberships m where m.academy_id = new.academy_id) then
    return new;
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

create or replace function public.register_my_gym(
  p_gym_name text,
  p_address text default null,
  p_city text default null,
  p_state text default null,
  p_postal_code text default null,
  p_phone text default null,
  p_timezone text default 'America/Los_Angeles'
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_confirmed timestamptz;
  v_name text := btrim(regexp_replace(coalesce(p_gym_name, ''), '\s+', ' ', 'g'));
  v_slug text;
  v_suffix text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_org text; v_academy text; v_location text;
  v_tz text;
  v_code text;
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select email_confirmed_at into v_confirmed from auth.users where id = v_uid;
  if v_confirmed is null then
    raise exception 'Confirm your email first, then add your gym.' using errcode = 'P0001';
  end if;
  if length(v_name) < 2 or length(v_name) > 80 then
    raise exception 'Type your gym''s name (2 to 80 letters).' using errcode = 'P0001';
  end if;
  if length(coalesce(p_address, '')) > 160 or length(coalesce(p_city, '')) > 80
     or length(coalesce(p_state, '')) > 40 or length(coalesce(p_postal_code, '')) > 20
     or length(coalesce(p_phone, '')) > 30 then
    raise exception 'One of those answers is too long.' using errcode = 'P0001';
  end if;

  -- One at a time per person, so a double tap can't make two gyms.
  perform pg_advisory_xact_lock(hashtextextended('register_my_gym:' || v_uid::text, 0));
  if (select count(*) from public.academy_memberships m
      join public.academies a on a.id = m.academy_id
      where m.user_id = v_uid and m.role = 'owner' and a.signup_source = 'self_signup') >= 3 then
    raise exception 'You already have 3 gyms. Contact My Gi to add more.' using errcode = 'P0001';
  end if;
  select a.id, a.join_code into v_academy, v_code
  from public.academy_memberships m join public.academies a on a.id = m.academy_id
  where m.user_id = v_uid and m.role = 'owner' and lower(a.name) = lower(v_name)
  limit 1;
  if v_academy is not null then
    return jsonb_build_object('academy_id', v_academy, 'join_code', v_code, 'already_existed', true);
  end if;

  select name into v_tz from pg_timezone_names where name = p_timezone limit 1;
  v_tz := coalesce(v_tz, 'America/Los_Angeles');
  v_slug := trim(both '-' from left(regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g'), 40));
  if v_slug = '' then v_slug := 'gym'; end if;
  v_slug := v_slug || '-' || v_suffix;
  v_org := 'org-' || v_slug; v_academy := 'academy-' || v_slug; v_location := 'location-' || v_slug;

  insert into public.organizations (id, name, slug, status) values (v_org, v_name, v_slug, 'active');
  insert into public.academies (id, name, organization_id, slug, status, requires_member_approval,
                                is_listed, signup_source, listing_review, created_at)
  values (v_academy, v_name, v_org, v_slug, 'active', true, false, 'self_signup', 'pending', v_now);
  insert into public.locations (id, academy_id, name, address_line_1, city, state, postal_code, phone, timezone)
  values (v_location, v_academy, v_name, nullif(btrim(p_address), ''), nullif(btrim(p_city), ''),
          nullif(btrim(p_state), ''), nullif(btrim(p_postal_code), ''), nullif(btrim(p_phone), ''), v_tz);
  update public.academies set primary_location_id = v_location where id = v_academy;
  insert into public.academy_memberships (academy_id, user_id, role, status, joined_via, approved_at)
  values (v_academy, v_uid, 'owner', 'active', 'owner', v_now);

  insert into public.academy_subscriptions (academy_id, plan_id, status, billing_interval, trial_starts_at, trial_ends_at)
  values (v_academy, 'trial', 'trial', 'none', v_now, v_now + interval '30 days')
  on conflict (academy_id) do nothing;
  insert into public.academy_onboarding (academy_id, status, percent_complete, recommended_next_action)
  values (v_academy, 'account_created', 0, 'Add your class schedule')
  on conflict (academy_id) do nothing;
  insert into public.academy_onboarding_milestones (academy_id, milestone_key, label, completed, completed_at) values
    (v_academy, 'academy_created', 'Academy created', true, v_now),
    (v_academy, 'location_configured', 'Primary location configured', true, v_now),
    (v_academy, 'owner_assigned', 'Owner assigned', true, v_now),
    (v_academy, 'branding_published', 'Branding published', false, null),
    (v_academy, 'staff_invited', 'Staff invited', false, null),
    (v_academy, 'schedule_ready', 'Schedule ready', false, null),
    (v_academy, 'students_invited', 'Students invited', false, null),
    (v_academy, 'go_live', 'Academy live', false, null)
  on conflict (academy_id, milestone_key) do nothing;
  perform public.recalculate_onboarding_percent(v_academy);

  select join_code into v_code from public.academies where id = v_academy;
  if v_code is null then
    v_code := public.generate_join_code();
    update public.academies set join_code = v_code where id = v_academy;
  end if;
  return jsonb_build_object('academy_id', v_academy, 'join_code', v_code, 'already_existed', false);
end;
$$;
revoke all on function public.register_my_gym(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.register_my_gym(text, text, text, text, text, text, text) to authenticated;

-- Gym owners and managers can edit their gym, but not the fields My Gi
-- controls. (Before this, an owner could list their own gym or lift a
-- suspension by editing the row directly.)
create or replace function public.academies_guard_platform_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.can_write_platform() then
    return new;
  end if;
  if new.status is distinct from old.status
     or new.organization_id is distinct from old.organization_id
     or new.signup_source is distinct from old.signup_source
     or new.listing_review is distinct from old.listing_review then
    raise exception 'Only My Gi can change that.' using errcode = '42501';
  end if;
  -- A gym may always hide itself. Showing it again needs an approved review
  -- (gyms My Gi set up by hand have no review and may choose freely).
  if new.is_listed and not old.is_listed and coalesce(old.listing_review, 'approved') <> 'approved' then
    raise exception 'My Gi checks new gyms before they show in search.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.academies_guard_platform_fields() from public, anon, authenticated;
drop trigger if exists academies_guard_platform_fields on public.academies;
create trigger academies_guard_platform_fields
  before update on public.academies
  for each row execute function public.academies_guard_platform_fields();

-- My Gi staff check a new gym, then list it in the app's search (or not).
create or replace function public.platform_review_gym_listing(p_academy_id text, p_approve boolean)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if not public.can_write_platform() then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  update public.academies
  set is_listed = p_approve,
      listing_review = case when p_approve then 'approved' else 'declined' end,
      updated_at = now()
  where id = p_academy_id and listing_review is not null;
  if not found then
    raise exception 'That gym has no listing to review.' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function public.platform_review_gym_listing(text, boolean) from public, anon;
grant execute on function public.platform_review_gym_listing(text, boolean) to authenticated;
