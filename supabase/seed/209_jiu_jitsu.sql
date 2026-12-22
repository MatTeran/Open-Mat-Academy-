-- ============================================================================
-- SAMPLE GYM: 209 Jiu Jitsu
-- A complete, clearly-marked sample academy for demos and QA.
-- Safe to run again: it removes the previous sample first.
-- Sample people are auth users with no password (they cannot sign in) and
-- emails ending in @sample.209jiujitsu.invalid. Remove everything with
-- supabase/seed/remove_209_jiu_jitsu.sql.
-- Optional: psql -v owner_email=you@example.com makes that account the owner.
-- ============================================================================

\if :{?owner_email}
\else
\set owner_email ''
\endif

begin;

select set_config('seed.owner_email', :'owner_email', true);

-- ---------------------------------------------------------------------------
-- 0) Remove any previous copy of the sample
-- ---------------------------------------------------------------------------
delete from public.attendance where class_id in (select id from public.coach_classes where academy_id = 'acad-209-jiu-jitsu');
delete from public.coach_classes where academy_id = 'acad-209-jiu-jitsu';
delete from public.announcements where academy_id = 'acad-209-jiu-jitsu';
delete from public.member_development where academy_id = 'acad-209-jiu-jitsu';
delete from public.promotion_history where academy_id = 'acad-209-jiu-jitsu';
delete from public.coach_notes where academy_id = 'acad-209-jiu-jitsu';
delete from public.academy_roles where academy_id = 'acad-209-jiu-jitsu';
delete from public.academies where id = 'acad-209-jiu-jitsu';      -- cascades memberships, locations, onboarding, subscription, branding, cases
delete from public.organizations where id = 'org-209-jiu-jitsu';
delete from auth.users where email like '%@sample.209jiujitsu.invalid';

-- ---------------------------------------------------------------------------
-- 1) Organization, academy, location
-- ---------------------------------------------------------------------------
insert into public.organizations (id, name, slug, status)
values ('org-209-jiu-jitsu', '209 Jiu Jitsu', '209-jiu-jitsu', 'active');

insert into public.academies (id, name, organization_id, slug, status, description,
                              requires_member_approval, is_listed)
values ('acad-209-jiu-jitsu', '209 Jiu Jitsu', 'org-209-jiu-jitsu', '209-jiu-jitsu', 'active',
        'SAMPLE GYM — Brazilian Jiu Jitsu for adults and kids in the 209. Gi, No-Gi, kids program and open mat.',
        false, true);

insert into public.locations (id, academy_id, name, address_line_1, city, state, postal_code,
                              country, timezone, phone, is_active)
values ('loc-209-modesto', 'acad-209-jiu-jitsu', '209 Jiu Jitsu — Modesto', '1209 Sample Ave',
        'Modesto', 'CA', '95354', 'United States', 'America/Los_Angeles', '(209) 555-0109', true);

update public.academies set primary_location_id = 'loc-209-modesto' where id = 'acad-209-jiu-jitsu';

-- ---------------------------------------------------------------------------
-- 2) People (sample auth users, cannot sign in)
-- ---------------------------------------------------------------------------
create temporary table seed_people (
  idx int primary key,
  id uuid not null default gen_random_uuid(),
  full_name text not null,
  role text not null,          -- owner/manager/coach/member
  belt text not null,
  stripes int not null,
  is_kid boolean not null default false
) on commit drop;

