-- sprint05_fixes.sql
-- Run in Supabase Dashboard → SQL Editor
-- NOT idempotent — run once

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. PURCHASES: Widen the purchases.type CHECK constraint
-- ─────────────────────────────────────────────────────────────────────────────
--
-- Current constraint (supabase/stripe_migration.sql:8):
--
--   type text not null check (type in ('booking', 'boost_credits', 'content_access'))
--
-- PostgreSQL auto-names an inline unnamed CHECK as {table}_{column}_check:
--
--   constraint name: purchases_type_check
--
-- Verify before running:
--   SELECT conname, pg_get_constraintdef(oid)
--   FROM pg_constraint
--   WHERE conrelid = 'public.purchases'::regclass AND contype = 'c';
--
-- /api/checkout (src/app/api/checkout/route.ts:5-8) already uses the
-- service-role client (SUPABASE_SERVICE_ROLE_KEY) — no code change needed.
-- No INSERT policy exists on purchases and none is being added —
-- the service-role client bypasses RLS entirely; all purchase inserts
-- are server-authoritative via the API route.
--
-- Newly allowed:
--   'likes_access'       ← fixes likes/page.tsx:281 → "Failed to create purchase record"
--   'tip'                ← planned
--   'messaging_credits'  ← planned (avoids a repeat migration)

alter table public.purchases
  drop constraint if exists purchases_type_check;

alter table public.purchases
  add constraint purchases_type_check
  check (type in (
    'booking',
    'boost_credits',
    'content_access',
    'likes_access',
    'tip',
    'messaging_credits'
  ));


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. MESSAGES: Replace INSERT and SELECT RLS policies
-- ─────────────────────────────────────────────────────────────────────────────
--
-- Exact policy names from pg_policies output:

-- Drop existing INSERT policies
drop policy if exists "Participants send messages"  on public.messages;
drop policy if exists "Users can insert messages"   on public.messages;

-- New INSERT: sender_id must be auth.uid() AND caller must be a participant.
-- Closes the hole where any authenticated user could insert into a conversation
-- by supplying a known conversation_id with an arbitrary sender_id.
create policy "Participants send messages"
  on public.messages
  for insert
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.participant_1 = auth.uid() or c.participant_2 = auth.uid())
    )
  );

-- Drop existing SELECT policies
drop policy if exists "Conversation participants read messages" on public.messages;
drop policy if exists "Participants can read messages"         on public.messages;

-- New SELECT: membership in the conversation (same logic as INSERT).
create policy "Conversation participants read messages"
  on public.messages
  for select
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.participant_1 = auth.uid() or c.participant_2 = auth.uid())
    )
  );

-- Conversations policies are correct as-is — not touched.


-- ─────────────────────────────────────────────────────────────────────────────
-- 3a. DIAGNOSTIC: Find duplicate conversations between the same participant pair
-- ─────────────────────────────────────────────────────────────────────────────
-- Run manually in the SQL Editor when investigating vanishing messages.
-- Returns all pairs that have more than one conversation row (either ordering).

/*
select
  least(c.participant_1, c.participant_2)       as user_a,
  greatest(c.participant_1, c.participant_2)    as user_b,
  count(*)                                      as conversation_count,
  array_agg(c.id         order by c.created_at) as conversation_ids,
  array_agg(c.created_at order by c.created_at) as created_ats
from public.conversations c
group by
  least(c.participant_1, c.participant_2),
  greatest(c.participant_1, c.participant_2)
having count(*) > 1
order by conversation_count desc;
*/


-- ─────────────────────────────────────────────────────────────────────────────
-- 3c. CLEANUP: Merge duplicates — repoint messages to oldest row, delete newer
-- ─────────────────────────────────────────────────────────────────────────────
-- Run ONLY after confirming duplicates with the diagnostic above.
-- Keeps the oldest conversation row per pair (by created_at).
-- Run Step 1 first to preview what will change before committing Steps 2 and 3.

/*

-- Step 1 (dry run): preview what will be merged
with dupes as (
  select
    least(participant_1, participant_2)      as user_a,
    greatest(participant_1, participant_2)   as user_b,
    min(created_at)                          as keep_created_at
  from public.conversations
  group by user_a, user_b
  having count(*) > 1
),
keeper as (
  select c.id as keep_id, d.user_a, d.user_b
  from public.conversations c
  join dupes d
    on  least(c.participant_1, c.participant_2)    = d.user_a
    and greatest(c.participant_1, c.participant_2) = d.user_b
    and c.created_at = d.keep_created_at
)
select
  k.keep_id,
  c.id as duplicate_id,
  (select count(*) from public.messages m where m.conversation_id = c.id) as messages_to_reparent
from keeper k
join public.conversations c
  on  least(c.participant_1, c.participant_2)    = k.user_a
  and greatest(c.participant_1, c.participant_2) = k.user_b
  and c.id <> k.keep_id;

-- Step 2: repoint messages from duplicate rows to the keeper row
with dupes as (
  select
    least(participant_1, participant_2)      as user_a,
    greatest(participant_1, participant_2)   as user_b,
    min(created_at)                          as keep_created_at
  from public.conversations
  group by user_a, user_b
  having count(*) > 1
),
keeper as (
  select c.id as keep_id, d.user_a, d.user_b
  from public.conversations c
  join dupes d
    on  least(c.participant_1, c.participant_2)    = d.user_a
    and greatest(c.participant_1, c.participant_2) = d.user_b
    and c.created_at = d.keep_created_at
)
update public.messages m
set conversation_id = k.keep_id
from public.conversations c
join keeper k
  on  least(c.participant_1, c.participant_2)    = k.user_a
  and greatest(c.participant_1, c.participant_2) = k.user_b
  and c.id <> k.keep_id
where m.conversation_id = c.id;

-- Step 3: delete the now-empty duplicate conversation rows
with dupes as (
  select
    least(participant_1, participant_2)      as user_a,
    greatest(participant_1, participant_2)   as user_b,
    min(created_at)                          as keep_created_at
  from public.conversations
  group by user_a, user_b
  having count(*) > 1
),
keeper as (
  select c.id as keep_id, d.user_a, d.user_b
  from public.conversations c
  join dupes d
    on  least(c.participant_1, c.participant_2)    = d.user_a
    and greatest(c.participant_1, c.participant_2) = d.user_b
    and c.created_at = d.keep_created_at
)
delete from public.conversations c
using keeper k
where least(c.participant_1, c.participant_2)    = k.user_a
  and greatest(c.participant_1, c.participant_2) = k.user_b
  and c.id <> k.keep_id;

*/
