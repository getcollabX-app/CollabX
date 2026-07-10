-- create_match_rpc.sql
-- Run in Supabase Dashboard → SQL Editor
-- Safe to re-run (CREATE OR REPLACE + idempotent inserts)
--
-- Replaces the two-step client flow (insert swipe_likes, call /api/roster/match)
-- with a single SECURITY DEFINER function that runs as the function owner,
-- bypassing the RLS policies that fire when the caller's JWT is expired.
--
-- Why SECURITY DEFINER:
--   roster INSERT policy: WITH CHECK (auth.uid() = fan_id)
--   When auth.uid() returns null (expired JWT), the INSERT fails with an
--   RLS violation even though the service-role API route would succeed.
--   This function runs as owner (postgres / supabase_admin) and bypasses
--   those checks while still validating mutual consent in-function.

-- ─── pg_policies snapshot for roster (untracked table — paper trail) ──────────
--
-- Captured 2026-07-09. Run to verify:
--   SELECT policyname, cmd, qual, with_check
--   FROM pg_policies WHERE tablename = 'roster' AND schemaname = 'public';
--
-- policyname                 | cmd    | qual                        | with_check
-- ---------------------------+--------+-----------------------------+---------------------------
-- "Fans see own roster"      | SELECT | (auth.uid() = fan_id)       | —
-- "Fans insert own roster"   | INSERT | —                           | (auth.uid() = fan_id)
-- "Fans update own roster"   | UPDATE | (auth.uid() = fan_id)       | —
-- "Fans delete own roster"   | DELETE | (auth.uid() = fan_id)       | —
--
-- roster table columns (from roster_migration.sql):
--   id               uuid        PK default gen_random_uuid()
--   fan_id           uuid        NOT NULL references profiles(id) ON DELETE CASCADE
--   creator_id       uuid        NOT NULL references profiles(id) ON DELETE CASCADE
--   status           text        NOT NULL check (status in ('trial','subscribed','expired'))
--   trial_started_at timestamptz NULL
--   subscribed_at    timestamptz NULL
--   expires_at       timestamptz NULL  ← was NOT NULL; PREREQUISITE ALTER below drops that constraint
--   created_at       timestamptz NOT NULL default now()
--   UNIQUE (fan_id, creator_id)

-- ─── PREREQUISITE (run once before or alongside the function below) ───────────
-- expires_at was NOT NULL with a 3-day default. Matches are permanent so NULL
-- means "no expiry". Run this ALTER before the first execution of create_match:
--
--   ALTER TABLE public.roster ALTER COLUMN expires_at DROP NOT NULL;
--
-- The DEFAULT (now() + interval '3 days') is left in place; subscription flows
-- that set expires_at explicitly are unaffected. Only new match-created rows
-- will carry NULL.

-- ─── SECURITY DEFINER function ────────────────────────────────────────────────

create or replace function public.create_match(other_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me      uuid        := auth.uid();
  now_ts  timestamptz := now();
begin
  -- Caller must be authenticated
  if me is null then
    raise exception 'not authenticated';
  end if;

  -- Prevent self-match
  if me = other_id then
    raise exception 'self-match not allowed';
  end if;

  -- Verify mutual likes exist in both directions
  if not exists (
    select 1 from swipe_likes
    where swiper_id = me and swiped_id = other_id
  ) or not exists (
    select 1 from swipe_likes
    where swiper_id = other_id and swiped_id = me
  ) then
    raise exception 'no mutual like';
  end if;

  -- Create the match row (canonical ordering: lesser uuid in profile_a)
  insert into matches (profile_a, profile_b)
    values (least(me, other_id), greatest(me, other_id))
    on conflict do nothing;

  -- Bilateral roster rows — expires_at NULL = permanent (match-granted access)
  insert into roster (fan_id, creator_id, status, trial_started_at, expires_at)
    values (me, other_id, 'trial', now_ts, null)
    on conflict (fan_id, creator_id) do nothing;

  insert into roster (fan_id, creator_id, status, trial_started_at, expires_at)
    values (other_id, me, 'trial', now_ts, null)
    on conflict (fan_id, creator_id) do nothing;
end;
$$;

grant execute on function public.create_match(uuid) to authenticated;

-- ─── REPAIR QUERY (manual run only — do NOT execute as part of migration) ─────
--
-- Finds existing matches where one or both roster directions are missing and
-- emits INSERT statements to heal them.  Run the SELECT first to preview the
-- gap, then run the INSERT block.
--
-- Step 1 — preview missing roster rows:
/*
select
  m.id                          as match_id,
  m.profile_a,
  m.profile_b,
  (r_ab.fan_id is null)         as missing_a_to_b,
  (r_ba.fan_id is null)         as missing_b_to_a
from matches m
left join roster r_ab on r_ab.fan_id = m.profile_a and r_ab.creator_id = m.profile_b
left join roster r_ba on r_ba.fan_id = m.profile_b and r_ba.creator_id = m.profile_a
where r_ab.fan_id is null
   or r_ba.fan_id is null
order by m.created_at;
*/

-- Step 2 — insert the missing roster rows (safe to re-run; on conflict do nothing):
/*
insert into roster (fan_id, creator_id, status, trial_started_at, expires_at)
select
  m.profile_a,
  m.profile_b,
  'trial',
  coalesce(r_existing.trial_started_at, m.created_at),
  null
from matches m
left join roster r_ab      on r_ab.fan_id = m.profile_a and r_ab.creator_id = m.profile_b
left join roster r_existing on r_existing.fan_id = m.profile_b and r_existing.creator_id = m.profile_a
where r_ab.fan_id is null
on conflict (fan_id, creator_id) do nothing;

insert into roster (fan_id, creator_id, status, trial_started_at, expires_at)
select
  m.profile_b,
  m.profile_a,
  'trial',
  coalesce(r_existing.trial_started_at, m.created_at),
  null
from matches m
left join roster r_ba      on r_ba.fan_id = m.profile_b and r_ba.creator_id = m.profile_a
left join roster r_existing on r_existing.fan_id = m.profile_a and r_existing.creator_id = m.profile_b
where r_ba.fan_id is null
on conflict (fan_id, creator_id) do nothing;
*/
