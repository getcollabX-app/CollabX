/**
 * migrate-images-to-cloudflare.mjs
 *
 * Migrates Supabase Storage image URLs to Cloudflare Images CDN.
 * Targets:
 *   • profiles.avatar_url
 *   • profiles.discovery_card_urls  (each element of the array)
 *   • stories.media_url             (photos only — video rows skipped)
 *
 * Idempotent: any URL already on imagedelivery.net is skipped. Safe to rerun
 * after partial failure — the DB is updated immediately after each successful
 * upload, so only genuinely unmigrated URLs are retried on subsequent runs.
 *
 * Does NOT delete Supabase Storage objects. Originals are left as backup.
 *
 * Run with:
 *   node scripts/migrate-images-to-cloudflare.mjs
 *
 * Requires Node ≥ 18 (native fetch, FormData, Blob).
 * @supabase/supabase-js must be installed (already in package.json).
 *
 * Required .env.local keys:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   CLOUDFLARE_ACCOUNT_ID
 *   CLOUDFLARE_IMAGES_TOKEN   — API token with Cloudflare Images:Edit permission.
 *                               Create at dash.cloudflare.com → My Profile → API Tokens.
 *                               Falls back to CLOUDFLARE_STREAM_TOKEN if not set,
 *                               but that token may lack Images permission.
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'fs'
import { join, dirname } from 'path'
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

const SUPABASE_URL     = ENV['NEXT_PUBLIC_SUPABASE_URL']
const SERVICE_ROLE_KEY = ENV['SUPABASE_SERVICE_ROLE_KEY']
const CF_ACCOUNT_ID    = ENV['CLOUDFLARE_ACCOUNT_ID']
const CF_IMAGES_TOKEN  = ENV['CLOUDFLARE_IMAGES_TOKEN'] ?? ENV['CLOUDFLARE_STREAM_TOKEN'] ?? ''
const CF_TOKEN_SOURCE  = ENV['CLOUDFLARE_IMAGES_TOKEN']
  ? 'CLOUDFLARE_IMAGES_TOKEN'
  : 'CLOUDFLARE_STREAM_TOKEN (fallback — may lack Images:Edit permission)'

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('❌  NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing in .env.local')
  process.exit(1)
}
if (!CF_ACCOUNT_ID || !CF_IMAGES_TOKEN) {
  console.error('❌  CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_IMAGES_TOKEN missing in .env.local')
  console.error('    Create an API token at dash.cloudflare.com → My Profile → API Tokens')
  console.error('    with "Cloudflare Images:Edit" permission, then add CLOUDFLARE_IMAGES_TOKEN to .env.local')
  process.exit(1)
}

// ─── Admin Supabase client (bypasses RLS) ─────────────────────────────────────

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

// ─── URL classifiers ──────────────────────────────────────────────────────────

function isSupabaseStorageUrl(url) {
  return typeof url === 'string' && url.includes('/storage/v1/object/public/')
}

function isCloudflareImagesUrl(url) {
  return typeof url === 'string' && url.includes('imagedelivery.net')
}

// Returns true for video delivery URLs or video file extensions — these rows are skipped
function isVideoUrl(url) {
  if (!url) return false
  const lower = url.toLowerCase()
  return (
    lower.includes('videodelivery.net') ||
    lower.endsWith('.mp4') ||
    lower.endsWith('.mov') ||
    lower.endsWith('.webm') ||
    lower.endsWith('.m3u8')
  )
}

// ─── Cloudflare Images upload ─────────────────────────────────────────────────
//
// Uses URL-based upload: Cloudflare fetches from the source URL directly,
// no local download needed. Supabase Storage public URLs are publicly
// accessible so this works without auth headers on the source side.
//
// Response shape: { result: { id, variants: [string, ...] }, success, errors }
// Default variant URL format: https://imagedelivery.net/{accountHash}/{imageId}/public

async function uploadToCloudflareImages(sourceUrl) {
  const form = new FormData()
  form.append('url', sourceUrl)
  form.append('metadata', JSON.stringify({ migrated_from: sourceUrl }))

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/images/v1`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${CF_IMAGES_TOKEN}` },
      body: form,
    }
  )
  const json = await res.json()
  if (!json.success) {
    const msg = (json.errors ?? []).map(e => e.message ?? JSON.stringify(e)).join('; ') || `HTTP ${res.status}`
    throw new Error(msg)
  }
  const variants = json.result?.variants ?? []
  if (variants.length === 0) throw new Error('upload succeeded but no variants returned')
  // Prefer the /public variant; fall back to first
  return variants.find(v => v.endsWith('/public')) ?? variants[0]
}

// ─── Paginated fetch ──────────────────────────────────────────────────────────

async function fetchAllRows(table, select, applyFilters) {
  const PAGE = 1000
  let from = 0
  const all = []
  while (true) {
    let q = supabase.from(table).select(select).range(from, from + PAGE - 1)
    if (applyFilters) q = applyFilters(q)
    const { data, error } = await q
    if (error) throw new Error(`[${table}] fetch failed: ${error.message}`)
    all.push(...data)
    if (data.length < PAGE) break
    from += PAGE
  }
  return all
}

// ─── Stats ────────────────────────────────────────────────────────────────────

const COLUMNS = ['avatar_url', 'discovery_card_urls', 'stories_media_url']
const stats = Object.fromEntries(COLUMNS.map(c => [c, { migrated: 0, skipped: 0, failed: 0 }]))
const failures = []

const sleep = ms => new Promise(r => setTimeout(r, ms))

// ─── Migrate profiles.avatar_url ─────────────────────────────────────────────

async function migrateAvatarUrls() {
  console.log('\n── profiles.avatar_url ──────────────────────────────────────────')

  const rows = await fetchAllRows('profiles', 'id, avatar_url',
    q => q.not('avatar_url', 'is', null))
  console.log(`  ${rows.length} profiles with avatar_url`)

  let n = 0
  for (const row of rows) {
    const url = row.avatar_url
    if (!url || !isSupabaseStorageUrl(url) || isCloudflareImagesUrl(url)) {
      stats.avatar_url.skipped++
      continue
    }
    n++
    process.stdout.write(`  [${n}] ${row.id.slice(0, 8)}…  `)
    try {
      const newUrl = await uploadToCloudflareImages(url)
      const { error: updErr } = await supabase
        .from('profiles')
        .update({ avatar_url: newUrl })
        .eq('id', row.id)
      if (updErr) throw new Error(`DB update: ${updErr.message}`)
      console.log(`✓  ${newUrl.split('/').slice(-2).join('/')}`)
      stats.avatar_url.migrated++
    } catch (e) {
      console.log(`✗  ${e.message}`)
      stats.avatar_url.failed++
      failures.push({ column: 'profiles.avatar_url', id: row.id, url: url.slice(0, 90), reason: String(e.message).slice(0, 140) })
    }
    await sleep(120)
  }
  if (n === 0) console.log('  (all already migrated or no Supabase Storage URLs)')
}

// ─── Migrate profiles.discovery_card_urls ────────────────────────────────────

async function migrateCardUrls() {
  console.log('\n── profiles.discovery_card_urls ─────────────────────────────────')

  const rows = await fetchAllRows('profiles', 'id, discovery_card_urls',
    q => q.not('discovery_card_urls', 'is', null))

  const withCards = rows.filter(r => Array.isArray(r.discovery_card_urls) && r.discovery_card_urls.length > 0)
  console.log(`  ${withCards.length} profiles with discovery_card_urls`)

  for (const row of withCards) {
    // Work from a mutable copy — updated in place and committed to DB after each success
    // so reruns see the already-migrated entries as imagedelivery.net and skip them.
    let currentUrls = [...row.discovery_card_urls]

    for (let i = 0; i < currentUrls.length; i++) {
      const url = currentUrls[i]
      if (!url || !isSupabaseStorageUrl(url) || isCloudflareImagesUrl(url)) {
        stats.discovery_card_urls.skipped++
        continue
      }
      process.stdout.write(`  ${row.id.slice(0, 8)}… [${i}]  `)
      try {
        const newUrl = await uploadToCloudflareImages(url)
        currentUrls[i] = newUrl
        // Commit immediately so a later crash doesn't require re-uploading this URL
        const { error: updErr } = await supabase
          .from('profiles')
          .update({ discovery_card_urls: currentUrls })
          .eq('id', row.id)
        if (updErr) {
          // Revert in-memory change — DB still has old URL, will be retried on rerun
          currentUrls[i] = url
          throw new Error(`DB update: ${updErr.message}`)
        }
        console.log(`✓  ${newUrl.split('/').slice(-2).join('/')}`)
        stats.discovery_card_urls.migrated++
      } catch (e) {
        console.log(`✗  ${e.message}`)
        stats.discovery_card_urls.failed++
        failures.push({ column: 'profiles.discovery_card_urls', id: `${row.id}[${i}]`, url: url.slice(0, 90), reason: String(e.message).slice(0, 140) })
      }
      await sleep(120)
    }
  }
  if (withCards.length === 0) console.log('  (no profiles with card arrays)')
}

// ─── Migrate stories.media_url (photos only) ─────────────────────────────────

async function migrateStoryMedia() {
  console.log('\n── stories.media_url (photos only) ──────────────────────────────')

  // Exclude rows explicitly marked as video; post-filter by URL extension as backup
  const rows = await fetchAllRows('stories', 'id, media_url, media_type',
    q => q.not('media_url', 'is', null).neq('media_type', 'video'))

  const photoRows = rows.filter(r => r.media_url && !isVideoUrl(r.media_url))
  console.log(`  ${photoRows.length} photo stories`)

  let n = 0
  for (const row of photoRows) {
    const url = row.media_url
    if (!isSupabaseStorageUrl(url) || isCloudflareImagesUrl(url)) {
      stats.stories_media_url.skipped++
      continue
    }
    n++
    process.stdout.write(`  [${n}] story ${row.id.slice(0, 8)}…  `)
    try {
      const newUrl = await uploadToCloudflareImages(url)
      const { error: updErr } = await supabase
        .from('stories')
        .update({ media_url: newUrl })
        .eq('id', row.id)
      if (updErr) throw new Error(`DB update: ${updErr.message}`)
      console.log(`✓  ${newUrl.split('/').slice(-2).join('/')}`)
      stats.stories_media_url.migrated++
    } catch (e) {
      console.log(`✗  ${e.message}`)
      stats.stories_media_url.failed++
      failures.push({ column: 'stories.media_url', id: row.id, url: url.slice(0, 90), reason: String(e.message).slice(0, 140) })
    }
    await sleep(120)
  }
  if (n === 0) console.log('  (all already migrated or no Supabase Storage URLs)')
}

// ─── Summary table ────────────────────────────────────────────────────────────

function printSummary() {
  const W = 66
  const bar  = c => c.repeat(W)
  const row  = s => `║ ${s.padEnd(W - 2)} ║`

  console.log(`\n╔${bar('═')}╗`)
  console.log(row('  Migration Summary'))
  console.log(`╠${bar('═')}╣`)

  const entries = [
    ['profiles.avatar_url',          'avatar_url'],
    ['profiles.discovery_card_urls', 'discovery_card_urls'],
    ['stories.media_url',            'stories_media_url'],
  ]
  const total = { migrated: 0, skipped: 0, failed: 0 }

  for (const [label, key] of entries) {
    const s = stats[key]
    const line = `  ${label.padEnd(36)} migrated ${String(s.migrated).padStart(4)}  skipped ${String(s.skipped).padStart(4)}  failed ${String(s.failed).padStart(4)}`
    console.log(row(line))
    total.migrated += s.migrated
    total.skipped  += s.skipped
    total.failed   += s.failed
  }

  console.log(`╠${bar('═')}╣`)
  const totLine = `  ${'TOTAL'.padEnd(36)} migrated ${String(total.migrated).padStart(4)}  skipped ${String(total.skipped).padStart(4)}  failed ${String(total.failed).padStart(4)}`
  console.log(row(totLine))
  console.log(`╚${bar('═')}╝`)

  if (failures.length > 0) {
    console.log(`\n── ${failures.length} failure(s) ──────────────────────────────────────────────`)
    for (const f of failures) {
      console.log(`  column : ${f.column}`)
      console.log(`  id     : ${f.id}`)
      console.log(`  url    : ${f.url}`)
      console.log(`  reason : ${f.reason}`)
      console.log()
    }
  } else {
    console.log('\n✓ No failures.')
  }

  if (total.migrated > 0) {
    console.log('ℹ  Supabase Storage originals are untouched. Remove them separately once the migration is verified.')
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n╔══════════════════════════════════════════════════════════════════╗')
  console.log('║         CollabX → Cloudflare Images Migration                    ║')
  console.log('╚══════════════════════════════════════════════════════════════════╝')
  console.log(`  Supabase : ${SUPABASE_URL}`)
  console.log(`  CF acct  : ${CF_ACCOUNT_ID}`)
  console.log(`  CF token : ${CF_IMAGES_TOKEN.slice(0, 12)}… (${CF_TOKEN_SOURCE})`)

  await migrateAvatarUrls()
  await migrateCardUrls()
  await migrateStoryMedia()
  printSummary()
}

main().catch(e => {
  console.error('\n❌ Fatal:', e.message ?? e)
  process.exit(1)
})
