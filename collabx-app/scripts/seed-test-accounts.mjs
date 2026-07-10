/**
 * seed-test-accounts.mjs
 *
 * Creates 15 test creator accounts with real uploaded media.
 * Accounts 1–10: avatars/cards/stories → Supabase Storage; reel videos → Cloudflare Stream (uploaded).
 * Accounts 11–15: avatars/cards/story photos → Cloudflare Images; reel videos → REUSED from DB (no upload).
 *
 * Idempotent: existing emails are found and reused; profiles/listings are upserted;
 * reels/stories/verifications are only inserted when the account has none.
 *
 * Run with:
 *   node scripts/seed-test-accounts.mjs
 *
 * Requires Node ≥ 18 (native fetch, FormData, Blob).
 * @supabase/supabase-js must be installed (already in package.json).
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'fs'
import { join, dirname, extname, basename } from 'path'
import { fileURLToPath } from 'url'

// ─── Resolve paths ────────────────────────────────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

// ─── Parse .env.local ─────────────────────────────────────────────────────────

function loadEnv() {
  const p = join(ROOT, '.env.local')
  if (!existsSync(p)) throw new Error('.env.local not found at ' + p)
  const vars = {}
  for (const raw of readFileSync(p, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    vars[key] = val
  }
  return vars
}

const ENV = loadEnv()
const SUPABASE_URL      = ENV['NEXT_PUBLIC_SUPABASE_URL']
const SERVICE_ROLE_KEY  = ENV['SUPABASE_SERVICE_ROLE_KEY']
const CF_ACCOUNT_ID     = ENV['CLOUDFLARE_ACCOUNT_ID']
const CF_STREAM_TOKEN   = ENV['CLOUDFLARE_STREAM_TOKEN']
// Prefer a dedicated Images token; fall back to Stream token (which also has Images:Edit in this project)
const CF_IMAGES_TOKEN   = ENV['CLOUDFLARE_IMAGES_TOKEN'] ?? ENV['CLOUDFLARE_STREAM_TOKEN'] ?? ''

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('❌  NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing in .env.local')
  process.exit(1)
}

// ─── Admin Supabase client (bypasses RLS) ─────────────────────────────────────

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

// ─── Media inventory ──────────────────────────────────────────────────────────

const MEDIA_BASE = join(ROOT, 'testAccounts', 'accounts')
const ls = sub =>
  readdirSync(join(MEDIA_BASE, sub))
    .filter(f => !f.startsWith('.') && !f.startsWith('~'))
    .sort()

const profileFiles = ls('profile')
const cardFiles    = ls('cards')
const reelFiles    = ls('reel')
const storyFiles   = ls('stories')

// Two known-oversized 4K story files — skipped for accounts 11–15
const OVERSIZED_STORIES = new Set([
  '10651013-uhd_2160_4096_25fps.mp4',
  '5281727-uhd_3840_2160_24fps.mp4',
])
const safeStoryFiles = storyFiles.filter(f => !OVERSIZED_STORIES.has(f))

console.log('\n╔══════════════════════════════════════════════════════════════╗')
console.log('║               Media inventory (pre-distribution)             ║')
console.log('╚══════════════════════════════════════════════════════════════╝')
console.log(`  profile/  : ${profileFiles.length} file(s)`)
for (const f of profileFiles) console.log(`               • ${f}`)
console.log(`  cards/    : ${cardFiles.length} file(s)`)
for (const f of cardFiles)    console.log(`               • ${f}`)
console.log(`  reel/     : ${reelFiles.length} file(s)`)
for (const f of reelFiles)    console.log(`               • ${f}`)
console.log(`  stories/  : ${storyFiles.length} file(s) (${safeStoryFiles.length} safe for extra accounts)`)
for (const f of storyFiles)   console.log(`               • ${f}${OVERSIZED_STORIES.has(f) ? ' [SKIP — oversized]' : ''}`)

// Distribution plan:
//   Accounts 1–10 (original):
//     profile  : 1 avatar each — cycle profileFiles[i % profileFiles.length]
//     cards    : exactly 6, offset = (i * 2) % cardFiles.length
//     reels    : uploaded to Cloudflare Stream; 1–5 get 2 reels, 6–10 get 1
//     stories  : 1–5 get 2 stories, 6–10 get 1; all → Supabase Storage
//
//   Accounts 11–15 (extra):
//     profile  : same pool, cycled by global index
//     cards    : exactly 6, offset = ((i * 2) + 1) % cardFiles.length (+1 shifts grids)
//     reels    : REUSED from existing DB rows (no upload); 11–13 get 2, 14–15 get 1
//     stories  : 11–13 get 2, 14–15 get 1; photos → Cloudflare Images; videos → Supabase Storage
//                two known-oversized files skipped; safe pool is safeStoryFiles

// ─── Personas ─────────────────────────────────────────────────────────────────
// Accounts 1–7: cx_verified=true; 8–10: cx_verified=false (unverified, pending)
// Accounts 11–13: cx_verified=true; 14–15: cx_verified=false (unverified, pending)
// Swipe targets: accounts 1–2 → 'up'; 3–10 → 'right'; account 11 → 'up'; 12–15 → 'right'

const PERSONAS = [
  // ── Accounts 1–10 (original) ───────────────────────────────────────────────
  {
    display_name: 'Zara Mitchell',
    email:        'zara.mitchell.cx@gmail.com',
    city:         'Los Angeles',
    bio:          "LA fitness girlie documenting her glow-up era. skin, sweat and slow mornings only.",
    categories:   ['fitness', 'wellness', 'lifestyle'],
    base_rate:    850,
  },
  {
    display_name: 'Kai Nakamura',
    email:        'kai.nakamura.cx@gmail.com',
    city:         'New York',
    bio:          "nyc visual artist and film lover. making content that actually means something fr.",
    categories:   ['art', 'photography', 'lifestyle'],
    base_rate:    700,
  },
  {
    display_name: 'Deja Thompson',
    email:        'deja.thompson.cx@gmail.com',
    city:         'Atlanta',
    bio:          "atlanta fashion and beauty creator. thrifting, glam looks, and manifesting the bag.",
    categories:   ['fashion', 'beauty', 'lifestyle'],
    base_rate:    950,
  },
  {
    display_name: 'Marcus Rivera',
    email:        'marcus.rivera.cx@gmail.com',
    city:         'Miami',
    bio:          "miami beach lifestyle. sunset sessions, skate clips and good food. vibes only.",
    categories:   ['lifestyle', 'sports', 'food'],
    base_rate:    600,
  },
  {
    display_name: 'Priya Menon',
    email:        'priya.menon.cx@gmail.com',
    city:         'Austin',
    bio:          "austin wellness girlie. yoga flows, hot girl walks, and daily matcha era content.",
    categories:   ['wellness', 'fitness', 'lifestyle'],
    base_rate:    1100,
  },
  {
    display_name: 'Tyler Brooks',
    email:        'tyler.brooks.cx@gmail.com',
    city:         'Chicago',
    bio:          "chicago food explorer eating through every neighborhood one plate at a time.",
    categories:   ['food', 'culture', 'travel'],
    base_rate:    500,
  },
  {
    display_name: 'Naomi Ellis',
    email:        'naomi.ellis.cx@gmail.com',
    city:         'Las Vegas',
    bio:          "vegas entertainment creator and dancer. behind the scenes showgirl life hits different.",
    categories:   ['entertainment', 'nightlife', 'dance'],
    base_rate:    1300,
  },
  {
    display_name: 'Camille Dupre',
    email:        'camille.dupre.cx@gmail.com',
    city:         'Houston',
    bio:          "houston beauty and hair creator. protective styles, honest tutorials, and realness.",
    categories:   ['beauty', 'haircare', 'lifestyle'],
    base_rate:    800,
  },
  {
    display_name: 'Jordan West',
    email:        'jordan.west.cx@gmail.com',
    city:         'Portland',
    bio:          "portland thrift king. sustainable fits, vintage finds, honest slow fashion content.",
    categories:   ['fashion', 'sustainability', 'lifestyle'],
    base_rate:    650,
  },
  {
    display_name: 'Elias Cruz',
    email:        'elias.cruz.cx@gmail.com',
    city:         'Denver',
    bio:          "denver outdoor guy. trail running, mountain peaks, van life content. always outside.",
    categories:   ['outdoors', 'adventure', 'sports'],
    base_rate:    750,
  },
  // ── Accounts 11–15 (extra — born on Cloudflare Images URLs) ───────────────
  {
    display_name: 'Riley Chen',
    email:        'riley.chen.cx@gmail.com',
    city:         'Seattle',
    bio:          "seattle tech girl with a camera. documenting the aesthetic overlap between code and culture.",
    categories:   ['tech', 'fashion', 'lifestyle'],
    base_rate:    900,
  },
  {
    display_name: 'Devon Okafor',
    email:        'devon.okafor.cx@gmail.com',
    city:         'Philadelphia',
    bio:          "philly fitness creator. early mornings, heavy lifts, and being real about the grind.",
    categories:   ['fitness', 'sports', 'lifestyle'],
    base_rate:    725,
  },
  {
    display_name: 'Imani Castillo',
    email:        'imani.castillo.cx@gmail.com',
    city:         'Nashville',
    bio:          "nashville music scene girlie. songwriting vlogs, concert fits, and main character energy.",
    categories:   ['music', 'fashion', 'lifestyle'],
    base_rate:    1050,
  },
  {
    display_name: 'Marco Fontaine',
    email:        'marco.fontaine.cx@gmail.com',
    city:         'San Diego',
    bio:          "san diego surf and skate. golden hour content, coastal living, and zero bad vibes.",
    categories:   ['sports', 'lifestyle', 'outdoors'],
    base_rate:    675,
  },
  {
    display_name: 'Sasha Nguyen',
    email:        'sasha.nguyen.cx@gmail.com',
    city:         'Boston',
    bio:          "boston art kid doing too much and loving it. photography, ceramics, whatever keeps me creating.",
    categories:   ['art', 'photography', 'lifestyle'],
    base_rate:    820,
  },
]

// ─── MIME map ─────────────────────────────────────────────────────────────────

const MIME = {
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png':  'image/png',
  '.gif':  'image/gif',
  '.webp': 'image/webp',
  '.mp4':  'video/mp4',
  '.mov':  'video/quicktime',
  '.webm': 'video/webm',
}

// ─── Upload helpers ───────────────────────────────────────────────────────────

async function uploadToStorage(bucket, storagePath, localPath) {
  const buffer      = readFileSync(localPath)
  const contentType = MIME[extname(localPath).toLowerCase()] ?? 'application/octet-stream'
  const { data, error } = await supabase.storage
    .from(bucket)
    .upload(storagePath, buffer, { upsert: true, contentType })
  if (error) throw new Error(`[${bucket}/${storagePath}] ${error.message}`)
  const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(data.path)
  return urlData.publicUrl
}

// Uploads a local image file to Cloudflare Images; returns the /public variant URL.
// Used for avatars, discovery cards, and story photos for accounts 11–15.
async function uploadToCloudflareImages(localPath) {
  const buffer = readFileSync(localPath)
  const ext    = extname(localPath).toLowerCase()
  const mime   = MIME[ext] ?? 'image/jpeg'
  const blob   = new Blob([buffer], { type: mime })
  const form   = new FormData()
  form.append('file', blob, basename(localPath))
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/images/v1`,
    { method: 'POST', headers: { Authorization: `Bearer ${CF_IMAGES_TOKEN}` }, body: form }
  )
  const json = await res.json()
  if (!json.success) {
    const msg = (json.errors ?? []).map(e => e.message ?? JSON.stringify(e)).join('; ') || `HTTP ${res.status}`
    throw new Error(`Cloudflare Images: ${msg}`)
  }
  const variants = json.result?.variants ?? []
  if (variants.length === 0) throw new Error('CF Images: upload succeeded but no variants returned')
  return variants.find(v => v.endsWith('/public')) ?? variants[0]
}

// Uploads a video file to Cloudflare Stream; returns { hlsUrl, thumbnailUrl }.
// Used only for accounts 1–10 (accounts 11–15 reuse existing Stream UIDs from DB).
async function uploadToCloudflareStream(localPath) {
  const buffer = readFileSync(localPath)
  const ext    = extname(localPath).toLowerCase()
  const mime   = MIME[ext] ?? 'video/mp4'
  const blob   = new Blob([buffer], { type: mime })
  const form   = new FormData()
  form.append('file', blob, basename(localPath))
  const res  = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/stream`,
    { method: 'POST', headers: { Authorization: `Bearer ${CF_STREAM_TOKEN}` }, body: form }
  )
  const json = await res.json()
  if (!json.success) throw new Error(`Cloudflare Stream: ${JSON.stringify(json.errors)}`)
  const uid = json.result.uid
  return {
    hlsUrl:       `https://videodelivery.net/${uid}/manifest/video.m3u8`,
    thumbnailUrl: `https://videodelivery.net/${uid}/thumbnails/thumbnail.jpg`,
  }
}

// ─── Auth helper ──────────────────────────────────────────────────────────────

async function getOrCreateUser(email) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password:      'test1234',
    email_confirm: true,
  })
  if (!error) return { userId: data.user.id, isNew: true }

  const alreadyExists =
    (error.status === 422) ||
    error.message?.toLowerCase().includes('already') ||
    error.message?.toLowerCase().includes('registered')

  if (!alreadyExists) throw new Error(`createUser: ${error.message}`)

  let page = 1
  while (true) {
    const { data: list } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (!list?.users?.length) break
    const found = list.users.find(u => u.email === email)
    if (found) return { userId: found.id, isNew: false }
    if (list.users.length < 1000) break
    page++
  }
  throw new Error(`createUser failed and email not found in list: ${error.message}`)
}

// ─── Row-level count helper ───────────────────────────────────────────────────

async function countRows(table, filters) {
  let q = supabase.from(table).select('id', { count: 'exact', head: true })
  for (const [col, op, val] of filters) {
    if (op === 'eq')  q = q.eq(col, val)
    if (op === 'gt')  q = q.gt(col, val)
    if (op === 'neq') q = q.neq(col, val)
  }
  const { count } = await q
  return count ?? 0
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n╔══════════════════════════════════════════════════════════════╗')
  console.log('║                 CollabX Test Account Seeder                  ║')
  console.log('╚══════════════════════════════════════════════════════════════╝\n')

  // ── Resolve 'test7' swipe target ───────────────────────────────────────────
  const { data: test7 } = await supabase
    .from('profiles')
    .select('id, display_name')
    .ilike('display_name', 'test7')
    .maybeSingle()

  if (test7) {
    console.log(`✓ Swipe target: "${test7.display_name}" (${test7.id})`)
  } else {
    console.warn('⚠️  No profile with display_name ~= "test7" found — swipe_likes will be skipped for all accounts')
  }

  // ── Upload unique reel videos to Cloudflare Stream (once per file, accounts 1–10 only) ──
  const canUploadStream = !!(CF_ACCOUNT_ID && CF_STREAM_TOKEN)
  const validReelPool = []  // [{hlsUrl, thumbnailUrl}] for accounts 1–10

  if (!canUploadStream) {
    console.warn('\n⚠️  CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_STREAM_TOKEN missing — Stream reel rows will be skipped')
  } else {
    console.log('✓ Cloudflare Stream credentials present')
    console.log(`\n📹 Uploading ${reelFiles.length} unique reel video(s) to Cloudflare Stream (accounts 1–10)...`)
    for (let ri = 0; ri < reelFiles.length; ri++) {
      const rf = reelFiles[ri]
      const fp = join(MEDIA_BASE, 'reel', rf)
      process.stdout.write(`  [${ri + 1}/${reelFiles.length}] ${rf} ... `)
      try {
        const r = await uploadToCloudflareStream(fp)
        validReelPool.push(r)
        console.log('✓')
      } catch (e) {
        console.log(`✗ ${e.message}`)
        validReelPool.push(null)
      }
    }
    const uploaded = validReelPool.filter(Boolean).length
    console.log(`  ${uploaded}/${reelFiles.length} reel(s) uploaded successfully`)
  }

  // ── Fetch existing reel pool from DB (accounts 11–15 reuse these UIDs) ────
  let existingReelPool = []
  console.log('\n🔗 Fetching existing Cloudflare Stream UIDs from DB (for accounts 11–15)...')
  const { data: existingReels, error: reelFetchErr } = await supabase
    .from('reels')
    .select('video_url, thumbnail_url')
    .order('created_at', { ascending: true })
  if (reelFetchErr) {
    console.warn(`  ⚠️  Could not fetch existing reels: ${reelFetchErr.message}`)
  } else {
    const seen = new Set()
    for (const r of existingReels ?? []) {
      if (!r.video_url || seen.has(r.video_url)) continue
      seen.add(r.video_url)
      existingReelPool.push({ hlsUrl: r.video_url, thumbnailUrl: r.thumbnail_url })
    }
    console.log(`  ${existingReelPool.length} unique reel URL(s) found in DB`)
    for (const r of existingReelPool) {
      const uid = r.hlsUrl?.split('/')[3] ?? '?'
      console.log(`    • ${uid}`)
    }
  }

  // ── Check Cloudflare Images credentials ────────────────────────────────────
  const canUploadImages = !!(CF_ACCOUNT_ID && CF_IMAGES_TOKEN)
  if (!canUploadImages) {
    console.warn('\n⚠️  CLOUDFLARE_ACCOUNT_ID or CF Images token missing — extra account image uploads will fail')
  } else {
    console.log('✓ Cloudflare Images credentials present')
  }

  // ── Process each account ───────────────────────────────────────────────────
  const results = []

  const reelCaptions = [
    "just posted this one and cannot stop rewatching it lol",
    "ok i actually love how this turned out ngl",
    "this one took forever to edit but it was worth it fr",
    "new video new era — go watch it right now",
    "dropping content like it is literally my job (it is)",
    "ok we are so back with the content",
    "pov you actually showed up for yourself today",
  ]

  for (let i = 0; i < PERSONAS.length; i++) {
    const p   = PERSONAS[i]
    const num = i + 1

    // Accounts 1–7 verified; 8–10 unverified; 11–13 verified; 14–15 unverified
    const cx_verified = num <= 7 || (num >= 11 && num <= 13)

    // Extra accounts (11–15) use Cloudflare Images and reuse Stream UIDs
    const isExtra = num >= 11

    console.log(`\n${'─'.repeat(64)}`)
    console.log(`[${num}/${PERSONAS.length}] ${p.display_name} <${p.email}> | cx_verified: ${cx_verified}${isExtra ? ' | CF Images' : ''}`)
    console.log('─'.repeat(64))

    // 1. Create or find auth user ─────────────────────────────────────────────
    let userId, isNew
    try {
      ;({ userId, isNew } = await getOrCreateUser(p.email))
      console.log(`  Auth    : ${isNew ? '✓ created' : '→ existing'} (${userId})`)
    } catch (e) {
      console.error(`  Auth    : ✗ ${e.message}`)
      results.push({ num, ...p, error: e.message, cards: 0, reels: 0, stories: 0, cx_verified })
      continue
    }

    // 2. Avatar ────────────────────────────────────────────────────────────────
    const avatarFile = profileFiles[i % profileFiles.length]
    let avatarUrl = null
    try {
      if (isExtra) {
        avatarUrl = await uploadToCloudflareImages(join(MEDIA_BASE, 'profile', avatarFile))
      } else {
        avatarUrl = await uploadToStorage(
          'avatars',
          `${userId}/avatar_${Date.now()}.jpg`,
          join(MEDIA_BASE, 'profile', avatarFile)
        )
      }
      console.log(`  Avatar  : ✓ ${avatarFile} → ${isExtra ? 'CF Images' : 'Supabase'}`)
    } catch (e) {
      console.error(`  Avatar  : ✗ ${e.message}`)
    }

    // 3. Discovery cards — exactly 6, per-account rotation offset ─────────────
    //    Original accounts: offset = (i * 2) % cardFiles.length
    //    Extra accounts: offset = ((i * 2) + 1) % cardFiles.length  (+1 shifts start so grids differ from 1–10)
    const cardOffset = isExtra
      ? ((i * 2) + 1) % cardFiles.length
      : (i * 2) % cardFiles.length
    const discoveryCardUrls = []
    for (let c = 0; c < 6; c++) {
      const cf = cardFiles[(cardOffset + c) % cardFiles.length]
      try {
        let url
        if (isExtra) {
          url = await uploadToCloudflareImages(join(MEDIA_BASE, 'cards', cf))
        } else {
          url = await uploadToStorage(
            'content',
            `${userId}/cards/${Date.now()}-${cf}`,
            join(MEDIA_BASE, 'cards', cf)
          )
        }
        discoveryCardUrls.push(url)
      } catch (e) {
        console.error(`  Card ${c + 1}  : ✗ ${e.message}`)
      }
    }
    const cardNames = Array.from({ length: 6 }, (_, c) => cardFiles[(cardOffset + c) % cardFiles.length])
    console.log(`  Cards   : ✓ ${discoveryCardUrls.length}/6 → ${isExtra ? 'CF Images' : 'Supabase'} [${cardNames.join(', ')}]`)

    // 4. Upsert profile ────────────────────────────────────────────────────────
    const { error: profErr } = await supabase.from('profiles').upsert(
      {
        id:                  userId,
        display_name:        p.display_name,
        user_type:           'creator',
        bio:                 p.bio,
        city:                p.city,
        avatar_url:          avatarUrl,
        discovery_card_urls: discoveryCardUrls,
        cx_verified,
        available_now:       (i % 3 !== 0),
        base_rate:           p.base_rate,
      },
      { onConflict: 'id' }
    )
    if (profErr) console.error(`  Profile : ✗ ${profErr.message}`)
    else         console.log(`  Profile : ✓ upserted`)

    // 5. Creator listing ───────────────────────────────────────────────────────
    const { error: listErr } = await supabase.from('creator_listings').upsert(
      {
        profile_id:      userId,
        visible:         true,
        accept_bookings: true,
        categories:      p.categories,
        setup_complete:  true,
      },
      { onConflict: 'profile_id' }
    )
    if (listErr) console.error(`  Listing : ✗ ${listErr.message}`)
    else         console.log(`  Listing : ✓ upserted`)

    // 6. Pending verification row (unverified accounts only) ───────────────────
    if (!cx_verified) {
      const vCount = await countRows('verifications', [['profile_id', 'eq', userId]])
      if (vCount === 0) {
        const { error: verErr } = await supabase.from('verifications').insert({
          profile_id:   userId,
          selfie_url:   avatarUrl,
          x_handle:     `@${p.display_name.toLowerCase().replace(/\s+/g, '_')}`,
          status:       'pending',
          submitted_at: new Date().toISOString(),
        })
        if (verErr) console.error(`  Verify  : ✗ ${verErr.message}`)
        else        console.log(`  Verify  : ✓ pending row inserted`)
      } else {
        console.log(`  Verify  : → ${vCount} existing row(s)`)
      }
    }

    // 7. Reels ─────────────────────────────────────────────────────────────────
    //    Accounts 1–10: reference newly-uploaded Stream URLs (validReelPool)
    //    Accounts 11–15: reference existing DB reel URLs (existingReelPool) — no upload
    //    Distribution: 11–13 → 2 reels; 14–15 → 1 reel  (mirrors 1–5 / 6–10 split)
    let reelCount = 0
    const existingReelCount = await countRows('reels', [['creator_id', 'eq', userId]])

    if (existingReelCount > 0) {
      console.log(`  Reels   : → ${existingReelCount} existing (skipping insert)`)
      reelCount = existingReelCount
    } else {
      const currentPool = isExtra ? existingReelPool : validReelPool.filter(Boolean)

      if (!isExtra && (!canUploadStream || currentPool.length === 0)) {
        console.log(`  Reels   : ⚠️  skipped (no Stream credentials or all uploads failed)`)
      } else if (isExtra && currentPool.length === 0) {
        console.log(`  Reels   : ⚠️  skipped (no existing reel UIDs found in DB)`)
      } else {
        const numReels = (num <= 5 || (num >= 11 && num <= 13)) ? 2 : 1
        for (let r = 0; r < numReels; r++) {
          const poolIdx = r === 0
            ? (i % currentPool.length)
            : ((i + 3) % currentPool.length)
          const reel = currentPool[poolIdx]
          if (!reel) continue
          const { error: reelErr } = await supabase.from('reels').insert({
            creator_id:    userId,
            video_url:     reel.hlsUrl,
            thumbnail_url: reel.thumbnailUrl,
            caption:       reelCaptions[(i + r) % reelCaptions.length],
            token_count:   0,
          })
          if (reelErr) console.error(`  Reel ${r + 1}   : ✗ ${reelErr.message}`)
          else         reelCount++
        }
        console.log(`  Reels   : ✓ ${reelCount} inserted${isExtra ? ' (reused UIDs)' : ''}`)
      }
    }

    // 8. Stories ───────────────────────────────────────────────────────────────
    //    Original accounts: all media → Supabase 'content' bucket
    //    Extra accounts:
    //      • Photos → Cloudflare Images
    //      • Videos → Supabase 'content' bucket (CF Images doesn't handle video)
    //      • Source pool: safeStoryFiles (oversized files excluded)
    //    Distribution: 11–13 → 2 stories; 14–15 → 1 story
    let storyCount = 0
    const liveStoryCount = await countRows('stories', [
      ['creator_id', 'eq', userId],
      ['is_archived', 'eq', false],
      ['expires_at', 'gt', new Date().toISOString()],
    ])

    if (liveStoryCount > 0) {
      console.log(`  Stories : → ${liveStoryCount} live story/stories (skipping insert)`)
      storyCount = liveStoryCount
    } else {
      const numStories = (num <= 5 || (num >= 11 && num <= 13)) ? 2 : 1
      const sourcePool = isExtra ? safeStoryFiles : storyFiles
      const storySlotFiles = Array.from({ length: numStories }, (_, s) =>
        sourcePool[(i * 2 + s) % sourcePool.length]
      )

      for (let s = 0; s < numStories; s++) {
        const sf    = storySlotFiles[s]
        const sfExt = extname(sf).toLowerCase()
        const isVid = ['.mp4', '.mov', '.webm'].includes(sfExt)
        const safe  = sf.replace(/[^a-z0-9._-]/gi, '_')

        try {
          let url
          if (isExtra && !isVid) {
            // Photo story → Cloudflare Images
            url = await uploadToCloudflareImages(join(MEDIA_BASE, 'stories', sf))
          } else {
            // Video story (either set) or original account image → Supabase Storage
            url = await uploadToStorage(
              'content',
              `${userId}/stories/${Date.now()}-${safe}`,
              join(MEDIA_BASE, 'stories', sf)
            )
          }

          const { error: storyErr } = await supabase.from('stories').insert({
            creator_id:  userId,
            media_url:   url,
            media_type:  isVid ? 'video' : 'image',
            caption:     s === 0 ? "catching y'all up fr 📸" : null,
            expires_at:  new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            is_archived: false,
          })
          if (storyErr) console.error(`  Story ${s + 1}  : ✗ ${storyErr.message}`)
          else          storyCount++
        } catch (e) {
          console.error(`  Story ${s + 1}  : ✗ ${e.message}`)
        }
      }
      console.log(`  Stories : ✓ ${storyCount} inserted [${storySlotFiles.join(', ')}]`)
    }

    // 9. swipe_likes targeting 'test7' ─────────────────────────────────────────
    //    Accounts 1–2 → 'up'; 3–10 → 'right'; account 11 → 'up'; 12–15 → 'right'
    if (test7) {
      const swipeType = (num <= 2 || num === 11) ? 'up' : 'right'
      const { error: swipeErr } = await supabase.from('swipe_likes').upsert(
        { swiper_id: userId, swiped_id: test7.id, swipe_type: swipeType },
        { onConflict: 'swiper_id,swiped_id', ignoreDuplicates: false }
      )
      if (swipeErr) console.error(`  Swipe   : ✗ ${swipeErr.message}`)
      else          console.log(`  Swipe   : ✓ ${swipeType} → test7`)
    } else {
      console.log(`  Swipe   : ⚠️  skipped (test7 not found)`)
    }

    results.push({
      num,
      email:        p.email,
      display_name: p.display_name,
      city:         p.city,
      cx_verified,
      cards:        discoveryCardUrls.length,
      reels:        reelCount,
      stories:      storyCount,
    })
  }

  // ── Print + write results table ────────────────────────────────────────────
  const divider = '═'.repeat(100)
  const lines = [
    '',
    divider,
    '  TEST ACCOUNT CREDENTIALS  (password for all: test1234)',
    divider,
  ]

  const colW = { num: 4, email: 34, name: 18, city: 12, ver: 9, cards: 6, reels: 6, stories: 7 }
  const hdr = [
    '#'.padEnd(colW.num),
    'Email'.padEnd(colW.email),
    'Name'.padEnd(colW.name),
    'City'.padEnd(colW.city),
    'Verified'.padEnd(colW.ver),
    'Cards'.padEnd(colW.cards),
    'Reels'.padEnd(colW.reels),
    'Stories',
  ].join('  ')
  lines.push(hdr, '─'.repeat(hdr.length))

  for (const r of results) {
    if (r.error) {
      lines.push(`${String(r.num).padEnd(colW.num)}  ✗ FAILED: ${r.error}`)
      continue
    }
    lines.push([
      String(r.num).padEnd(colW.num),
      (r.email ?? '').padEnd(colW.email),
      (r.display_name ?? '').padEnd(colW.name),
      (r.city ?? '').padEnd(colW.city),
      (r.cx_verified ? '✓ true' : '✗ false').padEnd(colW.ver),
      String(r.cards ?? 0).padEnd(colW.cards),
      String(r.reels ?? 0).padEnd(colW.reels),
      String(r.stories ?? 0),
    ].join('  '))
  }
  lines.push(divider, '')

  const output = lines.join('\n')
  console.log(output)

  const outPath = join(ROOT, 'scripts', 'test-accounts.txt')
  writeFileSync(outPath, output, 'utf8')
  console.log(`✓ Credentials written to scripts/test-accounts.txt\n`)
}

main().catch(err => {
  console.error('\n❌ Fatal:', err.message ?? err)
  process.exit(1)
})