insert into seed_people (idx, full_name, role, belt, stripes, is_kid) values
  (1,  'Marco Silva',        'manager', 'black',  2, false),  -- head instructor
  (2,  'Danielle Reyes',     'coach',   'brown',  3, false),
  (3,  'Tyler Nguyen',       'coach',   'purple', 4, false),
  (4,  'Ana Castillo',       'coach',   'purple', 1, false),  -- kids program lead
  (5,  'Jordan Brooks',      'member',  'blue',   3, false),
  (6,  'Priya Patel',        'member',  'blue',   1, false),
  (7,  'Luis Hernandez',     'member',  'white',  4, false),
  (8,  'Kayla Thompson',     'member',  'white',  2, false),
  (9,  'Ethan Walker',       'member',  'blue',   0, false),
  (10, 'Sofia Ramirez',      'member',  'purple', 2, false),
  (11, 'Chris Martinez',     'member',  'white',  0, false),
  (12, 'Megan O''Brien',     'member',  'white',  1, false),
  (13, 'Andre Johnson',      'member',  'brown',  0, false),
  (14, 'Hannah Lee',         'member',  'blue',   2, false),
  (15, 'Victor Gomez',       'member',  'white',  3, false),
  (16, 'Brianna Davis',      'member',  'white',  0, false),
  (17, 'Isaac Torres',       'member',  'blue',   4, false),
  (18, 'Natalie Kim',        'member',  'white',  2, false),
  (19, 'Derek Wilson',       'member',  'purple', 0, false),
  (20, 'Alyssa Garcia',      'member',  'white',  1, false),
  (21, 'Ryan Mitchell',      'member',  'white',  0, false),
  (22, 'Camila Flores',      'member',  'blue',   1, false),
  (23, 'Noah Anderson',      'member',  'white',  3, false),
  (24, 'Jasmine Wright',     'member',  'white',  0, false),
  (25, 'Gabriel Ortiz',      'member',  'blue',   2, false),
  (26, 'Lily Reyes',         'member',  'white',  2, true),   -- kids
  (27, 'Mateo Silva',        'member',  'white',  3, true),
  (28, 'Ava Hernandez',      'member',  'white',  1, true),
  (29, 'Eli Brooks',         'member',  'white',  0, true),
  (30, 'Zoe Nguyen',         'member',  'white',  4, true);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
                        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', p.id, 'authenticated', 'authenticated',
       lower(regexp_replace(p.full_name, '[^A-Za-z]+', '.', 'g')) || '@sample.209jiujitsu.invalid',
       '', timezone('utc', now()),
       jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'sample', true),
       jsonb_build_object('full_name', p.full_name, 'sample', true, 'is_kid', p.is_kid),
       timezone('utc', now()) - ((p.idx * 11) || ' days')::interval,
       timezone('utc', now())
from seed_people p;

insert into public.academy_memberships (academy_id, user_id, role, status, joined_via, approved_at, created_at)
select 'acad-209-jiu-jitsu', p.id, p.role, 'active',
       case when p.idx <= 4 then 'invite' when p.idx % 3 = 0 then 'join_code' else 'search' end,
       timezone('utc', now()) - ((p.idx * 11) || ' days')::interval,
       timezone('utc', now()) - ((p.idx * 11) || ' days')::interval
from seed_people p;

-- Real owner account (optional)
insert into public.academy_memberships (academy_id, user_id, role, status, joined_via, approved_at)
select 'acad-209-jiu-jitsu', u.id, 'owner', 'active', 'invite', timezone('utc', now())
from auth.users u
where current_setting('seed.owner_email', true) <> ''
  and lower(u.email) = lower(current_setting('seed.owner_email', true))
on conflict (academy_id, user_id) do update set role = 'owner', status = 'active';

-- Belts
insert into public.member_development (member_id, academy_id, belt, stripes, promotion_date,
                                       promoted_by_id, promoted_by_name, time_at_belt_started_at)
select p.id, 'acad-209-jiu-jitsu', p.belt, p.stripes,
       (current_date - (p.idx * 13 + 20)),
       coach.id, coach.full_name,
       timezone('utc', now()) - ((p.idx * 13 + 20) || ' days')::interval
from seed_people p
cross join lateral (select id, full_name from seed_people where idx = 1) coach;

-- Promotion history: most recent stripe/belt for everyone with stripes, plus a few belt promotions
insert into public.promotion_history (member_id, academy_id, type, belt, stripe, date, coach_id, coach_name, notes)
select p.id, 'acad-209-jiu-jitsu',
       case when p.stripes = 0 and p.belt <> 'white' then 'belt' else 'stripe' end,
       p.belt, p.stripes, (current_date - (p.idx * 13 + 20)), c.id, c.full_name,
       case when p.stripes = 0 and p.belt <> 'white' then 'Belt promotion — well earned.' else null end
from seed_people p
join seed_people c on c.idx = case when p.is_kid then 4 else 1 end
where p.idx > 1 and (p.stripes > 0 or p.belt <> 'white');

