-- Run this in Supabase Dashboard → SQL Editor
-- Safe to run multiple times (uses IF NOT EXISTS / ON CONFLICT DO NOTHING)

-- ─── subscriptions table ─────────────────────────────────────────────────────
create table if not exists public.subscriptions (
  id            uuid primary key default gen_random_uuid(),
  creator_id    uuid not null references public.profiles(id) on delete cascade,
  subscriber_id uuid not null references public.profiles(id) on delete cascade,
  monthly_rate  numeric(10,2) not null default 0,
  active        boolean not null default true,
  started_at    timestamptz not null default now(),
  next_billing_date timestamptz,
  created_at    timestamptz not null default now(),
  unique (creator_id, subscriber_id)
);

alter table public.subscriptions enable row level security;

create policy "Users can view their own subscriptions"
  on public.subscriptions for select
  using (auth.uid() = subscriber_id or auth.uid() = creator_id);

create policy "Service role manages subscriptions"
  on public.subscriptions for all
  using (true) with check (true);

-- ─── bookings table additions ─────────────────────────────────────────────────
-- Add confirmed_by_creator / confirmed_by_booker if missing
alter table public.bookings
  add column if not exists confirmed_by_creator boolean not null default false,
  add column if not exists confirmed_by_booker  boolean not null default false,
  add column if not exists booker_confirmed     boolean not null default false,
  add column if not exists creator_confirmed    boolean not null default false;

-- ─── profiles additions ───────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists ig_handle    text,
  add column if not exists dm_rate      numeric(10,2),
  add column if not exists video_rate   numeric(10,2),
  add column if not exists available_now boolean not null default false;

-- ─── RLS policies (ensure they exist) ────────────────────────────────────────
-- profiles: users can read all, update own
do $$ begin
  if not exists (
    select 1 from pg_policies where tablename = 'profiles' and policyname = 'Profiles are publicly readable'
  ) then
    create policy "Profiles are publicly readable"
      on public.profiles for select using (true);
  end if;
end $$;

do $$ begin
  if not exists (
    select 1 from pg_policies where tablename = 'profiles' and policyname = 'Users can update own profile'
  ) then
    create policy "Users can update own profile"
      on public.profiles for update using (auth.uid() = id);
  end if;
end $$;

-- ─── Creator onboarding additions ────────────────────────────────────────────
-- rates: JSONB array of { amount, unit, label } stored on the profile
alter table public.profiles
  add column if not exists rates jsonb default null;

-- setup_complete: true once the creator has finished (or skipped) onboarding
alter table public.creator_listings
  add column if not exists setup_complete boolean not null default false;
