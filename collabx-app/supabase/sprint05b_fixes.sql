-- sprint05b_fixes.sql
-- Run AFTER sprint05_fixes.sql has been applied.
-- Adds 'token_purchase' to the purchases.type CHECK constraint.
--
-- Root cause: the webhook (src/app/api/webhooks/stripe/route.ts:94) inserts
-- type='token_purchase' via service role. Service role bypasses RLS but NOT
-- CHECK constraints, so the insert silently failed against the original
-- ('booking','boost_credits','content_access') constraint and also against
-- the sprint05_fixes.sql update (which added 'likes_access','tip',
-- 'messaging_credits' but omitted 'token_purchase').
--
-- Verify current constraint before running:
--   SELECT conname, pg_get_constraintdef(oid)
--   FROM pg_constraint
--   WHERE conrelid = 'public.purchases'::regclass AND contype = 'c';

alter table public.purchases
  drop constraint if exists purchases_type_check;

alter table public.purchases
  add constraint purchases_type_check
  check (type in (
    'booking',
    'boost_credits',
    'content_access',
    'likes_access',
    'token_purchase',
    'tip',
    'messaging_credits'
  ));