-- Staff roles
insert into public.academy_roles (member_id, academy_id, role, assigned_by_id, assigned_by_name)
select p.id, 'acad-209-jiu-jitsu', r.role, h.id, h.full_name
from (values (2, 'assistant_coach'), (3, 'assistant_coach'), (4, 'kids_coach'),
             (10, 'competition_team'), (13, 'competition_team'), (5, 'front_desk'),
             (14, 'academy_ambassador')) r(idx, role)
join seed_people p on p.idx = r.idx
join seed_people h on h.idx = 1;

-- Private coach notes
insert into public.coach_notes (member_id, academy_id, author_id, author_name, body)
select p.id, 'acad-209-jiu-jitsu', a.id, a.full_name, n.body
from (values
  (5,  1, 'Ready for 4th stripe review after the January comp.'),
  (7,  2, 'Strong guard retention. Work on passing pressure.'),
  (11, 3, 'New in December — check in on cardio and goals.'),
  (27, 4, 'Great focus in kids class. Parents asked about competition.')) n(midx, aidx, body)
join seed_people p on p.idx = n.midx
join seed_people a on a.idx = n.aidx;

-- ---------------------------------------------------------------------------
-- 3) Weekly schedule: Dec 1, 2026 – Jan 31, 2027 (one row per class meeting)
-- ---------------------------------------------------------------------------
create temporary table seed_template (
  dow int, title text, start_time text, end_time text, coach_idx int,
  gi_type text, level text, audience text, capacity int, is_open_mat boolean, descr text
) on commit drop;

insert into seed_template values
  -- Mon–Fri (1–5)
  (1, 'Fundamentals (Gi)',   '06:00', '07:00', 3, 'gi',    'adult_bjj', 'adults', 24, false, 'Core techniques and positional sparring. Great for beginners.'),
  (3, 'Fundamentals (Gi)',   '06:00', '07:00', 3, 'gi',    'adult_bjj', 'adults', 24, false, 'Core techniques and positional sparring. Great for beginners.'),
  (5, 'Fundamentals (Gi)',   '06:00', '07:00', 3, 'gi',    'adult_bjj', 'adults', 24, false, 'Core techniques and positional sparring. Great for beginners.'),
  (2, 'Lunch No-Gi',         '12:00', '13:00', 2, 'no_gi', 'adult_bjj', 'adults', 20, false, 'Technique and rolling on your lunch break.'),
  (4, 'Lunch No-Gi',         '12:00', '13:00', 2, 'no_gi', 'adult_bjj', 'adults', 20, false, 'Technique and rolling on your lunch break.'),
  (1, 'Kids Jiu Jitsu (6–12)','17:00', '17:50', 4, 'gi',    'youth_bjj', 'kids',   20, false, 'Fun, safe, and structured. Games, technique and character.'),
  (3, 'Kids Jiu Jitsu (6–12)','17:00', '17:50', 4, 'gi',    'youth_bjj', 'kids',   20, false, 'Fun, safe, and structured. Games, technique and character.'),
  (2, 'Little Grapplers (4–5)','16:15','16:50', 4, 'gi',    'pee_wee_bjj','kids',  12, false, 'Movement, balance and listening skills for our youngest.'),
  (4, 'Little Grapplers (4–5)','16:15','16:50', 4, 'gi',    'pee_wee_bjj','kids',  12, false, 'Movement, balance and listening skills for our youngest.'),
  (1, 'All Levels Gi',       '18:00', '19:15', 1, 'gi',    'adult_bjj', 'adults', 30, false, 'Technique, drilling and live rounds.'),
  (2, 'All Levels Gi',       '18:00', '19:15', 1, 'gi',    'adult_bjj', 'adults', 30, false, 'Technique, drilling and live rounds.'),
  (3, 'All Levels No-Gi',    '18:00', '19:15', 2, 'no_gi', 'adult_bjj', 'adults', 30, false, 'Leg locks, wrestling-ups and live rounds.'),
  (4, 'All Levels Gi',       '18:00', '19:15', 1, 'gi',    'adult_bjj', 'adults', 30, false, 'Technique, drilling and live rounds.'),
  (5, 'All Levels No-Gi',    '18:00', '19:15', 2, 'no_gi', 'adult_bjj', 'adults', 30, false, 'Leg locks, wrestling-ups and live rounds.'),
  (2, 'Women''s Jiu Jitsu',  '19:30', '20:30', 2, 'gi_no_gi','womens_bjj','adults', 16, false, 'Women-only class. All levels welcome.'),
  (4, 'Competition Training','19:30', '20:45', 1, 'gi_no_gi','adult_bjj','adults',  16, false, 'Hard rounds and game planning for the comp team.'),
  -- Saturday (6)
  (6, 'Kids Jiu Jitsu (6–12)','09:00', '09:50', 4, 'gi',   'youth_bjj', 'kids',   20, false, 'Saturday kids class.'),
  (6, 'Open Mat',            '10:00', '12:00', 1, 'gi_no_gi','open_mat', 'all',    40, true,  'Roll, drill, ask questions. Gi or No-Gi.');

