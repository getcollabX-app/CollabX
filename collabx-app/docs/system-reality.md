# system-reality.md

Full-system read — CollabX codebase at commit `90b4799`.  
Rule: code is described as written. No "should" or "presumably."

---

## SECTION 0 — GROUND TRUTH

### Baseline commit

```
commit 90b4799
fix: managed channel registry — nothing outlives a client rebuild
```

`git diff --stat 90b4799 HEAD` produces no output. HEAD is `90b4799`. No commits ahead of origin/main.

### Uncommitted changes

Working tree is clean. `git status` shows:
- `M public/sw.js` (modified, staged — this is the current content; the baseline is what is committed)
- ` M supabase/admin_migration.sql` (unstaged modification)
- `?? scripts/test-accounts.txt` (untracked)
- `?? testAccounts/` (untracked directory)

`public/sw.js` and `supabase/admin_migration.sql` have uncommitted changes. No source files under `src/` are modified.

### SW cache version

`public/sw.js` line 1: `const CACHE_NAME = 'collabx-v5'`

### Build marker

`src/app/layout.tsx` inline script: `console.log('BUILD e8bb836-check');`

---

## SECTION 1 — LIFECYCLE SPINE

### 1.1 layout.tsx — provider tree and SW registration

**File:** `src/app/layout.tsx` (110 lines)

`<html lang="en" className="dark">` — dark class is default.

Blocking inline `<script>` in `<head>`:
```js
try {
  if (localStorage.getItem('cx-dark') === '0') {
    document.documentElement.classList.remove('dark');
  }
} catch(e) {}
```
Dark mode is on unless user explicitly set `cx-dark = '0'`. Removing `.dark` is the only action — there is no light-mode add.

`<body>` provider order inside `<AuthProvider>`:
1. `<DesktopGate />`
2. `<UpdateBanner />`
3. `<UpdateToast />`
4. `<VersionCheck />`
5. `<SideNav />`
6. `<div className="main-content">{children}</div>`
7. `<BottomNav />`
8. `<BFCacheHandler />`
9. `<PWAInstallPrompt />`

`<Analytics />` (Vercel) is outside `<AuthProvider>`, directly in `<body>`.

**SW registration** (`<Script id="sw-register" strategy="afterInteractive">`):

```
navigator.serviceWorker.register('/sw.js')
  → reg.addEventListener('updatefound')
    → newWorker.addEventListener('statechange')
      → if (newWorker.state === 'installed' && navigator.serviceWorker.controller)
          window.dispatchEvent(new CustomEvent('sw-update-available'))
```

`controllerchange` listener:
- Guards on `previousController` (set at script init) — if no previous controller, return.
- Guards on `refreshing` flag.
- If not guarded: `refreshing = true; window.location.reload()`

`visibilitychange` listener:
- Only fires when `visibilityState === 'visible'`
- Checks `Date.now() - lastUpdateCheck < 60000` — returns if checked within last 60s
- Else: `lastUpdateCheck = now; swRegistration.update()`

There is no RebuildBoundary in layout. No `SW_UPDATED` message handler in layout (the SW posts `SW_UPDATED` on activate; nothing in layout listens for it — UpdateBanner/UpdateToast components handle this separately).

---

### 1.2 public/sw.js

**File:** `public/sw.js` (146 lines). `CACHE_NAME = 'collabx-v5'`

**PRECACHE:** `['/manifest.json', '/icon-192.png', '/icon-512.png']`

**install:** `caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting())`

**activate:**
1. `caches.keys()` → delete all caches where key ≠ CACHE_NAME
2. `clients.claim()`
3. `clients.matchAll({ includeUncontrolled: true })` → `client.postMessage({ type: 'SW_UPDATED' })` to every client

**fetch rules** (evaluated in order; first match exits with `return`):

| # | Condition | Strategy |
|---|-----------|----------|
| 1 | `request.method !== 'GET' \|\| url.origin !== self.location.origin` | `return` — no respondWith, browser handles |
| 2 | `request.mode === 'navigate'` | network-first; on success: `caches.open(CACHE_NAME).then(c => c.put(...))` clone; on failure: `caches.match(request) \|\| caches.match('/')` |
| 3 | `url.pathname.startsWith('/api/')` | network-only; on failure: 503 JSON `{ error: 'offline' }` |
| 4 | `url.pathname.startsWith('/_next/static/')` | cache-first; fetch+cache on miss |
| 5 | pathname in NEVER_CACHE_PREFIXES | pure network; on failure: 503 HTML "Offline — please check your connection." |
| 6 | everything else | network-first + cache fallback; 503 HTML if both fail |

**NEVER_CACHE_PREFIXES:**
`['/discover', '/feed', '/bookings', '/chat', '/profile', '/me/', '/admin', '/creator/setup', '/signin', '/signup', '/credits', '/roster', '/dashboard']`

Note: prefix `/bookings` matches `/bookings` but not `/me/bookings` — that is matched by `/me/`.

**push handler:**
```js
self.registration.showNotification(data.title || 'CollabX', {
  body: data.body || '',
  icon: '/icons/icon-192.png',
  badge: '/icons/icon-192.png',
  data: { url: data.url || '/' },
})
```
Icon path is `/icons/icon-192.png`. PRECACHE has `/icon-192.png` (no `icons/` subdirectory). If the push arrives offline, the icon fetch will fail (not precached).

**notificationclick:** `event.notification.close()` + `clients.openWindow(event.notification.data?.url || '/')`

**message:** `if (e.data?.type === 'SKIP_WAITING') self.skipWaiting()`

---

### 1.3 AuthContext — end to end

**File:** `src/context/AuthContext.tsx` (read in prior session; key behavior documented here)

**Loading initialization (lazy):** Checks `localStorage.getItem('cx_auth_profile')`. If `p?.profile && p?.userId` exist, `loading` initializes to `false`. Otherwise `true`.

**INITIAL_SESSION path:**
- If session expires in <60s: refresh
- If cache hit → `setLoading(false)` + background `fetchProfile()`
- If cache miss → await `fetchProfile()` then `setLoading(false)`

**Visibility / rebuild refs:**
- `hiddenAtRef` — timestamp of last hide event
- `accumulatedHiddenMs` — running sum of hidden intervals since last rebuild; resets only on rebuild
- `isRecovering` — prevents re-entrant recovery
- `evidenceWindowEnd` — 15s window after `cx-return { rebuilt: false }` during which a query timeout triggers evidence rebuild
- `evidenceRebuildDone` — prevents multiple evidence rebuilds per window

