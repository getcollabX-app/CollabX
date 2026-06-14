-- Run in Supabase Dashboard → SQL Editor
-- Safe to re-run (uses IF NOT EXISTS / ALTER ... ADD COLUMN IF NOT EXISTS)

-- ─── roster table ─────────────────────────────────────────────────────────────
create table if not exists public.roster (
  id               uuid        primary key default gen_random_uuid(),
  fan_id           uuid        not null references public.profiles(id) on delete cascade,
  creator_id       uuid        not null references public.profiles(id) on delete cascade,
  status           text        not null check (status in ('trial', 'subscribed', 'expired')),
  trial_started_at timestamptz null,
  subscribed_at    timestamptz null,
  expires_at       timestamptz not null default (now() + interval '3 days'),
  created_at       timestamptz not null default now(),
  unique (fan_id, creator_id)
);

alter table public.roster enable row level security;

create policy "Fans see own roster"
  on public.roster for select
  using (auth.uid() = fan_id);

create policy "Fans insert own roster"
  on public.roster for insert
  with check (auth.uid() = fan_id);

create policy "Fans update own roster"
  on public.roster for update
  using (auth.uid() = fan_id);

create policy "Fans delete own roster"
  on public.roster for delete
  using (auth.uid() = fan_id);

-- ─── creator_listings: add roster columns ─────────────────────────────────────
alter table public.creator_listings
  add column if not exists roster_price numeric(10,2) null,
  add column if not exists roster_perks text null;