insert into public.coach_classes (
  title, description, date, start_time, end_time, instructor_id, instructor_name,
  gi_type, level, audience, capacity, status, is_open_mat, recurrence, academy_id, location_id
)
select t.title, t.descr, d::date, t.start_time, t.end_time, c.id, c.full_name,
       t.gi_type, t.level, t.audience, t.capacity,
       case when d::date < current_date then 'completed' else 'scheduled' end,
       t.is_open_mat, 'weekly', 'acad-209-jiu-jitsu', 'loc-209-modesto'
from generate_series(date '2026-12-01', date '2027-01-31', interval '1 day') d
join seed_template t on t.dow = extract(isodow from d)::int
join seed_people c on c.idx = t.coach_idx
-- Gym closed Christmas Day and New Year's Day
where d::date not in (date '2026-12-25', date '2027-01-01');

-- ---------------------------------------------------------------------------
-- 4) Attendance for past classes, reservations for the next 7 days
-- ---------------------------------------------------------------------------
insert into public.attendance (class_id, member_id, member_name, member_email, status, checked_in_at, is_first_visit)
select cc.id, p.id, p.full_name, u.email,
       case when (abs(hashtext(cc.id::text || p.id::text)) % 17) = 0 then 'late' else 'present' end,
       (cc.date + cc.start_time::time - interval '5 minutes') at time zone 'America/Los_Angeles',
       false
from public.coach_classes cc
join seed_people p
  on (cc.audience = 'kids') = p.is_kid
 and p.idx > 1
join auth.users u on u.id = p.id
where cc.academy_id = 'acad-209-jiu-jitsu'
  and cc.date < current_date
  and (abs(hashtext(cc.id::text || p.id::text)) % 100) <
      case when cc.audience = 'kids' then 55 when cc.is_open_mat then 30 else 28 end;

-- A couple of first-time visitors
insert into public.attendance (class_id, member_name, member_email, status, checked_in_at, is_first_visit)
select cc.id, v.name, null, 'visitor',
       (cc.date + cc.start_time::time) at time zone 'America/Los_Angeles', true
from (select id, date, start_time, row_number() over (order by date desc) rn
      from public.coach_classes
      where academy_id = 'acad-209-jiu-jitsu' and date < current_date and title like 'All Levels%') cc
join (values (1, 'Sam Carter (trial)'), (4, 'Riley Moore (trial)'), (9, 'Jess Park (trial)')) v(rn, name)
  on v.rn = cc.rn;

insert into public.attendance (class_id, member_id, member_name, member_email, status)
select cc.id, p.id, p.full_name, u.email, 'reserved'
from public.coach_classes cc
join seed_people p on (cc.audience = 'kids') = p.is_kid and p.idx > 1
join auth.users u on u.id = p.id
where cc.academy_id = 'acad-209-jiu-jitsu'
  and cc.date between current_date and current_date + 7
  and (abs(hashtext(cc.id::text || p.id::text)) % 100) < 25;

-- Roll counts up onto the classes
update public.coach_classes cc set
  checked_in_count = coalesce(a.present, 0),
  reserved_count = coalesce(a.reserved, 0),
  first_time_visitor_count = coalesce(a.visitors, 0)
from (
  select class_id,
         count(*) filter (where status in ('present', 'late', 'visitor')) present,
         count(*) filter (where status = 'reserved') reserved,
         count(*) filter (where is_first_visit) visitors
  from public.attendance group by class_id
) a
where a.class_id = cc.id and cc.academy_id = 'acad-209-jiu-jitsu';

