-- Squabble Squasher: avatars (run once in Supabase SQL editor)
alter table public.profiles add column if not exists avatar text check (avatar is null or char_length(avatar) <= 32);
