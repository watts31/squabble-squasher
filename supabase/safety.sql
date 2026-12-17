-- Squabble Squasher: report + block.
-- Run AFTER schema.sql and households.sql. Safe to run more than once; keeps all data.

-- 1) Blocking a rivalry -------------------------------------------------------
alter table public.rivalries add column if not exists blocked_by uuid references public.profiles(id) on delete set null;

-- Only you can block as yourself, and only the person who blocked can unblock.
create or replace function public.guard_block() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.blocked_by is distinct from old.blocked_by then
    if old.blocked_by is not null and old.blocked_by <> auth.uid() then
      raise exception 'Only the person who blocked this rivalry can unblock it.';
    end if;
    if new.blocked_by is not null and new.blocked_by <> auth.uid() then
      raise exception 'You can only block as yourself.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists rivalries_guard_block on public.rivalries;
create trigger rivalries_guard_block before update on public.rivalries
  for each row execute function public.guard_block();

-- A blocked rivalry is frozen: cases stay readable, but nothing new can be sent or played.
drop policy if exists "squabbles: players" on public.squabbles;
create policy "squabbles: players" on public.squabbles for all to authenticated
  using (exists (select 1 from public.rivalries r where r.id = squabbles.rivalry and auth.uid() in (r.player_a, r.player_b)))
  with check (exists (select 1 from public.rivalries r where r.id = squabbles.rivalry and auth.uid() in (r.player_a, r.player_b)
                      and r.player_b is not null and r.blocked_by is null));

-- 2) Reports -------------------------------------------------------------------
-- Review these in Supabase: Table Editor -> reports.
create table if not exists public.reports (
  id         uuid primary key default gen_random_uuid(),
  reporter   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  reported   uuid references public.profiles(id) on delete set null,
  squabble   uuid references public.squabbles(id) on delete set null,
  reason     text not null check (char_length(reason) between 1 and 40),
  note       text check (note is null or char_length(note) <= 500),
  snapshot   jsonb,            -- copy of the case as it was when reported
  status     text not null default 'new',
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
drop policy if exists "reports: file own" on public.reports;
create policy "reports: file own" on public.reports for insert to authenticated
  with check (reporter = auth.uid());
drop policy if exists "reports: see own" on public.reports;
create policy "reports: see own" on public.reports for select to authenticated
  using (reporter = auth.uid());
grant select, insert on public.reports to authenticated;
