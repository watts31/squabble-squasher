-- Squabble Squasher database: accounts + rivalries.
-- Paste into Supabase: SQL Editor -> New query -> Run.
-- NOTE: this replaces the earlier testing tables (rooms/squabbles) and deletes their data.

drop table if exists public.squabbles cascade;
drop table if exists public.rooms cascade;
drop table if exists public.rivalries cascade;
drop table if exists public.profiles cascade;

-- One profile per signed-in user
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 24),
  created_at timestamptz not null default now()
);

-- A head-to-head between two people (player_b is empty until the invite is accepted)
create table public.rivalries (
  id          uuid primary key default gen_random_uuid(),
  player_a    uuid not null references public.profiles(id) on delete cascade,
  player_b    uuid references public.profiles(id) on delete cascade,
  invite_code text unique,
  appeals     jsonb not null default '{}'::jsonb,   -- { userId: { m: 'YYYY-MM', used: n } }
  settings    jsonb not null default '{}'::jsonb,   -- per-rivalry settings (coming soon)
  created_at  timestamptz not null default now()
);

create table public.squabbles (
  id         uuid primary key default gen_random_uuid(),
  rivalry    uuid not null references public.rivalries(id) on delete cascade,
  data       jsonb not null,
  status     text not null default 'contract',
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index squabbles_rivalry_idx on public.squabbles (rivalry, updated_at desc);

alter table public.profiles  enable row level security;
alter table public.rivalries enable row level security;
alter table public.squabbles enable row level security;

-- Profiles: see yourself and your rivals; edit only yourself
create policy "profiles: self and rivals" on public.profiles for select to authenticated
  using (id = auth.uid() or exists (
    select 1 from public.rivalries r
    where (r.player_a = auth.uid() and r.player_b = profiles.id)
       or (r.player_b = auth.uid() and r.player_a = profiles.id)));
create policy "profiles: insert self" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles: update self" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Rivalries: only the two players
create policy "rivalries: players read" on public.rivalries for select to authenticated
  using (auth.uid() in (player_a, player_b));
create policy "rivalries: create own" on public.rivalries for insert to authenticated
  with check (player_a = auth.uid() and player_b is null);
create policy "rivalries: players update" on public.rivalries for update to authenticated
  using (auth.uid() in (player_a, player_b)) with check (auth.uid() in (player_a, player_b));
create policy "rivalries: creator cancels open invite" on public.rivalries for delete to authenticated
  using (player_a = auth.uid() and player_b is null);

-- Squabbles: only the two players in that rivalry
create policy "squabbles: players" on public.squabbles for all to authenticated
  using (exists (select 1 from public.rivalries r where r.id = squabbles.rivalry and auth.uid() in (r.player_a, r.player_b)))
  with check (exists (select 1 from public.rivalries r where r.id = squabbles.rivalry and auth.uid() in (r.player_a, r.player_b) and r.player_b is not null));

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.rivalries to authenticated;
grant select, insert, update on public.squabbles to authenticated;

-- Create a profile automatically when someone signs up
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)), 24))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Who sent this invite? (shown before the invitee signs in)
create or replace function public.invite_info(code text) returns text
language sql security definer set search_path = public as $$
  select p.name from public.rivalries r join public.profiles p on p.id = r.player_a
  where r.invite_code = code and r.player_b is null
$$;
grant execute on function public.invite_info(text) to anon, authenticated;

-- Accept an invite: join the rivalry as player_b
create or replace function public.accept_invite(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; a uuid;
begin
  select id, player_a into rid, a from public.rivalries
   where invite_code = code and player_b is null for update;
  if rid is null then raise exception 'That invite was already used or cancelled.'; end if;
  if a = auth.uid() then raise exception 'That is your own invite. Send it to someone else!'; end if;
  if exists (select 1 from public.rivalries where player_b is not null and
             ((player_a = a and player_b = auth.uid()) or (player_a = auth.uid() and player_b = a))) then
    raise exception 'You two already have a rivalry going.';
  end if;
  update public.rivalries set player_b = auth.uid(), invite_code = null where id = rid;
  return rid;
end $$;
grant execute on function public.accept_invite(text) to authenticated;

-- Live updates between phones
alter publication supabase_realtime add table public.rivalries, public.squabbles;
