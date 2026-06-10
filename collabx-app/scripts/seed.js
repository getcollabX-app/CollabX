/**
 * CollabX dev seed script
 * Creates 100 loginnable creators + 50 loginnable fans via Supabase Admin API.
 *
 * Usage:  node scripts/seed.js
 * Reads:  NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.local
 */

const { createClient } = require('@supabase/supabase-js')
const fs   = require('fs')
const path = require('path')

// ── env ──────────────────────────────────────────────────────────────────────

function loadEnv() {
  const file = path.join(__dirname, '..', '.env.local')
  const lines = fs.readFileSync(file, 'utf8').split('\n')
  const env = {}
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    env[line.slice(0, eq).trim()] = line.slice(eq + 1).trim()
  }
  return env
}

const env = loadEnv()
const SUPABASE_URL      = env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY  = env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

// ── static data ──────────────────────────────────────────────────────────────

const CITIES = ['LA', 'NYC', 'Miami', 'Atlanta', 'Vegas', 'Chicago', 'Austin', 'Seattle', 'Denver', 'DC']
const LOCATIONS = {
  LA: 'Los Angeles, CA', NYC: 'New York, NY', Miami: 'Miami, FL',
  Atlanta: 'Atlanta, GA', Vegas: 'Las Vegas, NV', Chicago: 'Chicago, IL',
  Austin: 'Austin, TX', Seattle: 'Seattle, WA', Denver: 'Denver, CO', DC: 'Washington, DC',
}

const ALL_CATEGORIES = [
  'Solo', 'Couples', 'Roleplay', 'Outdoor', 'Lifestyle', 'Studio/Pro',
  'Custom', 'BDSM & Dom', 'Fetish & Kink', 'GG', 'GB',
]

// Distinct stage-name first/last pools so creator + fan emails never collide
const CREATOR_FIRST = [
  'Jade', 'Raven', 'Nova', 'Stella', 'Luna', 'Aurora', 'Ivy', 'Scarlett', 'Violet', 'Ember',
  'Phoenix', 'Lyric', 'River', 'Sage', 'Zara', 'Maya', 'Aria', 'Cleo', 'Mila', 'Sofia',
  'Avery', 'Jordan', 'Morgan', 'Quinn', 'Cameron', 'Blake', 'Drew', 'Reese', 'Sloane', 'Piper',
  'Marcus', 'Kai', 'Jace', 'Theo', 'Zion', 'Roman', 'Leo', 'Dante', 'Ace', 'Knox',
  'Sienna', 'Willow', 'Hazel', 'Iris', 'Celeste', 'Demi', 'Sasha', 'Naomi', 'Lena', 'Tess',
  'Caden', 'Jaxon', 'Easton', 'Holden', 'Colton', 'Beau', 'Reid', 'Cruz', 'Nico', 'Axel',
  'Briar', 'Fern', 'Wren', 'Lark', 'Storm', 'Reign', 'Blaze', 'Chase', 'Cole', 'Brock',
  'Amara', 'Nyla', 'Kira', 'Zoe', 'Vivi', 'Rae', 'Elle', 'Bea', 'Nora', 'Tatum',
  'Elias', 'Cyrus', 'Ezra', 'Arlo', 'Felix', 'Hugo', 'Matteo', 'Lucian', 'Soren', 'Levi',
  'Juniper', 'Harlow', 'Lennox', 'Onyx', 'Poet', 'Vale', 'Indigo', 'Soleil', 'Remy', 'Ash',
]

const CREATOR_LAST = [
  'Monroe', 'Vega', 'Fox', 'Stone', 'Steele', 'Cross', 'West', 'Black', 'Love', 'Rose',
  'Hart', 'Lane', 'Blaze', 'Reed', 'Kane', 'Wilde', 'Knight', 'Rivers', 'Hollis', 'Slade',
  'Frost', 'Drake', 'Reign', 'Summers', 'Woods', 'Clarke', 'Vaughn', 'Blair', 'Pierce', 'Holt',
  'Crane', 'Mercer', 'Rhodes', 'Starr', 'Powers', 'Sparks', 'Blaine', 'Sterling', 'Sinclair', 'Voss',
  'Ashby', 'Colt', 'Storm', 'Dusk', 'Chase', 'Nova', 'Rowe', 'Hale', 'Shore', 'Banks',
]

