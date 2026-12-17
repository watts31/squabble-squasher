-- Squabble Squasher database setup. Paste into Supabase: SQL Editor -> New query -> Run.

create table if not exists public.rooms (
  code       text primary key check (char_length(code) = 6),
  players    jsonb not null default '{}'::jsonb,   -- { playerId: { name } }
  appeals    jsonb not null default '{}'::jsonb,   -- { playerId: { m: 'YYYY-MM', used: n } }
  created_at timestamptz not null default now()
);

create table if not exists public.squabbles (
  id         uuid primary key default gen_random_uuid(),
  room       text not null references public.rooms(code) on delete cascade,
  data       jsonb not null,                       -- contract terms, signatures, rounds, verdict
  status     text not null default 'contract',
  version    integer not null default 1,           -- optimistic locking between the two phones
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists squabbles_room_idx on public.squabbles (room, updated_at desc);

alter table public.rooms enable row level security;
alter table public.squabbles enable row level security;

-- TESTING PHASE: there are no accounts yet, so anyone with the app's anon key can
-- read and write. Room codes are the only thing keeping rooms apart. Replace these
-- policies when accounts are added.
create policy "rooms open while testing" on public.rooms
  for all to anon using (true) with check (true);
create policy "squabbles open while testing" on public.squabbles
  for all to anon using (true) with check (true);

grant select, insert, update on public.rooms, public.squabbles to anon;

-- Live updates between phones
alter publication supabase_realtime add table public.rooms, public.squabbles;
