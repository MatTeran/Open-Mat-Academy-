-- "Trained in last 30 days" counts members only (coaches who roll aren't counted twice).
create or replace function public.platform_academy_stats()
returns table (
  academy_id text,
  academy_name text,
  status text,
  created_at timestamptz,
  plan_id text,
  subscription_status text,
  onboarding_status text,
  onboarding_percent int,
  members bigint,
  coaches bigint,
  pending bigint,
  classes_last_30 bigint,
  classes_next_30 bigint,
  checkins_last_30 bigint,
  checkins_prev_30 bigint,
  active_members_30 bigint,
  last_checkin_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select a.id, a.name, a.status, a.created_at,
         s.plan_id, s.status, o.status, o.percent_complete,
         (select count(*) from public.academy_memberships m where m.academy_id = a.id and m.status = 'active' and m.role = 'member'),
         (select count(*) from public.academy_memberships m where m.academy_id = a.id and m.status = 'active' and m.role <> 'member'),
         (select count(*) from public.academy_memberships m where m.academy_id = a.id and m.status = 'pending'),
         (select count(*) from public.coach_classes c where c.academy_id = a.id and c.date between current_date - 30 and current_date - 1 and c.status <> 'cancelled'),
         (select count(*) from public.coach_classes c where c.academy_id = a.id and c.date between current_date and current_date + 30 and c.status <> 'cancelled'),
         (select count(*) from public.attendance t join public.coach_classes c on c.id = t.class_id
            where c.academy_id = a.id and t.status in ('present', 'late', 'visitor', 'walk_in') and c.date between current_date - 30 and current_date - 1),
         (select count(*) from public.attendance t join public.coach_classes c on c.id = t.class_id
            where c.academy_id = a.id and t.status in ('present', 'late', 'visitor', 'walk_in') and c.date between current_date - 60 and current_date - 31),
         (select count(distinct t.member_id) from public.attendance t join public.coach_classes c on c.id = t.class_id
            join public.academy_memberships mm on mm.user_id = t.member_id and mm.academy_id = a.id and mm.role = 'member' and mm.status = 'active'
            where c.academy_id = a.id and t.status in ('present', 'late') and c.date between current_date - 30 and current_date - 1),
         (select max(t.checked_in_at) from public.attendance t join public.coach_classes c on c.id = t.class_id where c.academy_id = a.id)
  from public.academies a
  left join public.academy_subscriptions s on s.academy_id = a.id
  left join public.academy_onboarding o on o.academy_id = a.id
  order by a.name;
end;
$$;