const FAN_FIRST = [
  'Mike', 'Sarah', 'James', 'Emily', 'Chris', 'Jessica', 'Tyler', 'Ashley', 'Brandon', 'Amanda',
  'Kevin', 'Stephanie', 'David', 'Rachel', 'Justin', 'Lauren', 'Ryan', 'Megan', 'Eric', 'Brittany',
  'Daniel', 'Nicole', 'Andrew', 'Heather', 'Matthew', 'Amber', 'Joshua', 'Rebecca', 'Nathan', 'Kayla',
  'Adam', 'Hannah', 'Sean', 'Chelsea', 'Kyle', 'Samantha', 'Derek', 'Monica', 'Jason', 'Tiffany',
  'Aaron', 'Vanessa', 'Patrick', 'Crystal', 'Brett', 'Natalie', 'Greg', 'Cassandra', 'Troy', 'Diana',
]

const FAN_LAST = [
  'Johnson', 'Lee', 'Williams', 'Brown', 'Davis', 'Miller', 'Wilson', 'Moore', 'Taylor', 'Anderson',
  'Thomas', 'Jackson', 'White', 'Harris', 'Martin', 'Thompson', 'Garcia', 'Martinez', 'Robinson', 'Clark',
  'Rodriguez', 'Lewis', 'Walker', 'Hall', 'Allen', 'Young', 'Hernandez', 'Wright', 'Scott', 'Torres',
  'Nguyen', 'Hill', 'Flores', 'Green', 'Adams', 'Nelson', 'Baker', 'Rivera', 'Campbell', 'Mitchell',
  'Carter', 'Roberts', 'Gomez', 'Phillips', 'Evans', 'Turner', 'Diaz', 'Parker', 'Coleman', 'Perez',
]

const CREATOR_BIOS = [
  "LA-based lifestyle creator with a passion for authentic connections and premium content. Specializing in upscale brand partnerships that resonate with discerning audiences. Five years of experience across editorial, commercial, and social campaigns.",
  "NYC fashion and culture creator bringing editorial-grade visuals to every project. Fluent in trend-forward aesthetics and brand storytelling. Available for exclusive engagements with a 48-hour turnaround.",
  "Miami-born content creator known for sun-drenched visuals and high energy. My work sits at the intersection of luxury lifestyle and real-life authenticity. Consistently delivering top-tier content that converts.",
  "Atlanta native with deep roots in Southern culture and modern creativity. Specializing in lifestyle, beauty, and entertainment content. Flexible scheduling and a genuinely collaborative approach.",
  "Vegas-based performer and creator bringing high-production energy to every collab. Experienced in both intimate editorial and large-scale campaigns. Known for reliability, creativity, and going above and beyond.",
  "Chicago creator with a distinct aesthetic built over six years in fashion and lifestyle. Bringing Midwest warmth with big-city polish to every collaboration. Strong engagement across the 18–35 demographic.",
  "Austin creative with a background in independent film and content production. My work blends cinematic quality with authentic storytelling audiences trust. Open to long-term brand partnerships.",
  "Seattle-based artist with a moody, editorial eye. Specializing in alternative aesthetics and niche community content. Known for distinctive visuals and meticulous attention to detail.",
  "Denver outdoor and adventure creator capturing the lifestyle brands aspire to. High-energy presence with a loyal community built on genuine interaction. Available for travel campaigns and on-location shoots.",
  "DC-based creator bridging culture, politics, and lifestyle in compelling content. Sophisticated aesthetic with cross-demographic appeal. Experience with both national brands and boutique collaborations.",
  "Professional creator with eight years of experience across multiple platforms and content verticals. Collaborative, punctual, and committed to delivering exactly what brands need.",
  "Bilingual creator (English/Spanish) reaching audiences across cultural lines. Specializing in lifestyle, beauty, and cultural content that resonates with diverse communities.",
  "High-end lifestyle creator whose content achieves above-average engagement. Known for meticulous set design, lighting, and post-production quality. Selective partnerships, exceptional results.",
  "Veteran creator with a catalogue of successful brand partnerships across fashion, wellness, and entertainment categories. Strong personal brand with clearly defined audience demographics.",
  "Up-and-coming talent with rapid audience growth and a fresh, contemporary aesthetic. My content blends humor, authenticity, and aspirational lifestyle in ways brands find immediately compelling.",
]

