-- Removes the 209 Jiu Jitsu sample gym and every sample person.
begin;
delete from public.attendance where class_id in (select id from public.coach_classes where academy_id = 'acad-209-jiu-jitsu');
delete from public.coach_classes where academy_id = 'acad-209-jiu-jitsu';
delete from public.announcements where academy_id = 'acad-209-jiu-jitsu';
delete from public.member_development where academy_id = 'acad-209-jiu-jitsu';
delete from public.promotion_history where academy_id = 'acad-209-jiu-jitsu';
delete from public.coach_notes where academy_id = 'acad-209-jiu-jitsu';
delete from public.academy_roles where academy_id = 'acad-209-jiu-jitsu';
delete from public.academies where id = 'acad-209-jiu-jitsu';
delete from public.organizations where id = 'org-209-jiu-jitsu';
delete from auth.users where email like '%@sample.209jiujitsu.invalid';
commit;
