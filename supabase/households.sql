-- Squabble Squasher: households (family / roommate groups) + group cases.
-- Run AFTER schema.sql. Safe to run on a database that already has rivalries and squabbles; it keeps them.

create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 30),
  owner       uuid not null references public.profiles(id) on delete cascade,
  invite_code text unique,
  created_at  timestamptz not null default now()
);

create table if not exists public.household_members (
  household uuid not null references public.households(id) on delete cascade,
  member    uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household, member)
);

-- squabbles can now belong to a rivalry (1 v 1) or a household (group case)
alter table public.squabbles add column if not exists household uuid references public.households(id) on delete cascade;
alter table public.squabbles alter column rivalry drop not null;
alter table public.squabbles drop constraint if exists squabbles_scope;
alter table public.squabbles add constraint squabbles_scope check (rivalry is not null or household is not null);
create index if not exists squabbles_household_idx on public.squabbles (household, updated_at desc);

alter table public.households enable row level security;
alter table public.household_members enable row level security;

create or replace function public.is_member(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members where household = h and member = auth.uid())
$$;
grant execute on function public.is_member(uuid) to authenticated;

drop policy if exists "households: members read" on public.households;
create policy "households: members read" on public.households for select to authenticated
  using (owner = auth.uid() or public.is_member(id));
drop policy if exists "households: create own" on public.households;
create policy "households: create own" on public.households for insert to authenticated
  with check (owner = auth.uid());
drop policy if exists "households: owner updates" on public.households;
create policy "households: owner updates" on public.households for update to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

drop policy if exists "members: read same household" on public.household_members;
create policy "members: read same household" on public.household_members for select to authenticated
  using (public.is_member(household));
drop policy if exists "members: owner adds self" on public.household_members;
create policy "members: owner adds self" on public.household_members for insert to authenticated
  with check (member = auth.uid() and exists (select 1 from public.households h where h.id = household and h.owner = auth.uid()));
drop policy if exists "members: leave" on public.household_members;
create policy "members: leave" on public.household_members for delete to authenticated
  using (member = auth.uid());

-- profiles: also visible to people in the same household
drop policy if exists "profiles: self and rivals" on public.profiles;
create policy "profiles: self and rivals" on public.profiles for select to authenticated
  using (id = auth.uid()
    or exists (select 1 from public.rivalries r
               where (r.player_a = auth.uid() and r.player_b = profiles.id)
                  or (r.player_b = auth.uid() and r.player_a = profiles.id))
    or exists (select 1 from public.household_members m1 join public.household_members m2 on m1.household = m2.household
               where m1.member = auth.uid() and m2.member = profiles.id));

-- squabbles: household members can see and play group cases
drop policy if exists "squabbles: household members" on public.squabbles;
create policy "squabbles: household members" on public.squabbles for all to authenticated
  using (household is not null and public.is_member(household))
  with check (household is not null and public.is_member(household));

grant select, insert, update on public.households to authenticated;
grant select, insert, delete on public.household_members to authenticated;

-- invite info (shown before joining)
create or replace function public.house_invite_info(code text) returns text
language sql security definer set search_path = public as $$
  select h.name || '|' || p.name from public.households h join public.profiles p on p.id = h.owner where h.invite_code = code
$$;
grant execute on function public.house_invite_info(text) to anon, authenticated;

-- join a household by invite code (invite stays valid so the whole family can use it)
create or replace function public.join_household(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare hid uuid; n int;
begin
  select id into hid from public.households where invite_code = code;
  if hid is null then raise exception 'That household invite is not valid anymore.'; end if;
  select count(*) into n from public.household_members where household = hid;
  if n >= 8 then raise exception 'That household is full (8 members max).'; end if;
  insert into public.household_members (household, member) values (hid, auth.uid()) on conflict do nothing;
  return hid;
end $$;
grant execute on function public.join_household(text) to authenticated;

-- start (or reopen) a one-on-one rivalry with someone in your household, no invite needed
create or replace function public.challenge_member(other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if other = auth.uid() then raise exception 'You cannot challenge yourself.'; end if;
  if not exists (select 1 from public.household_members m1 join public.household_members m2 on m1.household = m2.household
                 where m1.member = auth.uid() and m2.member = other) then
    raise exception 'You can only challenge people in your household.';
  end if;
  select id into rid from public.rivalries
   where (player_a = auth.uid() and player_b = other) or (player_a = other and player_b = auth.uid()) limit 1;
  if rid is null then
    insert into public.rivalries (player_a, player_b) values (auth.uid(), other) returning id into rid;
  end if;
  return rid;
end $$;
grant execute on function public.challenge_member(uuid) to authenticated;

do $$ begin
  begin alter publication supabase_realtime add table public.households; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.household_members; exception when duplicate_object then null; end;
end $$;