**handleVisibilityChange:**
- `hidden` → set `hiddenAtRef = Date.now()`
- `visible` → compute `interval = Date.now() - hiddenAtRef`; `accumulatedHiddenMs += interval`; if `isRecovering` return; set `isRecovering = true`; call `doRecovery()` async (not awaited in handler)

**doRecovery():**
1. `withTimeout(supabase.auth.getSession(), 2000)`
2. Refresh if session expires in <60s
3. If `accumulatedHiddenMs > 30000`: `didRebuild = true; accumulatedHiddenMs = 0; rebuildClient(); subscribeToAuthRef.current()`
4. `finally`: `isRecovering = false`; dispatch `CustomEvent('cx-return', { detail: { rebuilt: didRebuild } })`
5. If `!didRebuild`: `evidenceWindowEnd = Date.now() + 15000; evidenceRebuildDone = false`

**handleQueryTimeout:** Called on `cx-query-timeout` event. If `Date.now() > evidenceWindowEnd || evidenceRebuildDone` → return. Else: `evidenceRebuildDone = true; doEvidenceRebuild()`

**doEvidenceRebuild:** `accumulatedHiddenMs = 0; rebuildClient(); subscribeToAuthRef.current(); dispatch cx-return { rebuilt: true }`

`window.addEventListener('cx-query-timeout', handleQueryTimeout)` is set up in AuthContext.

---

### 1.4 src/lib/supabase.ts

**makeClient() auth config:** `autoRefreshToken: true`, `persistSession: true`, `detectSessionInUrl: true`, flow `pkce`, `localStorage` storage, `storageKey: 'collabx-auth'`

**makeClient() realtime config:** heartbeat 15s, reconnect exponential up to 10s, timeout 20s

**channelRegistry:** `ManagedEntry[]` where each entry is `{ name, options, configFn, channel }`

**createManagedChannel(name, configFn, options?):**
1. Creates channel on `_client`
2. Stamps `channel.__cx_gen = clientGeneration`
3. Calls `configFn(channel)`
4. Pushes entry to `channelRegistry`
5. Returns `ChannelHandle { unregister(), send() }`

**rebuildClient():**
1. `old = _client; _client = makeClient(); clientGeneration++`
2. For each entry in `channelRegistry`: `try { old.removeChannel(entry.channel) }` (best-effort); create `newCh` on new `_client`; `entry.configFn(newCh)`; `entry.channel = newCh`
3. `setTimeout(() => old.disconnect(), 500)`

**Stable proxy:** `get(_target, prop) { const val = (_client as any)[prop]; return typeof val === 'function' ? val.bind(_client) : val }`

All property accesses on the exported `supabase` object are forwarded to the live `_client` at call time. No consumer needs updating after rebuild.

**Exported helpers:** `isClientHealthy()`, `safeQuery()`, basic CRUD helpers.

---

### 1.5 BFCacheHandler.tsx

**File:** `src/components/BFCacheHandler.tsx`

**Effect 1:** Tracks `cx_max_inner_h` (max seen `window.innerHeight`) in sessionStorage. Clears `cx_bfcache_fallback_guard` on every mount.

**Effect 2 (pageshow):**
- If `event.persisted` (bfcache restore):
  1. Check `sessionStorage.getItem('cx_ext_redirect')` — if set: clear it + `window.location.reload()` (external redirect loop-safe)
  2. Safety-net: if `visibilityState === 'visible'` AND `visualViewport` exists AND `Math.abs(innerHeight - visualViewport.height) === 0` AND `innerHeight < 500` AND `maxH > 500` AND no `cx_bfcache_fallback_guard` → set guard + `window.location.reload()`

The safety-net triggers a reload when the window appears collapsed (inner < 500) after a bfcache restore, but only if the max previously-seen height was > 500 (i.e., it used to be full-height).

---

### 1.6 src/lib/pageData.ts

```ts
export function usePageData<T>(key: string, fetcher: () => Promise<T | null>): PageDataResult<T>
```

**Initialization:**
- `readPageCache(key)` → `localStorage.getItem(key)` → JSON parse → `p?.data`
- `data` state initializes to cached value (or null)
- `status` initializes to `'ready'` if cached, `'loading'` if not

**runFetch (called on mount and on every `cx-return` event):**
1. Increment `versionRef` to invalidate stale runs
2. Up to 2 attempts (i = 0, 1):
   - Attempt 0: await `fetcher()`
   - If `result == null` → stop (fetcher signals "not ready yet")
   - If `isEmpty` (empty array) AND prev state has items → keep prev (do NOT overwrite with empty)
   - Else: `setData(result); setStatus('ready'); writePageCache(key, result)` → return
   - On throw (attempt 0): sleep 2000ms then retry (attempt 1)
   - On throw (attempt 1): exit silently

**cx-return listener:** Any `cx-return` event on `window` triggers `runFetch()`.

**reload():** Calls `runFetch()`.

**writePageCache:** `localStorage.setItem(key, JSON.stringify({ data, savedAt: Date.now() }))`

There is no cache TTL. Cached data is served immediately and refreshed in background on every mount and every `cx-return`.

---

### 1.7 src/lib/qt.ts

```ts
export async function qt<T>(builder: PromiseLike<T>, msOrOp?: number | string, op?: string): Promise<T>
```

Wraps a Supabase query builder in `Promise.race` with a rejection timer.

- Default timeout: 6000ms
- If timer fires first: rejects with `Error('query-timeout:${label}')`
- Label is `msOrOp` if string, or `op` if provided, else `'unknown'`

Callers use: `qt(supabase.from(...).select(...), 3000, 'discover.creators')`

---

### 1.8 src/lib/externalRedirect.ts

```ts
export function goExternal(url: string): void {
  sessionStorage.setItem('cx_ext_redirect', '1')
  window.location.href = url
}
```

Sets `cx_ext_redirect` before navigating away. BFCacheHandler reads this on pageshow to detect bfcache restores after external redirects and forces a reload.

---

### 1.9 src/lib/cardImageUrl.ts

Module-level `_supported: boolean | null = null`.

```ts
export function cardImageUrl(url: string | null | undefined, w = 800, fit = 'scale-down'): string
```

