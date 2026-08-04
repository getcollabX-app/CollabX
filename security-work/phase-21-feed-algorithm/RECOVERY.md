# Phase 21: feed algorithm fix

## What changed
`get_reel_feed` (the RPC that serves `/feed`) seeded its ordering tiebreak
from `date_trunc('day', now())` — identical for a given user for an entire
calendar day — with `created_at desc` as the dominant sort key ahead of it.
Result: two fetches seconds apart produced the same top-N reels in the same
order almost every time. Reported as "I change tabs and return to the same
list of videos and the same video I was on."

Replaced the per-day seed + strict recency sort with a per-row `random()`
(computed once per call, reused consistently for both the LIMIT cutoff and
the final display order) plus a recency **bucket** (last 7 days vs older)
instead of a strict `created_at desc`. Reels within the last week now
shuffle among themselves on every fetch; older reels form a second, also
shuffled, fallback bucket.

Verified live: two consecutive `get_reel_feed` calls as the same test user
now return different orderings (previously identical).

## Rollback
Apply `rollback.sql` via the same Management API query endpoint used to
apply `forward.sql`:

```
curl -X POST "https://api.supabase.com/v1/projects/izzqanluvhgtgrpotsmj/database/query" \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  --data-binary @- <<'EOF'
{"query": "<paste rollback.sql contents here>"}
EOF
```

`rollback.sql` is the exact live function definition as captured via
`pg_get_functiondef` before this change — restores byte-for-byte.

## Client-side changes (same commit)
`src/app/(app)/feed/page.tsx`:
- Added a `caughtUp` state driven by the RPC's existing `using_seen_fallback`
  field, and an end-of-feed card shown after the last reel ("You're all
  caught up" / "That's everything for now" depending on that flag), with a
  manual refresh button.
- The `allCreatorIds`/client-scored fallback code further down in the same
  file is dead (the function always returns before reaching it — already
  labeled "Legacy scored feed retained temporarily for rollback reference"
  in a pre-existing comment). A jitter term was added there too in case it's
  ever reactivated, but it has no effect on production traffic today; the
  real fix is entirely server-side above.
