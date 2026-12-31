-- A teen's name, photo and belt stay between them and their coaches: they no
-- longer come up when other members look for a training partner.
create or replace function public.member_list_gym_partners(p_academy_id text, p_query text)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  belt text,
  stripes smallint
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_query text := lower(btrim(coalesce(p_query, '')));
begin
  if auth.uid() is null or not public.is_academy_member(p_academy_id) then
    raise exception 'You can only find partners at your own gym.' using errcode = '42501';
  end if;

  -- Treat the search text literally (no LIKE wildcards) and keep it short.
  v_query := left(v_query, 60);
  v_query := replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_');

  return query
  select
    p.user_id,
    p.display_name,
    p.avatar_url,
    p.belt,
    p.stripes
  from (
    select
      m.user_id,
      nullif(btrim(coalesce(
        u.raw_user_meta_data ->> 'full_name',
        u.raw_user_meta_data ->> 'name'
      )), '')::text as display_name,
      nullif(btrim(u.raw_user_meta_data ->> 'avatar_url'), '')::text as avatar_url,
      coalesce(d.belt, 'white')::text as belt,
      coalesce(d.stripes, 0)::smallint as stripes
    from public.academy_memberships m
    join auth.users u on u.id = m.user_id
    left join public.member_development d
      on d.member_id = m.user_id and d.academy_id = p_academy_id
    left join public.member_settings s on s.user_id = m.user_id
    where m.academy_id = p_academy_id
      and m.status = 'active'
      and m.user_id <> auth.uid()
      and coalesce(s.partner_discoverable, true)
      -- Teens are never suggested to other members.
      and coalesce(u.raw_user_meta_data ->> 'age_group', '') <> 'teen'
  ) p
  where p.display_name is not null
    and (v_query = '' or lower(p.display_name) like '%' || v_query || '%' escape '\')
  order by
    case when lower(p.display_name) like v_query || '%' escape '\' then 0 else 1 end,
    p.display_name
  limit 20;
end;
$$;
revoke all on function public.member_list_gym_partners(text, text) from public, anon;
grant execute on function public.member_list_gym_partners(text, text) to authenticated;