- If `_supported === false` or URL doesn't contain `/storage/v1/object/public/` → return URL as-is
- Else: replace `/storage/v1/object/public/` with `/storage/v1/render/image/public/` + `?width=${w}&quality=75&fit=${fit}`

`probeTransformSupport(sampleUrl)` fires a HEAD request to a rendered URL; sets `_supported` true/false. Probe is once-only (`_supported !== null` → return).

---

## SECTION 2 — EVERY PAGE

### 2.1 Discover — `src/app/(app)/discover/page.tsx`

**Cache key:** `cx_discover_cache_v2`
**Flag:** `TEMP_DISABLE_SEEN_FILTER = false` (seen-creator filter IS active)

**Fetcher** (via `usePageData`):
1. Parallel: `swipe_likes` where `swiper_id = user.id` AND `swipe_type IN ('right','up')` + `get_weighted_creators` RPC via `qt(_, 3000, 'discover.creators')`
2. Fallback to `creator_listings` select if RPC throws
3. Filter out: `rosterIds`, `seenIds`, `blockedIds`, `mySwipedIds`
4. `injectLikers`: every 3 positions, inject a user who swiped right on current user

**Swipe gesture:** Pointer events on DOM via `cardRef`. Horizontal threshold ≥100px → like/pass. Vertical threshold ≥100px (upward) → gift.

**commitSwipe('right'):**
1. Upsert `swipe_likes` (swipe_type: 'right')
2. Mutual check via separate query
3. If mutual: `supabase.rpc('create_match', { other_id: swipedId })` → show match overlay
4. POST `/api/notify/like` with `{ swipedId, swiperId, isMatch, matcherName, swipedName }`

**doGift:**
- `GIFT_TOKENS = 213`
- Decrement fan's `tokens.balance` by 213
- Increment creator's `tokens.balance` by 213
- INSERT `token_transactions`
- Upsert `swipe_likes` (swipe_type: 'up')

**insertRoster:** Tier-based expiry; upsert to `roster`.

No realtime subscriptions on discover page.

---

### 2.2 Feed — `src/app/(app)/feed/page.tsx`

**Cache key:** `cx_feed_cache`

**Token balance source:** `tokens` table `balance` column (NOT `profiles.token_balance`)

**Three always-active managed channels:** `notif-dot`, `token-balance`, `feed-likes`

**Like toggle:** Optimistic UI update, then DB write.

**Tip flow:** 500ms debounce batch commit to DB.

**Video:** HLS.js for `.m3u8` URLs. IntersectionObserver threshold 0.7 for autoplay trigger.

**Upload:** POST `/api/stream/upload` → on success: INSERT to `reels` table with returned `hlsUrl` and `thumbnailUrl`.

**`?tokens=success` param:** Re-fetch balance from `tokens.balance` directly (`.from('tokens').select('balance')`).

---

### 2.3 Chat — `src/app/(app)/chat/page.tsx`

**Component:** `MessagesPage` exported as `ChatPageWrapper` inside `<Suspense>`.
**Cache keys:** `cx_chat_convs`, `cx_chat_roster`

**Conversations fetcher:**
- `qt(supabase.from('conversations').select('*').or(...).order('created_at', { ascending: false }), 'chat.convs')`
- Enrich each conversation with profiles lookup
- Creator also fetches `bookerIds` and `subscriberIds` sets

**Roster/stories fetcher:** `fetchRosterStoriesData()` → roster + active stories + story_views → builds `RosterCreator[]` with `storyState: 'unviewed' | 'viewed' | 'none'`

**Always-active managed channels:**
- `new-conversations` (INSERT to `conversations`)
- `roster-stories` (INSERT to `stories`)

**Per-conversation channel:** `messages:${selectedConv.id}` — created when `selectedConv` is non-null and `!ghostMode`

**Ghost channel:** `ghost:${selectedConv.id}` with broadcast events `ghost_message` and `ghost_end`

**sendMessage():**
- Ghost path: broadcast on ghost channel (not persisted to DB)
- Normal path: INSERT to `messages` → on success: append to state; on error: toast "failed to send"

**retryMessage():** Re-inserts failed message to `messages` table.

**findOrCreateConversation():** Local check → DB double-check (both participant orderings) → INSERT new.

**handleDeleteConversation():** DELETE messages → DELETE conversation → UPDATE `cx_chat_cache` localStorage → clear `selectedConv`.

**Creator inbox tabs:** booked / subscribed / general (based on `bookerIds`/`subscriberIds` sets).

**selectConversation():** 2.2s typing animation before showing messages.

**StoryViewer** rendered when `storyViewerData` is set.

---

### 2.4 Messages — `src/app/(app)/messages/page.tsx`

