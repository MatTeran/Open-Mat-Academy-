-- The project's first gym still carried the old product name. Only names
-- change: ids stay, so classes, members and history are untouched.
update public.organizations
set name = 'My Gi Demo Gym',
    slug = case when slug = 'open-mat-academy' then 'my-gi-demo-gym' else slug end,
    updated_at = now()
where id = 'org-open-mat' and name ilike 'open mat%';

update public.academies
set name = 'My Gi Demo Gym',
    slug = case when slug in ('open-mat-academy', 'open-mat') then 'my-gi-demo-gym' else slug end,
    updated_at = now()
where id = 'academy-open-mat' and name ilike 'open mat%';

update public.locations
set name = regexp_replace(name, '^open mat academy', 'My Gi Demo Gym', 'i'),
    updated_at = now()
where academy_id = 'academy-open-mat' and name ilike 'open mat academy%';

update public.academy_branding
set display_name = 'My Gi Demo Gym'
where academy_id = 'academy-open-mat' and display_name ilike 'open mat academy%';
