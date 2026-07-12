-- CLASS 2: Server-side self-exclusion for the discover deck RPC
-- Run this as the database owner once to add auth.uid() exclusion to get_weighted_creators.
-- The client already filters self on every result path; this is the server-side guard.
--
-- IMPORTANT: Do NOT run this in production without verifying the current function
-- definition. Use `\df+ get_weighted_creators` in psql to inspect first.
-- This script uses CREATE OR REPLACE so it is safe to re-run.

-- Step 1: view current definition before replacing (comment out in prod, keep for review)
-- SELECT pg_get_functiondef(oid) FROM pg_proc WHERE proname = 'get_weighted_creators';

-- Step 2: add WHERE profile_id <> auth.uid() exclusion.
-- Replace the body below with the actual function body from Step 1,
-- adding the self-exclusion clause to the main creator query.
--
-- Pattern to add inside the main SELECT:
--   AND cl.profile_id <> auth.uid()
--
-- Example (adapt to match actual function body):
/*
CREATE OR REPLACE FUNCTION get_weighted_creators()
RETURNS TABLE (
  -- ... existing return columns ...
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    cl.id,
    cl.profile_id,
    -- ... other columns ...
  FROM creator_listings cl
  JOIN profiles p ON p.id = cl.profile_id
  WHERE cl.visible = true
    AND cl.profile_id <> auth.uid()   -- <-- ADD THIS LINE
    -- ... other existing WHERE clauses ...
  ORDER BY
    -- ... existing ORDER BY ...
  ;
END;
$$;
*/

-- Step 3: verify the exclusion works after deploy:
-- SELECT * FROM get_weighted_creators() WHERE profile_id = auth.uid();
-- Should return 0 rows.

-- CLIENT-SIDE GAPS FIXED IN CODE (no SQL needed):
-- 1. browse/page.tsx: fetchCreators now filters out user.id client-side
-- 2. available/page.tsx: fetchAvailable now filters out user.id client-side
-- 3. discover/page.tsx: cache hydration key corrected (cx_discover_cache_v2_v2 → cx_discover_cache_v2)
--    and self-exclusion added to hydrated creators array
