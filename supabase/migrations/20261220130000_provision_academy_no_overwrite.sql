-- Onboarding must never overwrite or move an existing organization, academy
-- or location. Previously provision_academy upserted on id, so onboarding a
-- second gym with the same name could rename the first gym, move it to another
-- organization and make the new owner an owner of the existing gym.
-- Now: existing ids are rejected, and taken slugs get a numeric suffix.

create or replace function public.provision_academy(
  p_create_org boolean,
  p_organization_id text,
  p_organization_name text,
  p_organization_slug text,
  p_academy_id text,
  p_academy_name text,
  p_academy_slug text,
  p_location_id text,
  p_location_name text,
  p_address_line_1 text,
  p_city text,
  p_state text,
  p_postal_code text,
  p_country text,
  p_timezone text,
  p_owner_user_id uuid,
  p_plan_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id text;
  v_academy_id text;
  v_location_id text;
  v_plan_id text;
  v_subscription_id uuid;
  v_billing_interval text;
  v_now timestamptz := timezone('utc', now());
  v_trial_ends timestamptz;
  v_percent int;
  v_actor_role text;
  v_org_slug text;
  v_academy_slug text;
  v_suffix int;
begin
  if not public.is_platform_admin() then
    raise exception 'not authorized: platform admin required'
      using errcode = '42501';
  end if;

  if p_academy_id is null or length(trim(p_academy_id)) = 0 then
    raise exception 'p_academy_id is required';
  end if;
  if p_academy_name is null or length(trim(p_academy_name)) = 0 then
    raise exception 'p_academy_name is required';
  end if;
  if p_location_id is null or length(trim(p_location_id)) = 0 then
    raise exception 'p_location_id is required';
  end if;
  if p_location_name is null or length(trim(p_location_name)) = 0 then
    raise exception 'p_location_name is required';
  end if;

  v_academy_id := trim(p_academy_id);
  v_location_id := trim(p_location_id);
  v_plan_id := coalesce(nullif(trim(p_plan_id), ''), 'trial');
  v_trial_ends := v_now + interval '14 days';

  if not exists (select 1 from public.platform_plans where id = v_plan_id and is_active) then
    raise exception 'unknown or inactive plan_id: %', v_plan_id;
  end if;

  select billing_interval into v_billing_interval
  from public.platform_plans
  where id = v_plan_id;

  select public.platform_admin_role() into v_actor_role;

  -- Organization
  if coalesce(p_create_org, false) then
    if p_organization_id is null or length(trim(p_organization_id)) = 0 then
      raise exception 'p_organization_id is required when p_create_org is true';
    end if;
    if p_organization_name is null or length(trim(p_organization_name)) = 0 then
      raise exception 'p_organization_name is required when p_create_org is true';
    end if;
    if p_organization_slug is null or length(trim(p_organization_slug)) = 0 then
      raise exception 'p_organization_slug is required when p_create_org is true';
    end if;

    v_org_id := trim(p_organization_id);

    if exists (select 1 from public.organizations where id = v_org_id) then
      raise exception 'An organization with id % already exists', v_org_id
        using errcode = '23505';
    end if;

    v_org_slug := lower(trim(p_organization_slug));
    v_suffix := 1;
    while exists (select 1 from public.organizations where slug = v_org_slug) loop
      v_suffix := v_suffix + 1;
      v_org_slug := lower(trim(p_organization_slug)) || '-' || v_suffix;
    end loop;

    insert into public.organizations (id, name, slug, status, created_at, updated_at)
    values (v_org_id, trim(p_organization_name), v_org_slug, 'active', v_now, v_now);
  else
    if p_organization_id is null or length(trim(p_organization_id)) = 0 then
      raise exception 'p_organization_id is required when p_create_org is false';
    end if;
    v_org_id := trim(p_organization_id);
    if not exists (select 1 from public.organizations where id = v_org_id) then
      raise exception 'organization not found: %', v_org_id;
    end if;
  end if;

  -- Academy: never overwrite or move an existing academy.
  if exists (select 1 from public.academies where id = v_academy_id) then
    raise exception 'An academy with id % already exists', v_academy_id
      using errcode = '23505';
  end if;
  if exists (select 1 from public.locations where id = v_location_id) then
    raise exception 'A location with id % already exists', v_location_id
      using errcode = '23505';
  end if;

  v_academy_slug := nullif(lower(trim(coalesce(p_academy_slug, ''))), '');
  if v_academy_slug is not null then
    v_suffix := 1;
    while exists (select 1 from public.academies where slug = v_academy_slug) loop
      v_suffix := v_suffix + 1;
      v_academy_slug := lower(trim(p_academy_slug)) || '-' || v_suffix;
    end loop;
  end if;

  insert into public.academies (
    id, name, organization_id, slug, status, created_at, updated_at
  )
  values (
    v_academy_id,
    trim(p_academy_name),
    v_org_id,
    v_academy_slug,
    'active',
    v_now,
    v_now
  );

  -- Location
  insert into public.locations (
    id,
    academy_id,
    name,
    address_line_1,
    city,
    state,
    postal_code,
    country,
    timezone,
    is_active,
    created_at,
    updated_at
  )
  values (
    v_location_id,
    v_academy_id,
    trim(p_location_name),
    nullif(trim(coalesce(p_address_line_1, '')), ''),
    nullif(trim(coalesce(p_city, '')), ''),
    nullif(trim(coalesce(p_state, '')), ''),
    nullif(trim(coalesce(p_postal_code, '')), ''),
    coalesce(nullif(trim(coalesce(p_country, '')), ''), 'United States'),
    coalesce(nullif(trim(coalesce(p_timezone, '')), ''), 'America/Los_Angeles'),
    true,
    v_now,
    v_now
  );

  update public.academies
  set primary_location_id = v_location_id,
      updated_at = v_now
  where id = v_academy_id
    and (primary_location_id is null or primary_location_id = v_location_id);

  -- Owner membership (optional)
  if p_owner_user_id is not null then
    insert into public.academy_memberships (academy_id, user_id, role, created_at)
    values (v_academy_id, p_owner_user_id, 'owner', v_now)
    on conflict (academy_id, user_id) do update
      set role = 'owner';
  end if;

  -- Subscription (one per academy)
  insert into public.academy_subscriptions (
    academy_id,
    plan_id,
    status,
    billing_interval,
    trial_starts_at,
    trial_ends_at,
    starts_at,
    mrr_cents,
    created_at,
    updated_at
  )
  values (
    v_academy_id,
    v_plan_id,
    case when v_plan_id = 'trial' then 'trial' else 'active' end,
    v_billing_interval,
    case when v_plan_id = 'trial' then v_now else null end,
    case when v_plan_id = 'trial' then v_trial_ends else null end,
    case when v_plan_id = 'trial' then null else v_now end,
    null,
    v_now,
    v_now
  )
  on conflict (academy_id) do update
    set plan_id = excluded.plan_id,
        status = excluded.status,
        billing_interval = excluded.billing_interval,
        trial_starts_at = excluded.trial_starts_at,
        trial_ends_at = excluded.trial_ends_at,
        starts_at = excluded.starts_at,
        updated_at = v_now
  returning id into v_subscription_id;

  if v_subscription_id is null then
    select id into v_subscription_id
    from public.academy_subscriptions
    where academy_id = v_academy_id;
  end if;

  -- Onboarding row
  insert into public.academy_onboarding (
    academy_id,
    status,
    percent_complete,
    recommended_next_action,
    created_at,
    updated_at
  )
  values (
    v_academy_id,
    case when p_owner_user_id is not null then 'account_created' else 'invited' end,
    0,
    'Complete academy branding',
    v_now,
    v_now
  )
  on conflict (academy_id) do update
    set status = excluded.status,
        updated_at = v_now;

  -- Default milestones
  insert into public.academy_onboarding_milestones (
    academy_id, milestone_key, label, completed, completed_at
  )
  values
    (v_academy_id, 'academy_created', 'Academy created', true, v_now),
    (v_academy_id, 'location_configured', 'Primary location configured', true, v_now),
    (
      v_academy_id,
      'owner_assigned',
      'Owner assigned',
      (p_owner_user_id is not null),
      case when p_owner_user_id is not null then v_now else null end
    ),
    (v_academy_id, 'branding_published', 'Branding published', false, null),
    (v_academy_id, 'staff_invited', 'Staff invited', false, null),
    (v_academy_id, 'schedule_ready', 'Schedule ready', false, null),
    (v_academy_id, 'students_invited', 'Students invited', false, null),
    (v_academy_id, 'go_live', 'Academy live', false, null)
  on conflict (academy_id, milestone_key) do update
    set label = excluded.label,
        completed = excluded.completed,
        completed_at = excluded.completed_at;

  v_percent := public.recalculate_onboarding_percent(v_academy_id);

  update public.academy_onboarding
  set status = case
        when v_percent >= 100 then 'live'
        when p_owner_user_id is not null then 'branding_incomplete'
        else 'invited'
      end,
      updated_at = v_now
  where academy_id = v_academy_id;

  -- Branding draft
  insert into public.academy_branding (
    academy_id,
    workflow_status,
    display_name,
    location_display_text,
    created_at,
    updated_at
  )
  values (
    v_academy_id,
    'draft',
    trim(p_academy_name),
    trim(p_location_name),
    v_now,
    v_now
  )
  on conflict (academy_id) do update
    set display_name = coalesce(public.academy_branding.display_name, excluded.display_name),
        location_display_text = coalesce(public.academy_branding.location_display_text, excluded.location_display_text),
        updated_at = v_now;

  -- Audit log
  insert into public.platform_audit_logs (
    created_at,
    actor_user_id,
    actor_platform_role,
    organization_id,
    academy_id,
    action,
    target_type,
    target_id,
    metadata
  )
  values (
    v_now,
    auth.uid(),
    v_actor_role,
    v_org_id,
    v_academy_id,
    'provision_academy',
    'academy',
    v_academy_id,
    jsonb_build_object(
      'organization_id', v_org_id,
      'location_id', v_location_id,
      'plan_id', v_plan_id,
      'subscription_id', v_subscription_id,
      'owner_user_id', p_owner_user_id,
      'create_org', coalesce(p_create_org, false)
    )
  );

  return jsonb_build_object(
    'organization_id', v_org_id,
    'academy_id', v_academy_id,
    'location_id', v_location_id,
    'plan_id', v_plan_id,
    'subscription_id', v_subscription_id,
    'owner_user_id', p_owner_user_id,
    'onboarding_percent', v_percent
  );
end;
$$;

revoke all on function public.provision_academy(
  boolean, text, text, text, text, text, text, text, text, text, text, text, text, text, text, uuid, text
) from public;
grant execute on function public.provision_academy(
  boolean, text, text, text, text, text, text, text, text, text, text, text, text, text, text, uuid, text
) to authenticated;
grant execute on function public.provision_academy(
  boolean, text, text, text, text, text, text, text, text, text, text, text, text, text, text, uuid, text
) to service_role;