-- ---------------------------------------------------------------------------
-- 5) Announcements
-- ---------------------------------------------------------------------------
insert into public.announcements (title, body, category, audience, status, author_id, author_name,
                                  academy_id, published_at, push_enabled)
select a.title, a.body, a.category, a.audience, a.status, h.id, h.full_name, 'acad-209-jiu-jitsu',
       case when a.status = 'published' then timezone('utc', now()) - (a.days_ago || ' days')::interval end,
       a.push
from (values
  ('Holiday schedule', 'We are closed Dec 25 and Jan 1. Saturday open mat runs as normal both weekends. Happy holidays, team!', 'schedule', 'all', 'published', 6, true),
  ('Belt promotion night — Jan 23', 'Promotions after the 6pm class on Friday Jan 23. Family and friends welcome.', 'promotion', 'all', 'published', 2, true),
  ('Kids comp team tryouts', 'Kids interested in competing: tryouts during Saturday kids class on Jan 10. Ask Coach Ana for details.', 'competition', 'kids', 'published', 1, false),
  ('New mats coming in February', 'We are replacing the main mat area the first week of February. Details to follow.', 'facility', 'all', 'draft', 0, false)
) a(title, body, category, audience, status, days_ago, push)
join seed_people h on h.idx = 1;

-- ---------------------------------------------------------------------------
-- 6) Platform side: plan, onboarding, branding, support
-- ---------------------------------------------------------------------------
insert into public.academy_subscriptions (academy_id, plan_id, status, billing_interval,
                                          trial_starts_at, trial_ends_at, mrr_cents)
values ('acad-209-jiu-jitsu', 'professional', 'trial', 'monthly',
        timezone('utc', now()) - interval '9 days', timezone('utc', now()) + interval '21 days', 9900);

insert into public.academy_onboarding (academy_id, status, percent_complete, recommended_next_action, activated_at)
values ('acad-209-jiu-jitsu', 'live', 100, 'Convert trial to paid before it ends.', timezone('utc', now()) - interval '7 days');

insert into public.academy_onboarding_milestones (academy_id, milestone_key, label, completed, completed_at)
select 'acad-209-jiu-jitsu', m.key, m.label, true, timezone('utc', now()) - (m.d || ' days')::interval
from (values ('account_created', 'Account created', 9), ('branding', 'Branding set', 8),
             ('staff_invited', 'Coaches invited', 8), ('schedule_ready', 'Schedule published', 7),
             ('students_invited', 'Members invited', 7), ('first_checkin', 'First check-in', 6)) m(key, label, d)
on conflict (academy_id, milestone_key) do nothing;

insert into public.academy_branding (academy_id, workflow_status, display_name, location_display_text,
                                     primary_color, secondary_color, accent_color, published_at)
values ('acad-209-jiu-jitsu', 'published', '209 Jiu Jitsu', 'Modesto, CA',
        '#0B0B0B', '#F5F1E8', '#C8102E', timezone('utc', now()) - interval '8 days');

insert into public.academy_support_cases (academy_id, status, priority, subject)
values ('acad-209-jiu-jitsu', 'open', 'medium', 'Sample case: help importing members from our old system'),
       ('acad-209-jiu-jitsu', 'resolved', 'low', 'Sample case: how do I print the join code sign?');

-- ---------------------------------------------------------------------------
-- Summary
-- ---------------------------------------------------------------------------
select
  (select count(*) from public.academy_memberships where academy_id = 'acad-209-jiu-jitsu') as memberships,
  (select count(*) from public.coach_classes where academy_id = 'acad-209-jiu-jitsu') as classes,
  (select count(*) from public.attendance a join public.coach_classes c on c.id = a.class_id
     where c.academy_id = 'acad-209-jiu-jitsu') as attendance_rows,
  (select join_code from public.academies where id = 'acad-209-jiu-jitsu') as join_code,
  (select count(*) from public.academy_memberships m join auth.users u on u.id = m.user_id
     where m.academy_id = 'acad-209-jiu-jitsu' and m.role = 'owner') as owners;

commit;
