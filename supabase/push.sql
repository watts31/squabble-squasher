-- Squabble Squasher: push notifications.
-- Run AFTER schema.sql, households.sql and safety.sql. Safe to run more than once; keeps all data.

-- Lets the database call the "push" Edge Function in the background.
create extension if not exists pg_net;

-- Private settings: a secret the trigger uses to prove it's really the database calling,
-- plus the notification keys the function creates for itself. No one can read this from the app.
create table if not exists public.push_config (
  key   text primary key,
  value text not null
);
alter table public.push_config enable row level security;   -- no policies = app can't read it
revoke all on public.push_config from anon, authenticated;
insert into public.push_config (key, value) values ('hook_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

-- Which phones want notifications, per signed-in person
create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  member     uuid not null references public.profiles(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "push: own" on public.push_subscriptions;
create policy "push: own" on public.push_subscriptions for select to authenticated using (member = auth.uid());
grant select on public.push_subscriptions to authenticated;

-- Save or remove this phone (a shared phone moves to whoever signed in last)
create or replace function public.save_push(endpoint text, p256dh text, auth text) returns void
language sql security definer set search_path = public as $$
  insert into public.push_subscriptions (endpoint, member, p256dh, auth)
  values (save_push.endpoint, auth.uid(), save_push.p256dh, save_push.auth)
  on conflict (endpoint) do update set member = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth;
$$;
create or replace function public.drop_push(endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where push_subscriptions.endpoint = drop_push.endpoint and member = auth.uid();
$$;
grant execute on function public.save_push(text, text, text) to authenticated;
grant execute on function public.drop_push(text) to authenticated;

-- When a case changes, tell the function (signatures stripped to keep it small)
create or replace function public.notify_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select value into s from public.push_config where key = 'hook_secret';
  perform net.http_post(
    url     := 'https://mxzqkzpdifbrydwbianm.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', s),
    body    := jsonb_build_object(
      'record', jsonb_build_object('id', new.id, 'rivalry', new.rivalry, 'household', new.household,
                                   'data', new.data - 'sig' - 'caseSig'),
      'old_record', case when tg_op = 'UPDATE' then jsonb_build_object('data', old.data - 'sig' - 'caseSig') else null end)
  );
  return new;
exception when others then
  return new;   -- never let a notification problem block the game
end $$;
drop trigger if exists squabbles_push on public.squabbles;
create trigger squabbles_push after insert or update on public.squabbles
  for each row execute function public.notify_push();

-- The Edge Function signs in as service_role: let it read settings, subscriptions and case info.
grant all on public.push_config to service_role;
grant all on public.push_subscriptions to service_role;
grant select on public.profiles, public.rivalries, public.households, public.squabbles to service_role;
