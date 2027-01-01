-- Emails that save a gym owner from checking the app:
--   joined   someone got in with the gym's code or an invite
--   waiting  someone needs a coach to let them in
-- And one for us, not the gym:
--   stuck    someone made an account (or tried to) and has no gym an hour later
--
-- Every two minutes the database gives each unsent notice a one-time key and
-- hands the key to the My Gi website, which trades it for the details and sends
-- the email. So no password is shared between the two.

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('joined', 'waiting', 'stuck')),
  user_id uuid not null references auth.users (id) on delete cascade,
  academy_id text references public.academies (id) on delete cascade,
  key_hash text,
  tries integer not null default 0,
  tried_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique nulls not distinct (kind, user_id, academy_id)
);
create index if not exists notices_unsent_idx on public.notices (created_at) where sent_at is null;
alter table public.notices enable row level security;
revoke all on public.notices from anon, authenticated;

-- A problem here must never stop someone from joining a gym.
create or replace function public.note_new_member()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_kind text;
begin
  if new.role = 'member' then
    if new.status = 'pending' and (tg_op = 'INSERT' or old.status <> 'pending') then
      v_kind := 'waiting';
    elsif new.status = 'active' and new.joined_via in ('code', 'invite') and new.approved_by is null
          and (tg_op = 'INSERT' or old.status <> 'active') then
      v_kind := 'joined';
    end if;
  end if;
  if v_kind is not null
     and (select count(*) from public.notices n
          where n.academy_id = new.academy_id and n.created_at > now() - interval '1 day') < 40 then
    insert into public.notices (kind, user_id, academy_id)
    values (v_kind, new.user_id, new.academy_id)
    on conflict do nothing;
  end if;
  return new;
exception when others then
  raise warning 'notice not saved: %', sqlerrm;
  return new;
end;
$$;
drop trigger if exists note_new_member on public.academy_memberships;
create trigger note_new_member
  after insert or update of status on public.academy_memberships
  for each row execute function public.note_new_member();

create or replace function public.send_notices()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid;
  v_key text;
  v_sent integer := 0;
begin
  -- Adults only: we don't write to teens who signed up by themselves.
  -- Coaches and owners sign up on the website, so they're left out too.
  insert into public.notices (kind, user_id)
  select 'stuck', u.id from auth.users u
  where u.created_at between now() - interval '1 day' and now() - interval '1 hour'
    and u.raw_user_meta_data ->> 'age_group' = 'adult'
    and not exists (select 1 from public.academy_memberships m where m.user_id = u.id)
  order by u.created_at limit 20
  on conflict do nothing;

  for v_id in
    select n.id from public.notices n
    where n.sent_at is null and n.tries < 8 and n.created_at > now() - interval '2 days'
      and (n.tried_at is null or n.tried_at < now() - n.tries * interval '4 minutes')
    order by n.created_at limit 20
    for update skip locked
  loop
    v_key := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    update public.notices n set key_hash = public.token_fingerprint(v_key), tries = n.tries + 1, tried_at = now()
    where n.id = v_id;
    if to_regnamespace('net') is not null then
      execute 'select net.http_post(url := $1, body := $2, timeout_milliseconds := 15000)'
        using 'https://coach.my-gi.app/api/notices', jsonb_build_object('key', v_key);
    end if;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;

-- The website trades a key for one email's details, once. Nothing comes back
-- when it's no longer true (they were let in, or found a gym).
create or replace function public.claim_notice(p_key text)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v public.notices%rowtype;
  v_status text;
begin
  if length(coalesce(p_key, '')) <> 64 then
    return null;
  end if;
  update public.notices n set sent_at = now()
  where n.key_hash = public.token_fingerprint(p_key) and n.sent_at is null
  returning * into v;
  if not found then
    return null;
  end if;
  select m.status into v_status from public.academy_memberships m
  where m.user_id = v.user_id and (v.academy_id is null or m.academy_id = v.academy_id)
  limit 1;
  if (v.kind = 'stuck' and v_status is not null)
     or (v.kind = 'waiting' and v_status is distinct from 'pending')
     or (v.kind = 'joined' and v_status is distinct from 'active') then
    return null;
  end if;
  return (
    select json_build_object(
      'kind', v.kind,
      'name', coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), 'Someone'),
      'teen', coalesce(u.raw_user_meta_data ->> 'age_group' = 'teen', false),
      -- Only we get an address to write to, and only for someone who's stuck.
      'email', case when v.kind = 'stuck' then u.email end,
      'finished', u.email_confirmed_at is not null,
      'gym', a.name,
      'to', case when v.kind = 'stuck' then '[]'::json else coalesce((
        select json_agg(distinct o.email) from public.academy_memberships m join auth.users o on o.id = m.user_id
        where m.academy_id = v.academy_id and m.role = 'owner' and m.status = 'active' and o.email is not null
      ), '[]'::json) end
    )
    from auth.users u left join public.academies a on a.id = v.academy_id
    where u.id = v.user_id
  );
end;
$$;

-- The email didn't go out: try again later.
create or replace function public.release_notice(p_key text)
returns void
language sql volatile security definer set search_path = public
as $$
  update public.notices n set sent_at = null
  where length(coalesce(p_key, '')) = 64 and n.key_hash = public.token_fingerprint(p_key)
    and n.sent_at > now() - interval '10 minutes';
$$;

revoke all on function public.note_new_member() from public, anon, authenticated;
revoke all on function public.send_notices() from public, anon, authenticated;
revoke all on function public.claim_notice(text) from public;
revoke all on function public.release_notice(text) from public;
grant execute on function public.claim_notice(text) to anon, authenticated;
grant execute on function public.release_notice(text) to anon, authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('send-notices', '*/2 * * * *', 'select public.send_notices()');
  end if;
exception when others then
  raise notice 'Could not schedule the notice emails: %', sqlerrm;
end $$;