const FAN_BIOS = [
  'Just here to discover amazing creators and support great content.',
  'Love following creators who keep it real. Always looking for the next big thing.',
  'Collector of experiences. Fan of authentic storytelling and real personalities.',
  'Fitness, travel, and lifestyle fan. Here to support creators doing it right.',
  'Music lover and culture enthusiast exploring the best creators on the platform.',
  'Long-time content consumer who finally made an account. Completely worth it.',
  'Supporting independent creators one booking at a time.',
  'Into fitness, food, and fashion. Found my community here.',
  'Avid consumer of lifestyle and entertainment content.',
  'New here but already obsessed. The creator community is unmatched.',
]

// ── helpers ──────────────────────────────────────────────────────────────────

const ri = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min
const rb = () => Math.random() > 0.5
const rp = arr => arr[Math.floor(Math.random() * arr.length)]

function rSample(arr, min, max) {
  return [...arr].sort(() => Math.random() - 0.5).slice(0, ri(min, max))
}

function toEmail(first, last) {
  const f = first.toLowerCase().replace(/[^a-z]/g, '')
  const l = last.toLowerCase().replace(/[^a-z]/g, '')
  return `${f}.${l}@collabx.test`
}

// Track issued emails so duplicates get a numeric suffix
const issuedEmails = new Set()
function uniqueEmail(base) {
  if (!issuedEmails.has(base)) { issuedEmails.add(base); return base }
  let i = 2
  while (issuedEmails.has(`${base.replace('@', `${i}@`)}`)) i++
  const unique = base.replace('@', `${i}@`)
  issuedEmails.add(unique)
  return unique
}

// ── creator factory ───────────────────────────────────────────────────────────

function creatorData(i) {
  const first    = CREATOR_FIRST[i % CREATOR_FIRST.length]
  const last     = CREATOR_LAST[i % CREATOR_LAST.length]
  const city     = CITIES[i % CITIES.length]
  const baseRate = ri(200, 2000)
  const rates    = [{ amount: baseRate, unit: 'session', label: '/session' }]
  if (rb()) {
    const u = rp(['hr', 'day'])
    rates.push({ amount: u === 'hr' ? ri(80, 500) : ri(800, 3500), unit: u, label: `/${u}` })
  }
  return {
    displayName:  `${first} ${last}`,
    email:        uniqueEmail(toEmail(first, last)),
    city,
    location:     LOCATIONS[city],
    userType:     i % 2 === 0 ? 'creator' : 'verified_creator',
    baseRate,
    bio:          CREATOR_BIOS[i % CREATOR_BIOS.length],
    travelWilling: rb(),
    avatarUrl:    `https://i.pravatar.cc/300?img=${(i % 70) + 1}`,
    categories:   rSample(ALL_CATEGORIES, 2, 4),
    rates,
  }
}

// ── fan factory ───────────────────────────────────────────────────────────────

function fanData(i) {
  const first = FAN_FIRST[i % FAN_FIRST.length]
  const last  = FAN_LAST[i % FAN_LAST.length]
  const city  = CITIES[i % CITIES.length]
  return {
    displayName:  `${first} ${last}`,
    email:        uniqueEmail(toEmail(first, last)),
    city,
    location:     LOCATIONS[city],
    bio:          FAN_BIOS[i % FAN_BIOS.length],
    avatarUrl:    `https://i.pravatar.cc/300?img=${(i % 50) + 1}`,
  }
}

// ── create functions ──────────────────────────────────────────────────────────

