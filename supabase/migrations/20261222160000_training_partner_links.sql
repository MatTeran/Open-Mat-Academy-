-- Training partners: let members link a logged roll to a real gym-mate.
--
-- * member_settings.partner_discoverable (default true) is the member's own
--   "Let training partners find me" switch.
-- * member_list_gym_partners() returns only id, display name, avatar url,
--   belt and stripes for active, discoverable members of the caller's own
--   academy. Never email, never anything from training logs, never the caller.
-- Training logs themselves stay on the member's device; nothing here reads them.

-- ---------------------------------------------------------------------------
-- 1) Per-account member settings (one row per user; missing row = defaults)
-- ---------------------------------------------------------------------------
create table if not exists public.member_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  partner_discoverable boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.member_settings
  add column if not exists partner_discoverable boolean not null default true;

alter table public.member_settings enable row level security;

drop policy if exists "Members read own settings" on public.member_settings;
create policy "Members read own settings"
  on public.member_settings for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Members add own settings" on public.member_settings;
create policy "Members add own settings"
  on public.member_settings for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Members edit own settings" on public.member_settings;
create policy "Members edit own settings"
  on public.member_settings for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.member_settings from anon;
grant select, insert, update on public.member_settings to authenticated;

-- Small helper so the app can flip the switch in one call.
create or replace function public.member_set_partner_discoverable(p_value boolean)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.' using errcode = '42501';
  end if;
  insert into public.member_settings (user_id, partner_discoverable, updated_at)
  values (auth.uid(), coalesce(p_value, true), timezone('utc', now()))
  on conflict (user_id) do update
    set partner_discoverable = excluded.partner_discoverable,
        updated_at = excluded.updated_at;
  return coalesce(p_value, true);
end;
$$;

revoke all on function public.member_set_partner_discoverable(boolean) from public;
grant execute on function public.member_set_partner_discoverable(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Gym-mate search for the "Training Partners" field
-- ---------------------------------------------------------------------------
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
  ) p
  where p.display_name is not null
    and (v_query = '' or lower(p.display_name) like '%' || v_query || '%' escape '\')
  order by
    case when lower(p.display_name) like v_query || '%' escape '\' then 0 else 1 end,
    p.display_name
  limit 20;
end;
$$;

revoke all on function public.member_list_gym_partners(text, text) from public;
revoke all on function public.member_list_gym_partners(text, text) from anon;
grant execute on function public.member_list_gym_partners(text, text) to authenticated;

comment on function public.member_list_gym_partners(text, text) is
  'Training partner suggestions: name, photo, belt and stripes of active, discoverable members of the caller''s own academy (caller excluded, max 20).';
