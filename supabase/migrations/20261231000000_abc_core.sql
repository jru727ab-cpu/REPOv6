create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null unique check (char_length(handle) between 3 and 30),
  created_at timestamptz not null default now()
);

create or replace function public.create_abc_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_handle text;
begin
  requested_handle := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'handle'), ''),
    'pilot-' || substr(new.id::text, 1, 8)
  );
  insert into public.profiles (id, handle)
  values (new.id, left(requested_handle, 30))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_abc_user_created on auth.users;
create trigger on_abc_user_created
  after insert on auth.users
  for each row execute function public.create_abc_profile();

create or replace function public.valid_agent_roster(roster jsonb)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when jsonb_typeof(roster) is distinct from 'array' then false
    when jsonb_array_length(roster) <> 7 then false
    else not exists (
      select 1
      from jsonb_array_elements(roster) as item(agent)
      where jsonb_typeof(agent) is distinct from 'object'
        or jsonb_typeof(agent -> 'name') is distinct from 'string'
        or char_length(agent ->> 'name') not between 1 and 32
        or jsonb_typeof(agent -> 'discipline') is distinct from 'string'
        or char_length(agent ->> 'discipline') not between 1 and 60
    )
  end;
$$;

create table if not exists public.agent_rosters (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  formation_name text not null default 'Wisdom circle'
    check (char_length(formation_name) between 1 and 32),
  agents jsonb not null
    check (public.valid_agent_roster(agents)),
  updated_at timestamptz not null default now()
);

create or replace function public.touch_agent_roster()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists touch_agent_roster_updated_at on public.agent_rosters;
create trigger touch_agent_roster_updated_at
  before update on public.agent_rosters
  for each row execute function public.touch_agent_roster();

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  opponent_id uuid references public.profiles (id) on delete set null,
  sport text not null check (sport in (
    'strategy', 'boxing', 'drag-racing', 'nascar', 'bowling',
    'sniper-bullseye', 'rock-paper-scissors'
  )),
  team_size smallint not null check (team_size between 1 and 7),
  visibility text not null default 'public' check (visibility = 'public'),
  status text not null default 'open' check (status in ('open', 'paired')),
  created_at timestamptz not null default now(),
  check (opponent_id is null or opponent_id <> host_id),
  check ((status = 'open' and opponent_id is null) or (status = 'paired' and opponent_id is not null))
);

create index if not exists matches_open_created_at_idx
  on public.matches (created_at desc)
  where status = 'open' and visibility = 'public';

alter table public.profiles enable row level security;
alter table public.agent_rosters enable row level security;
alter table public.matches enable row level security;

drop policy if exists "Profiles expose handles only" on public.profiles;
create policy "Profiles expose handles only"
  on public.profiles for select
  to anon, authenticated
  using (true);

drop policy if exists "Players read their own lineup" on public.agent_rosters;
create policy "Players read their own lineup"
  on public.agent_rosters for select
  to authenticated
  using (profile_id = (select auth.uid()));

drop policy if exists "Players create their own lineup" on public.agent_rosters;
create policy "Players create their own lineup"
  on public.agent_rosters for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

drop policy if exists "Players update their own lineup" on public.agent_rosters;
create policy "Players update their own lineup"
  on public.agent_rosters for update
  to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

drop policy if exists "Anyone can discover open public matches" on public.matches;
create policy "Anyone can discover open public matches"
  on public.matches for select
  to anon, authenticated
  using (
    (visibility = 'public' and status = 'open')
    or host_id = (select auth.uid())
    or opponent_id = (select auth.uid())
  );

drop policy if exists "Players publish their own open matches" on public.matches;
create policy "Players publish their own open matches"
  on public.matches for insert
  to authenticated
  with check (
    host_id = (select auth.uid())
    and opponent_id is null
    and status = 'open'
    and visibility = 'public'
  );

create or replace function public.accept_match(target_match uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  accepted_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to accept a challenge.';
  end if;

  update public.matches
  set opponent_id = auth.uid(), status = 'paired'
  where id = target_match
    and host_id <> auth.uid()
    and status = 'open'
    and visibility = 'public'
  returning id into accepted_id;

  if accepted_id is null then
    raise exception 'This challenge is no longer open.';
  end if;

  return accepted_id;
end;
$$;

revoke all on function public.accept_match(uuid) from public, anon;
grant execute on function public.accept_match(uuid) to authenticated;

grant select (id, handle) on public.profiles to anon, authenticated;
grant select, insert, update on public.agent_rosters to authenticated;
grant select on public.matches to anon, authenticated;
grant insert on public.matches to authenticated;

alter table public.matches replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'matches'
  ) then
    alter publication supabase_realtime add table public.matches;
  end if;
end
$$;