async function createCreator(d) {
  const { data: auth, error: authErr } = await supabase.auth.admin.createUser({
    email: d.email,
    password: 'TestPass123!',
    email_confirm: true,
  })
  if (authErr) throw new Error(`auth: ${authErr.message}`)

  const uid = auth.user.id

  const { error: profErr } = await supabase.from('profiles').insert({
    id:             uid,
    display_name:   d.displayName,
    bio:            d.bio,
    location:       d.location,
    city:           d.city,
    user_type:      d.userType,
    base_rate:      d.baseRate,
    travel_willing: d.travelWilling,
    avatar_url:     d.avatarUrl,
    rates:          d.rates,
  })
  if (profErr) {
    await supabase.auth.admin.deleteUser(uid)
    throw new Error(`profile: ${profErr.message}`)
  }

  const { error: listErr } = await supabase.from('creator_listings').insert({
    profile_id:      uid,
    categories:      d.categories,
    visible:         true,
    accept_bookings: rb(),
    setup_complete:  true,
    boost_credits:   50,
  })
  if (listErr) {
    await supabase.auth.admin.deleteUser(uid)
    throw new Error(`listing: ${listErr.message}`)
  }
}

async function createFan(d) {
  const { data: auth, error: authErr } = await supabase.auth.admin.createUser({
    email: d.email,
    password: 'TestPass123!',
    email_confirm: true,
  })
  if (authErr) throw new Error(`auth: ${authErr.message}`)

  const uid = auth.user.id

  const { error: profErr } = await supabase.from('profiles').insert({
    id:           uid,
    display_name: d.displayName,
    bio:          d.bio,
    location:     d.location,
    city:         d.city,
    user_type:    'user',
    avatar_url:   d.avatarUrl,
  })
  if (profErr) {
    await supabase.auth.admin.deleteUser(uid)
    throw new Error(`profile: ${profErr.message}`)
  }
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  const fansOnly = process.argv.includes('--fans-only')
  const totalExpected = fansOnly ? 50 : 150

  console.log(`CollabX seed — creating ${fansOnly ? '50 fans only' : '100 creators + 50 fans'}\n`)

  let cOk = 0, cFail = 0, fOk = 0, fFail = 0

  // Pre-generate all data so uniqueEmail deduplication runs up-front
  const creators = fansOnly ? [] : Array.from({ length: 100 }, (_, i) => creatorData(i))
  const fans     = Array.from({ length: 50 }, (_, i) => fanData(i))

  if (!fansOnly) {
    console.log('── Creators ─────────────────────────────────────')
    for (let i = 0; i < creators.length; i++) {
      const d = creators[i]
      try {
        await createCreator(d)
        cOk++
        console.log(`  ✓ ${cOk.toString().padStart(3)}/100  ${d.displayName}  <${d.email}>`)
      } catch (err) {
        cFail++
        console.log(`  ✗ FAIL ${i + 1}/100  ${d.displayName}  — ${err.message}`)
      }
    }
    console.log('')
  }

  console.log('── Fans ─────────────────────────────────────────')
  for (let i = 0; i < fans.length; i++) {
    const d = fans[i]
    try {
      await createFan(d)
      fOk++
      console.log(`  ✓ ${fOk.toString().padStart(2)}/50   ${d.displayName}  <${d.email}>`)
    } catch (err) {
      fFail++
      console.log(`  ✗ FAIL ${i + 1}/50   ${d.displayName}  — ${err.message}`)
    }
  }

  const total = cOk + fOk
  const totalFail = cFail + fFail
  console.log('\n── Summary ──────────────────────────────────────')
  if (!fansOnly) console.log(`  Creators : ${cOk} succeeded, ${cFail} failed`)
  console.log(`  Fans     : ${fOk} succeeded, ${fFail} failed`)
  console.log(`  Total    : ${total} / ${totalExpected} created${totalFail > 0 ? `  (${totalFail} failed — check logs above)` : '  ✓'}`)
  console.log('\nAll test accounts use password: TestPass123!')
}

main().catch(err => { console.error('Fatal:', err.message); process.exit(1) })
