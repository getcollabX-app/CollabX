-- Run in Supabase Dashboard → SQL Editor
-- Safe to re-run (uses IF NOT EXISTS / ALTER ... ADD COLUMN IF NOT EXISTS)

-- ─── purchases table ──────────────────────────────────────────────────────────
create table if not exists public.purchases (
  id                uuid        primary key default gen_random_uuid(),
  user_id           uuid        not null references public.profiles(id) on delete cascade,
  type              text        not null check (type in ('booking', 'boost_credits', 'content_access')),
  reference_id      uuid        null,
  amount_cents      int         not null,
  quantity          int         null,
  stripe_session_id text        null,
  status            text        not null default 'pending'
                                check (status in ('pending', 'completed', 'failed')),
  created_at        timestamptz not null default now()
);

alter table public.purchases enable row level security;

create policy "Users can view own purchases"
  on public.purchases for select
  using (auth.uid() = user_id);

create policy "Service role manages purchases"
  on public.purchases for all
  using (true) with check (true);

-- ─── bookings: add payment_status column ─────────────────────────────────────
alter table public.bookings
  add column if not exists payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'paid'));

-- ─── content_access table ─────────────────────────────────────────────────────
create table if not exists public.content_access (
  user_id    uuid        not null references public.profiles(id) on delete cascade,
  creator_id uuid        not null references public.profiles(id) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (user_id, creator_id)
);

alter table public.content_access enable row level security;

create policy "Users can view own access"
  on public.content_access for select
  using (auth.uid() = user_id);

create policy "Service role manages content_access"
  on public.content_access for all
  using (true) with check (true);