**Cache key:** `cx_messages_cache` (differs from chat page's `cx_chat_convs`)

**Fetcher:**
- `supabase.from('conversations').select('*').or(...)` → enrich with profiles (`display_name, user_type, avatar_url, lifetime_spend`)
- NO roster/stories row — no story circle at top

**One managed channel per selected conversation:** `messages:${selectedConv.id}` — created on `selectedConv` change.

**Ghost mode:** `ghost:${selectedConv.id}` broadcast channel with `ghost_message` and `ghost_end`.

**sendMessage():**
- Ghost: local append + broadcast
- Normal: INSERT + optimistic swap + POST `/api/notify/message`
- On error: set `msg.failed = true`

**retryMessage():** Re-INSERT without optimistic (replaces failed flag first).

**No `new-conversations` managed channel** (only chat/page.tsx has this — messages page does not subscribe to new conversation INSERTs).

**Creator inbox:** booked/subscribed/general tabs, loaded once on mount.

**No `handleDeleteConversation`** in messages page.

**URL params:** `?conv=` and `?creator=` handled once when conversations load.

---

### 2.5 Likes — `src/app/(app)/likes/page.tsx`

**Cache key:** `cx_likes_cache`

**Fetcher** (parallel):
- `swipe_likes` where `swiped_id = user.id`
- `profiles.likes_access_until`

**Sorting:** `swipe_type === 'up'` (gifts) first, then by recency.

**Access gate:** `likesAccessUntil` from `profiles.likes_access_until`. Paywall: $4.99 via POST `/api/checkout` with `type: 'likes_access'`.

**handleLikeBack():**
1. Upsert `swipe_likes` (`swipe_type: 'right'`)
2. `supabase.rpc('create_match', { other_id: swipedId })`
3. Show match overlay

**handlePass():** Upsert `seen_creators`.

**`?payment=success`:**
- Sets `likesAccessUntil` to `Date.now() + 30 days` optimistically (does NOT query DB for actual timestamp)
- Calls `reloadLikes()`

Match overlay: "Send a message" → `router.push('/chat?creator=${matchId}')`

No realtime subscriptions.

---

### 2.6 Profile (own) — `src/app/(app)/profile/page.tsx`

**Cache key:** `cx_profile_cache`

**Parallel fetch on mount:** profiles + tokens + fans + following + reels + stories + reel_tags + likes

**User type check:** `profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'`

**Fan view:** rosterCount + likesCount; Roster sheet with removeFromRoster.

**Creator view:** postsCount + fansCount + followingCount; content tabs (cards/reels/tagged).

**Managed channel:** `token-balance-${user.id}` for live balance updates.

**Reel upload paths:**
1. `shareReel()`: old flow — `reelFile + reelCaption`; POST `/api/stream/upload` then INSERT to `reels`
2. `handleEditorComplete()`: after VideoEditor — POST `/api/stream/upload` then INSERT to `reels`

**Avatar upload:** compress → upload to `avatars` bucket → update `profiles.avatar_url` → `refreshProfile()`

**Content upload (creator):** `uploadToSlot()` for cards/preview/vault. Cards compressed to 1200px. Preview/vault support video up to 300s fetch timeout.

**`unlockPrice`** saved to `profiles.content_unlock_price`.

**Story panel:** `StoryCreatorPanel` with camera (tap=photo, hold=video, 60s max) + library tab. `shareStory()` uploads to `content` bucket → INSERT to `stories` with `expires_at = Date.now() + 24h`.

**Account deletion:** POST `/api/account/delete` with `Authorization: Bearer {session.access_token}` header.

**Avatar tap/long-press:**
- Single tap → view stories if `hasStories`, else open avatar sheet
- Long press (500ms) → avatar sheet always

**Menu sheet:** creator-only links (Earnings, Dashboard, Manage Bookings, Archive); all users: Edit Information, Change Preferences, Support, Sign Out, Manage Account (inline email/password/delete).

---

### 2.7 Profile [id] (public) — `src/app/(app)/profile/[id]/page.tsx`

**Parallel fetch on mount:** profiles + creator_listings + tokens + stories + reels + fans count + following count + reel_tags

**Vault access check:** Two separate queries to `content_access` table:
1. Without `access_type` filter (any access row for fan→creator pair)
2. With `access_type='vault_subscription'`

**Reels tab:** Gated behind roster membership (`inRoster === true || isOwnProfile`).

**handleAddRoster():** INSERT to `roster` with `status='trial'`. If `!user` → `setShowSignup(true)`.

**handleRemoveRoster():** `Promise.allSettled` deletes both directions (fan→creator AND creator→fan); also cleans `cx_chat_cache` localStorage.

**Rate display (`getRateDisplay()`):** If `rates_roster_only && !inRoster && !isOwnProfile` → returns null. Routes to fan_rates/creator_rates/studio_rate by viewer type. If `listing.studio_rate_type === 'discuss'` → returns string "Let's discuss".

**`?vault=success`:** Toast + `fetchUserData()`; `router.replace` to clean URL.

**VaultSubscriptionPopup:** Shows `creator.content_unlock_price` as `$price.toFixed(2) / 30 days`.

**BookingPopup:** Only shown if `listing.accept_bookings === true` AND `listing.booking_audience !== 'none'`.

**Own profile banner:** `isOwnProfile` → shows "This is how your profile appears to others" with link to `/profile`.

No realtime subscriptions.

---

### 2.8 Bookings — `src/app/(app)/bookings/page.tsx`

**Cache key:** `cx_bookings_cache`

**Fetcher:** All bookings where `booker_id = user.id OR creator_id = user.id`. Local promotion: any booking with `status='awaiting_payment'` AND `payment_status='paid'` → UPDATE DB `status='confirmed'` + update local state map.

**Two managed channels:**
- `user-bookings-creator-${user.id}` (UPDATE filter `creator_id = user.id`)
- `user-bookings-fan-${user.id}` (UPDATE filter `booker_id = user.id`)
- Both UPDATE events merge into `bookings` state

**Fan view tabs:** "Bookings" (confirmed/completed/cancelled) + "Pending" (pending/awaiting_payment/countered/declined)

**Fan actions:**
- `cancelBooking`: UPDATE `status='cancelled'` + POST `/api/notify/booking` `type='fan_cancelled'`
- `markComplete`: UPDATE `booker_confirmed=true` → if both confirmed → UPDATE `status='completed'`
- `declineCounter`: UPDATE `status='declined'`
- `acceptAndPay`: `startCheckout` with `counter_offer_fee ?? total_amount`, `amountCents = fee * 1.08 * 100`
- `payNow`: `startCheckout` with `total_amount * 1.08 * 100`

**Creator view tabs:** "Requests" (pending/awaiting_payment/countered/declined) + "Schedule" (confirmed/completed/cancelled)

**Creator conflict check:** Before `approveBooking`, checks local bookings for same `shoot_date` with `confirmed` or `awaiting_payment` status.

**Creator actions:**
- `approveBooking`: UPDATE `status='awaiting_payment'` + POST `/api/notify/booking` `type='awaiting_payment'`
- `confirmDecline`: UPDATE `status='declined'` + POST `/api/notify/booking` `type='declined'`
- `counterBooking`: UPDATE `status='countered'` with counter fields + POST `/api/notify/booking` `type='countered'`
- `confirmShoot`: UPDATE `status='completed', creator_confirmed=true` — does NOT check `booker_confirmed`

**Schedule "Mark Complete" button:** `disabled` (isLocked) when `b.status === 'confirmed' && isFuture`.

**Booker badges:** Roster (purple), Studio (teal), Brand (amber) shown on creator view.

**Fee model:** 8% platform fee charged to booker; creator keeps full rate; escrow: 20% secures booking (`payment_status='partial'`), 80% held until shoot confirmed.

---

### 2.9 Roster — `src/app/(app)/roster/page.tsx`

**No usePageData cache** — direct fetch every mount.

**Fetches:**
- `roster` with `profiles!roster_creator_id_fkey`
- `conversations`
- `messages` (last 500, ordered desc) to build `lastMessages` map

**Comment in file:** `ALTER TABLE roster ADD COLUMN IF NOT EXISTS is_favorite boolean NOT NULL DEFAULT false;` — migration not yet run.

**Filter tabs:** all / subscribed / trial / expired

**Favorites row:** Horizontal scroll of `StoryCircle` components. Tap → `/profile/${creator_id}`. Long press (500ms) → `toggleFavorite`.

**toggleFavorite:**
- UPDATE `roster.is_favorite`
- If `newVal = true`: INSERT to `notifications` (error caught if table does not exist)

**Row click:** `router.push('/chat?creator=${entry.creator_id}')`

**Last message content** displayed inline. `formatTime()` shows relative time.

No realtime subscriptions.

---

### 2.10 Credits — `src/app/(app)/credits/page.tsx`

**No usePageData** — direct fetch on mount.

**Fetches:**
- `token_packages` where `is_active=true` limit 6; `FALLBACK_PKGS` used if fetch returns empty
- `tokens.balance` for current user

**Managed channel:** `token-balance-${user.id}` for live balance updates.

**`?tokens=success`:** Poll `tokens.balance` every 2s up to 5 times until balance increases.

**Custom amount:** Minimum 100 tokens. Price display `≈ $${parsedCustom * 0.014}` (1.4 cents per token). POST `/api/checkout/tokens` with `customAmount`.

**Standard package:** POST `/api/checkout/tokens` with `packageId`.

**Token description:** "Tokens are used to tip creators on the Feed. They do not expire."

---

### 2.11 Available — `src/app/(app)/available/page.tsx`

**No cache.** Direct fetch on mount.

**Fetches:** `creator_listings` where `visible=true AND accept_bookings=true` with `profile:profiles(*)` join. No filter on `available_now`.

**Client-side filter:** Excludes own `profileId`.

**UI:** Black background `#0A0908`, `Cormorant Garamond` font (old design). Chat button → find/create conversation → `router.push('/chat?conv=...')`. Book button → `router.push('/profile/${p?.id}')`.

**Heading:** "Available Now" — but query does NOT filter on `profiles.available_now = true`.

---

### 2.12 Live — `src/app/(app)/live/page.tsx`

14 lines. `useEffect` calls `router.replace('/available')`. Returns `null`. This is a redirect-only stub.

---

### 2.13 Signin — `src/app/(auth)/signin/page.tsx`

**147 lines.** Wrapped in `<Suspense>` for `useSearchParams`.

`supabase.auth.signInWithPassword({ email, password })` → redirect to `searchParams.get('redirect') || '/discover'`.

No OAuth. No magic link.

---

### 2.14 Signup — `src/app/(auth)/signup/page.tsx`

**~250 lines.** `isCreator` toggle (checkbox style); `ageConfirmed` checkbox.

**Submit button is:** `disabled={!isCreator || !ageConfirmed || loading}` — requires `isCreator = true`. Fan accounts cannot be created via this form as coded.

After signup:
- `supabase.auth.signUp()` with `options.data: { display_name, user_type }`
- Upsert `profiles`
- If creator: INSERT `creator_listings` with `visible: true`
- Redirect: creator → `/creator/setup`; non-creator → `/discover` (branch is unreachable with current button disabled logic)

---

### 2.15 Admin — `src/app/admin/page.tsx`

**Location:** Outside `(app)` route group. At `src/app/admin/page.tsx` (545 lines).

**Access gate:**
```ts
const ADMIN_USER_ID = '88806565-01b8-49ea-b518-2afa3be4da04'

useEffect(() => {
  if (!loading && (!user || user.id !== ADMIN_USER_ID)) {
    router.replace('/discover')
  }
}, [user, loading, router])

if (!user || user.id !== ADMIN_USER_ID) return null
```

**Tabs:** overview / finances / users / verifications

**OverviewTab** stats:
- Creators: `profiles` count where `user_type IN ('creator', 'verified_creator')`
- Bookings: `bookings` count
- Revenue: `purchases.amount_cents` where `type='token_purchase' AND status='completed'` — uses `as any` cast
- Pending Verifications: `verifications.count` where `status='pending'` — uses `as any` cast; `verifications` table does not appear in any other file in the codebase
- Recent transactions: `token_transactions` last 10, enriched with from_profile

**FinancesTab:** Paginated `token_transactions` with `dateRange` filter (7d/30d/90d/all), `txType` filter, search. 25 per page.

**UsersTab:** Paginated `profiles` with `user_type` filter, `status` filter, search. 25 per page.

**VerificationsTab:** Queries `verifications` table (does not exist in codebase schema elsewhere).

---

### 2.16 me/edit — `src/app/(app)/me/edit/page.tsx`

**Title:** "Edit Information"

**Fetch on mount (parallel):**
- `profiles` → `display_name, bio, phone, city, state, height_cm, card_show_age, card_show_bio, card_show_height, avatar_url`
- `creator_listings` → `categories` (maybeSingle)

**`sanitizeBio(text)` strips:**
- `@\w+` (handles)
- `https?://\S+` (URLs)
- Phone-like digit strings `\b\d[\d\s\-().]{7,}\d\b`
- Platform names: `instagram|onlyfans|twitter|snapchat|tiktok|patreon|fanvault|fansly|linktree|telegram|whatsapp|chaturbate`
- Collapses multiple spaces

**Bio word limit:** 150 words (client-side count only — not enforced server-side).

**Avatar upload (this page):** Uploads to `avatars` bucket with upsert, gets public URL with cache-bust `?t=${Date.now()}`, updates `profiles.avatar_url` — does NOT call `refreshProfile()`.

**handleSave:** Parallel:
1. UPDATE `profiles` (display_name, bio, phone, city, location, height_cm, card_show_age/bio/height)
2. If `categories.length > 0`: UPSERT `creator_listings` with `{ profile_id, categories }`, onConflict `profile_id`

Height stored as `height_cm`: converts from feet+inches (`ft * 30.48 + in * 2.54`). `state` column read in fetch but not saved (only `city`, `location` are saved).

---

### 2.17 me/preferences — `src/app/(app)/me/preferences/page.tsx`

**Fetch on mount (parallel):**
- `profiles.available_now`
- `creator_listings.accept_bookings` (maybeSingle)

**`toggleAcceptBookings`:** UPDATE `creator_listings.accept_bookings` (no error recovery shown beyond toast).

**`toggleAvailableNow`:** UPDATE `profiles.available_now`.

**Notification permission:** Reads `Notification.permission` into state; displayed to user (UI read-only — no prompt shown from this page).

---

### 2.18 me/support — `src/app/(app)/me/support/page.tsx`

**ADMIN_USER_ID** hardcoded: `'88806565-01b8-49ea-b518-2afa3be4da04'` (same as admin page).

**On mount:**
1. Query `conversations` for existing conversation between `user.id` ↔ `ADMIN_USER_ID` (both orderings via `.or(...)`)
2. If exists: use existing `id`. If not: INSERT new conversation.
3. Fetch all `messages` in that conversation ordered ascending.
4. `createManagedChannel('support:${id}', ch => ch.on('postgres_changes', INSERT on messages where conversation_id = id).subscribe())`

Channel is unregistered on component unmount (`channelRef.current?.unregister()`).

**send():**
- Optimistic append with `id = opt-${Date.now()}`
- `supabase.from('messages').insert(...)` (async, not awaited inline)
- On success: replace optimistic with real row (swaps by matching `opt-${Date.now()}` prefix — read separately from fire-and-forget pattern in the code)

---

### 2.19 me/bookings (ManageBookingsPage) — `src/app/(app)/me/bookings/page.tsx`

**Title:** "Manage Bookings" — this is a rates configuration page, NOT a bookings list.

**Creator-only:** Non-creator → `router.push('/discover')`.

**Fetches `creator_listings`:**
`agency_bookings_enabled, fan_meetup_bookings_enabled, creator_bookings_enabled, ask_for_offers_agency, ask_for_offers_fans, ask_for_offers_creators, agency_rates, fan_rates, creator_rates, agency_min_rating, fan_min_rating, creator_min_rating, rates_roster_only`

**Three `BookingSection` components:**
1. Agencies (`agency_bookings_enabled` / `agency_rates` / `agency_min_rating`)
2. Fan Meetups (`fan_meetup_bookings_enabled` / `fan_rates` / `fan_min_rating`)
3. Creators (`creator_bookings_enabled` / `creator_rates` / `creator_min_rating`)

**Per section:** Enabled toggle, "Ask for offers" checkbox (dims rate pickers when checked), `DrumPicker` for duration (½hr/hr/day/night) and amount ($0–$5000), `StarRating` for minimum rating, Save button.

**`instantSave(field, value)`:** Fires UPDATE to `creator_listings` immediately on toggle. Uses `Promise.race` with 8s timeout. Error caught and swallowed silently (`.catch(() => {})`).

**`saveSection(ratesField, minRatingField, rates, minRating)`:** Filters out rate entries with empty `duration` before saving. Shows "Saved" or "Something went wrong" toast.

**`rates_roster_only` toggle:** Present in UI; controls whether rates are shown to non-roster viewers (enforced in profile/[id] rate display logic).

---

### 2.20 me/earnings — `src/app/(app)/me/earnings/page.tsx`

**Cache key:** `cx_earnings_cache`

**Fetcher (parallel):**
- `tokens` → `balance, total_earned` (maybeSingle)
- `token_transactions` where `from_user_id = user.id OR to_user_id = user.id`, ordered desc, limit 21

Returns: `{ balance, totalEarned, transactions: txns.slice(0, 20), hasMore: txns.length > 20 }`

**Balance display:** `(balance / 100).toFixed(2)` — balance treated as cents.

**Payout method:** Fetched separately on mount from `profiles.payout_method` (not via usePageData).

**handleWithdraw():**
1. UPDATE `profiles.payout_method` with selected method + handle
2. INSERT `token_transactions` with `type='withdrawal', amount=cents`
3. UPSERT `tokens` with `balance = balance - cents` (direct balance override)
4. Local state: `setBalance(b => b - cents)`

No actual fund transfer. Withdrawal is a DB record only.

**loadMore():** `.range(txOffset.current, txOffset.current + 20)` → up to 21 rows; `setHasMore(more.length > 20)`.

**`total_earned`:** Read from `tokens.total_earned`. If column does not exist → silently 0.

---

### 2.21 me/archive — `src/app/(app)/me/archive/page.tsx`

**Cache key:** `cx_archive_cache`

**Fetcher:**
```ts
supabase.from('stories')
  .select('id, media_url, expires_at, is_archived, created_at')
  .eq('creator_id', user.id)
  .or(`expires_at.lte.${now},is_archived.eq.true`)
  .order('created_at', { ascending: false })
```

`now` is `new Date().toISOString()` at fetch time.

**Display:** 3-column grid of story thumbnails. Video detection: `url.includes('.mp4') || url.includes('.mov') || url.includes('.webm') || url.includes('video')` → shows play icon instead of `<img>`.

No story actions (delete, restore, etc.) visible in read portion. Tapping opens `selected` state.

---

### 2.22 me/dashboard (CreatorDashboardPage) — `src/app/(app)/me/dashboard/page.tsx`

**Cache key:** `cx_dashboard_cache`

**Creator-only:** `if (!loading && user && profile && !isCreator) router.replace('/profile')`

**Fetcher (Promise.allSettled in two rounds):**

Round 1 (parallel):
- `token_transactions.amount` where `to_user_id = user.id AND type IN ('purchase', 'gift')`
- `bookings` (status, amount_cents, payment_status) where `creator_id = user.id`
- `roster.id` count where `creator_id = user.id AND status IN ('trial', 'subscribed')`
- `creator_listings` (is_boosted, boost_expires_at)

Computed:
- `totalEarned = Math.round(sum(amount) / 100 * 100) / 100` → treats token amounts as cents, divides by 100 to get dollars
- `inEscrow = Math.round(bookings.filter(payment_status='partial').reduce((s,b) => s + b.amount_cents * 0.8, 0)) / 100`
- `statusCounts` from booking.status

Round 2 (parallel):
- `bookings` (id, status, amount_cents, shoot_date, booker_id) last 5 → enriched with `profiles` lookup
- `token_transactions` (id, type, amount, created_at) where `to_user_id = user.id`, last 5

**`[boosting] = useState(false)`** — `boosting` setter is never called; boost UI state is permanently false.

---

## SECTION 3 — SHARED SYSTEMS

### 3.1 Notifications

**In-app notifications:** `src/lib/notify.ts`
```ts
export async function createNotification(supabaseAdmin, { userId, type, title, body, referenceId, referenceType })
```
INSERTs to `notifications` table: `user_id, type, title, body, reference_id, reference_type`.

**Push notifications:** `src/lib/sendPush.ts`
```ts
export async function sendPushToUser(supabaseAdmin, userId, { title, body, url })
```
1. SELECT from `push_subscriptions` where `user_id = userId`
2. For each subscription: `webpush.sendNotification(...)` with endpoint + keys
3. On 404/410 response: collect `expiredIds`
4. DELETE `push_subscriptions` where id in `expiredIds`

**Push subscription registration:** `src/app/api/push/subscribe/route.ts` exists (not read) — handles saving push subscriptions to DB.

**Notification types used across API routes:** `match`, `like`, `message`, `booking`, `coins`

**Notification channels per event:**
- Like/match: in-app notification + push (no email)
- Message: in-app notification + push + email (to recipient if not active in last 10 minutes)
- Booking events: in-app notification + push + email

**Message notify active check:** `profiles.last_active` — if `Date.now() - lastActive < 10 * 60 * 1000` (10 minutes), skip notification entirely (`return { ok: false, reason: 'recent' }`).

---

### 3.2 Payments — Stripe flow

**Client lib:** `src/lib/checkout.ts`
```ts
export async function startCheckout({ type, referenceId, amountCents, ... })
```
POST `/api/checkout` → if `res.ok && json.url` → `goExternal(json.url)`

**Standard checkout (`/api/checkout`):**
1. INSERT to `purchases` (status: 'pending')
2. Create Stripe checkout session with `metadata: { purchase_id, type, reference_id, quantity }`
3. UPDATE `purchases.stripe_session_id`
4. Return `{ url: session.url }`

**Token checkout (`/api/checkout/tokens`):**
- Custom amount: create Stripe session directly (no `purchases` INSERT beforehand)
- Package: lookup `token_packages` → create Stripe session
- Metadata: `{ type: 'token_purchase', user_id, token_amount, package_id }`

**Stripe webhook (`/api/webhooks/stripe/route.ts`):**

Handles `checkout.session.completed` only:

| session.metadata.type | Action |
|----------------------|--------|
| `token_purchase` | RPC `increment_token_balance(p_user_id, p_amount)` + INSERT `token_transactions` + INSERT `purchases` (status=completed) + email + in-app notification + push |
| `vault_subscription` | UPSERT `content_access` (fan_id, creator_id, access_type='vault_subscription', expires_at=now+30d) + email to fan |
| `booking` | UPDATE `bookings.payment_status='paid'` + email to creator |
| `boost_credits` | UPDATE `creator_listings.boost_credits += qty` + email |
| `likes_access` | UPDATE `profiles` (has_likes_access=true, likes_access_until=now+30d) |
| `content_access` | UPSERT `content_access` (user_id, creator_id) + email |

For non-`token_purchase` / non-`vault_subscription` types: also UPDATE `purchases.status='completed'` and RPC `increment_lifetime_spend`.

---

### 3.3 Upload paths

**Video upload — `src/app/api/stream/upload/route.ts`:**
- `maxDuration = 600` (10 minutes)
- Receives `multipart/form-data` with `video` field
- POST to `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/stream` with `Authorization: Bearer ${CLOUDFLARE_STREAM_TOKEN}`
- 10-minute AbortController timeout
- On success: returns `{ uid, hlsUrl: 'https://videodelivery.net/${uid}/manifest/video.m3u8', thumbnailUrl: 'https://videodelivery.net/${uid}/thumbnails/thumbnail.jpg' }`

**Image upload (avatars):** Direct to Supabase Storage `avatars` bucket from client (profile/page.tsx, me/edit/page.tsx). Path: `${user.id}/avatar.${ext}`.

**Story upload:** Direct to Supabase Storage `content` bucket from client (profile/page.tsx). Expires at 24h.

**Content cards/preview/vault upload:** Direct to Supabase Storage from client via `uploadToSlot()` (profile/page.tsx).

---

### 3.4 Roster / Match / Swipe write paths

**Swipe right (discover page):**
1. Upsert `swipe_likes` (swiper_id, swiped_id, swipe_type='right')
2. Query mutual swipe
3. If mutual: RPC `create_match` on DB side; client calls `insertRoster` with tier-based expiry

**insertRoster (discover page):** Upserts both directions to `roster` table with status='trial'.

**Roster/match API (`/api/roster/match/route.ts`):**
1. Verify both `swipe_likes` rows exist (fan→creator AND creator→fan)
2. If not mutual: 403
3. Upsert `roster` both directions (fan_id→creator_id AND creator_id→fan_id) with `status='trial'`

Note: the discover page's `insertRoster` and the API route `/api/roster/match` are two separate roster write paths. The discover page calls `insertRoster` directly (client-side upsert) in addition to calling `supabase.rpc('create_match')`. The API route is called from profile/[id] `handleAddRoster` via POST (not verified in code — `handleAddRoster` does a direct INSERT to `roster`, not via the API).

**Gift swipe (discover page):**
1. Decrement fan `tokens.balance` by 213
2. Increment creator `tokens.balance` by 213
3. INSERT `token_transactions`
4. Upsert `swipe_likes` (swipe_type='up')

**Like-back (likes page):**
1. Upsert `swipe_likes` (swipe_type='right')
2. RPC `create_match`
3. Show match overlay

---

### 3.5 Exclusion logic

**Discover page filtering:**
- `rosterIds`: users already on roster (excluded from discover)
- `seenIds`: from `seen_creators` table (excluded when `TEMP_DISABLE_SEEN_FILTER = false`)
- `blockedIds`: from blocked users table
- `mySwipedIds`: users already swiped (from `swipe_likes` where swiper = user)

`TEMP_DISABLE_SEEN_FILTER = false` means seen-creator filter IS active.

---

### 3.6 src/lib/pushPrompt.ts

File exists per glob — not read. Content unknown.

---

### 3.7 src/lib/push.ts

File exists per glob — not read. Content unknown.

---

## SECTION 4 — CONTRADICTION REGISTER

**1. `signup/page.tsx:submit-button` — Fan accounts unreachable via UI**
Button: `disabled={!isCreator || !ageConfirmed || loading}`. Requires `isCreator = true`. The fan account branch (`redirect → /discover`) exists in code but is unreachable: no UI path can reach it because the button is always disabled when `isCreator` is false.

**2. `available/page.tsx:query` — "Available Now" page does not filter on `available_now`**
Page title is "Available Now" and shows a green availability dot per listing. Query: `creator_listings.select(*).eq('visible', true).eq('accept_bookings', true)`. No filter on `profiles.available_now = true`. All creators accepting bookings appear regardless of their availability status.

**3. `roster/page.tsx:comment` — `is_favorite` column migration not run**
Comment on line 3 of roster/page.tsx: `ALTER TABLE roster ADD COLUMN IF NOT EXISTS is_favorite boolean NOT NULL DEFAULT false;`. `toggleFavorite` calls `supabase.from('roster').update({ is_favorite: newVal })`. If the column does not exist, the UPDATE will fail. The favorites row will render with no visible items (empty list) and toggleFavorite will silently error.

**4. `bookings/page.tsx:confirmShoot` — creator can unilaterally mark completed**
`confirmShoot` does: `UPDATE bookings SET status='completed', creator_confirmed=true`. Does not check `booker_confirmed`. Fan's `markComplete` checks `if (both confirmed) → UPDATE status='completed'`. Two code paths with different preconditions for the same state transition.

**5. `likes/page.tsx:?payment=success` — optimistic timestamp not from DB**
On `?payment=success`, sets `likesAccessUntil = Date.now() + 30 * 24 * 60 * 60 * 1000` optimistically. The Stripe webhook actually sets `profiles.likes_access_until` to the correct DB timestamp. Client does not re-query. The displayed timestamp and the DB timestamp may differ by the webhook processing delay.

**6. `admin/page.tsx:verifications` — `verifications` table does not exist in codebase**
`OverviewTab` queries `supabase.from('verifications' as any).select('id', ...).eq('status', 'pending')`. The `verifications` table name appears nowhere else in the codebase (no schema, no other query). The query is wrapped in `Promise.allSettled` so failure is silent. "Pending Verifications" stat will always show 0.

**7. `notify/booking/route.ts:fan_cancelled` — notification type has no handler**
`bookings/page.tsx:cancelBooking` POSTs `/api/notify/booking` with `type: 'fan_cancelled'`. The route handler checks `type === 'created'` (sends to creator), then checks `if (!fanId) return`, then has if/else blocks for `awaiting_payment | confirmed | declined | countered`. No block for `fan_cancelled`. Request returns `{ ok: true }` but no notification is sent.

**8. `sw.js:push icon` — push notification icon not in PRECACHE**
Push handler uses icon path `/icons/icon-192.png`. PRECACHE is `['/manifest.json', '/icon-192.png', '/icon-512.png']` — the path without `icons/` subdirectory. If a push notification arrives while the device is offline, the icon will not load from cache.

**9. `me/dashboard/page.tsx:totalEarned` — token amounts treated as cents**
`totalEarned = Math.round(sum(token_transaction.amount) / 100 * 100) / 100`. Displayed as `$${totalEarned}`. `token_transactions.amount` stores token count units (e.g., tips in the feed are 1–N tokens, gifts are 213 tokens). Dividing by 100 and displaying as dollars produces incorrect dollar amounts unless token amounts are intentionally stored as integer cents in the DB.

**10. `me/earnings/page.tsx:balance-display` — balance treated as cents**
`const dollars = (balance / 100).toFixed(2)` — displayed as `$${dollars}`. `tokens.balance` is treated as cents. But `handleWithdraw` uses `withdrawCents = Math.round(parseFloat(withdrawAmount) * 100)` (user enters a dollar amount), and upserts `tokens.balance = balance - cents`. Consistent internally (balance is in cents = tokens × 100 rate), but inconsistent with `token_transactions.amount` which is stored as raw token count. No reconciliation between token counts and dollar cents is visible in the code.

**11. `messages/page.tsx` — no `new-conversations` managed channel**
`chat/page.tsx` subscribes to a `new-conversations` INSERT channel so new inbound conversations appear in real time. `messages/page.tsx` does not have this subscription. New conversations will not appear in messages page until page reload or `cx-return`.

**12. `notify/message/route.ts:email-link` — email CTA points to `/roster` not `/chat`**
The message notification email is titled "New message" with button "Read Message" linking to `https://collabxapp.com/roster`. Correct destination would be `/chat` or `/messages`.

**13. `admin/page.tsx:route-group` — admin outside `(app)` group**
All other authenticated pages are under `src/app/(app)/`. Admin is at `src/app/admin/page.tsx`, outside the `(app)` group. It uses `<AuthProvider>` via the root `layout.tsx` (which wraps all routes), so auth context is available. SW `NEVER_CACHE_PREFIXES` includes `/admin` — that still matches via `startsWith`. No functional breakage, but the structural exception is notable.

**14. `roster/page.tsx:toggleFavorite` — notification INSERT may fail silently**
When `toggleFavorite` sets `is_favorite = true`, it also INSERTs to `notifications` table. The error is caught: `insertFav().catch(() => {})`. Two silent failure modes: (1) `is_favorite` column missing (UPDATE fails), (2) `notifications` INSERT fails. User sees no error in either case.

**15. `bookings/page.tsx:stripe-notify-double` — two creator notifications on booking payment**
When fan pays via `acceptAndPay`: (a) `bookings/page.tsx:approveBooking` has already posted `/api/notify/booking` `type='awaiting_payment'` (sends push+email to fan). (b) When Stripe webhook fires `type='booking'`, it fetches `bookings.creator_id` and sends an additional email to the creator. Additionally, `bookings/page.tsx` also posts `/api/notify/booking` `type='created'` when the fan first creates a booking (if applicable). The Stripe webhook booking handler sends a "New booking request" email to creator even though the creator already approved the booking (the webhook fires after `awaiting_payment` → payment, not at initial creation). Creator receives "New booking request" email at an incorrect lifecycle point.

**16. `me/edit/page.tsx:avatar vs profile/page.tsx:avatar` — different avatar upload paths**
`profile/page.tsx` avatar upload calls `refreshProfile()` after updating `profiles.avatar_url`. `me/edit/page.tsx` avatar upload does NOT call `refreshProfile()` — it only updates local `avatarUrl` state. Profile display name and avatar in `AuthContext` will remain stale until next page load or auth refresh.

**17. `supabase/admin_migration.sql` — uncommitted modification**
`supabase/admin_migration.sql` has uncommitted changes (` M` in git status). Contents not read. Any migration logic in this file is in an unknown state relative to the DB schema.

---

*Document end. All sections covered. Items marked UNREAD: `src/lib/push.ts`, `src/lib/pushPrompt.ts`, `src/app/api/push/subscribe/route.ts` — present in filesystem but not read. All other files listed in the delivery contract were read.*
