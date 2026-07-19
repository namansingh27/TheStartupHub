-- ============================================================================
-- StartupHub — Auth + Freemium schema
-- Run this in the Supabase SQL editor (Dashboard → SQL Editor → New query).
-- ============================================================================

create table if not exists profiles (
  id                  uuid references auth.users(id) on delete cascade primary key,
  email               text,
  full_name           text,
  avatar_url          text,
  plan                text default 'free',
  ai_match_uses       integer default 0,
  cover_letter_uses   integer default 0,
  contact_finder_uses integer default 0,
  find_contact_uses   integer default 0,
  uses_reset_at       timestamptz default now(),
  created_at          timestamptz default now()
);

-- Auto-create a profile row whenever a new auth user signs up.
--
-- IMPORTANT: `set search_path = ''` + fully-qualified `public.profiles` is
-- required. SECURITY DEFINER functions run with a restricted search path, so an
-- unqualified table name fails with "Database error saving new user" and the
-- whole signup is rolled back. The EXCEPTION block guarantees a profile hiccup
-- can never block authentication.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
exception when others then
  raise warning 'handle_new_user failed for %: %', new.id, sqlerrm;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Row Level Security ---------------------------------------------------------
alter table profiles enable row level security;

drop policy if exists "Users can view own profile" on profiles;
create policy "Users can view own profile"
  on profiles for select
  using (auth.uid() = id);

-- NOTE: the update policy below lets a user edit their own profile row. Usage
-- counters and the `plan` column are only ever written by the server (via the
-- service-role key in the API routes), so keep sensitive mutations server-side.
-- The WITH CHECK clause stops a client from reassigning a row to another user.
drop policy if exists "Users can update own profile" on profiles;
create policy "Users can update own profile"
  on profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ============================================================================
-- GOOGLE OAUTH SETUP
-- To enable Google OAuth:
--   1. Go to Supabase Dashboard → Authentication → Providers
--   2. Enable the Google provider
--   3. Add your Google OAuth client ID + secret
--   4. Add redirect URL: https://startuphub-rho.vercel.app/auth/callback
--      (and http://localhost:3000/auth/callback for local development)
-- ============================================================================
