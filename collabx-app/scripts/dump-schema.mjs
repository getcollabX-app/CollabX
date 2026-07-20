/**
 * dump-schema.mjs
 *
 * Read-only schema snapshot for the collabX Supabase project.
 * Uses the Supabase Management API to run SQL against information_schema + pg_catalog.
 * Outputs a human-readable Markdown file at supabase/schema/snapshot.md.
 *
 * Zero DDL / DML — pure SELECTs only.
 *
 * Requires one extra env var in .env.local:
 *   SUPABASE_ACCESS_TOKEN=sbp_xxxxxxxxxxxx
 * Get it from: supabase.com → Account → Access Tokens → Generate new token
 *
 * Run with:
 *   node scripts/dump-schema.mjs
 *
 * Requires Node ≥ 18 (native fetch).
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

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
    ) val = val.slice(1, -1)
    vars[key] = val
  }
  return vars
}

const ENV = loadEnv()
const SUPABASE_URL    = ENV['NEXT_PUBLIC_SUPABASE_URL']
const ACCESS_TOKEN    = ENV['SUPABASE_ACCESS_TOKEN']

if (!SUPABASE_URL)   throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL in .env.local')
if (!ACCESS_TOKEN)   throw new Error(
  'Missing SUPABASE_ACCESS_TOKEN in .env.local\n' +
  'Get it from: supabase.com → Account → Access Tokens → Generate new token'
)

// Extract project ref from URL: https://{ref}.supabase.co
const PROJECT_REF = SUPABASE_URL.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1]
if (!PROJECT_REF) throw new Error('Could not parse project ref from SUPABASE_URL: ' + SUPABASE_URL)

const MGMT_BASE = `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`

async function sql(query) {
  const res = await fetch(MGMT_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`SQL query failed (${res.status}): ${text}\nQuery: ${query.slice(0, 200)}`)
  }
  return res.json()
}

function h1(t) { return `\n# ${t}\n` }
function h2(t) { return `\n## ${t}\n` }
function h3(t) { return `\n### ${t}\n` }

async function main() {
  const lines = []
  lines.push(`# CollabX Schema Snapshot`)
  lines.push(``)
  lines.push(`Generated: ${new Date().toISOString()}`)
  lines.push(`Project: ${PROJECT_REF}`)
  lines.push(``)

  // ── 1. Columns ──────────────────────────────────────────────────────────────

  console.log('Fetching columns…')
  const columns = await sql(`
    SELECT
      table_name,
      column_name,
      ordinal_position,
      column_default,
      is_nullable,
      data_type,
      character_maximum_length,
      udt_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position
  `)

  const byTable = {}
  for (const col of columns) {
    if (!byTable[col.table_name]) byTable[col.table_name] = []
    byTable[col.table_name].push(col)
  }

  lines.push(h1('Tables & Columns'))
  for (const tableName of Object.keys(byTable).sort()) {
    lines.push(h2(tableName))
    lines.push('| # | Column | Type | UDT | Nullable | Default |')
    lines.push('|---|--------|------|-----|----------|---------|')
    for (const c of byTable[tableName]) {
      const type = c.character_maximum_length
        ? `${c.data_type}(${c.character_maximum_length})`
        : c.data_type
      lines.push(`| ${c.ordinal_position} | \`${c.column_name}\` | ${type} | ${c.udt_name} | ${c.is_nullable} | ${c.column_default ?? ''} |`)
    }
  }

  // ── 2. Constraints ──────────────────────────────────────────────────────────

  console.log('Fetching constraints…')
  const constraints = await sql(`
    SELECT
      tc.table_name,
      tc.constraint_name,
      tc.constraint_type,
      cc.check_clause,
      rc.unique_constraint_name,
      rc.update_rule,
      rc.delete_rule
    FROM information_schema.table_constraints tc
    LEFT JOIN information_schema.check_constraints cc
      ON cc.constraint_schema = tc.constraint_schema AND cc.constraint_name = tc.constraint_name
    LEFT JOIN information_schema.referential_constraints rc
      ON rc.constraint_schema = tc.constraint_schema AND rc.constraint_name = tc.constraint_name
    WHERE tc.constraint_schema = 'public'
    ORDER BY tc.table_name, tc.constraint_type, tc.constraint_name
  `)

  lines.push(h1('Constraints'))
  lines.push('| Table | Name | Type | Detail |')
  lines.push('|-------|------|------|--------|')
  for (const c of constraints) {
    let detail = ''
    if (c.constraint_type === 'CHECK' && c.check_clause) detail = c.check_clause
    else if (c.constraint_type === 'FOREIGN KEY' && c.unique_constraint_name)
      detail = `→ ${c.unique_constraint_name} | on_update: ${c.update_rule} | on_delete: ${c.delete_rule}`
    lines.push(`| ${c.table_name} | \`${c.constraint_name}\` | ${c.constraint_type} | ${detail} |`)
  }

  // ── 3. RLS Policies ─────────────────────────────────────────────────────────

  console.log('Fetching RLS policies…')
  const policies = await sql(`
    SELECT
      schemaname,
      tablename,
      policyname,
      permissive,
      roles,
      cmd,
      qual,
      with_check
    FROM pg_policies
    WHERE schemaname = 'public'
    ORDER BY tablename, policyname
  `)

  lines.push(h1('RLS Policies'))
  let lastTable = ''
  for (const p of policies) {
    if (p.tablename !== lastTable) {
      lines.push(h2(p.tablename))
      lastTable = p.tablename
    }
    lines.push(h3(`${p.policyname} (${p.cmd})`))
    lines.push(`- **Permissive:** ${p.permissive}`)
    lines.push(`- **Roles:** ${Array.isArray(p.roles) ? p.roles.join(', ') : p.roles}`)
    if (p.qual)        lines.push(`- **USING:** \`${p.qual}\``)
    if (p.with_check)  lines.push(`- **WITH CHECK:** \`${p.with_check}\``)
  }

  // ── 4. Functions ─────────────────────────────────────────────────────────────

  console.log('Fetching functions…')
  const functions = await sql(`
    SELECT
      p.proname AS routine_name,
      pg_get_function_arguments(p.oid) AS arguments,
      pg_get_function_result(p.oid) AS return_type,
      l.lanname AS language,
      CASE p.prosecdef WHEN true THEN 'SECURITY DEFINER' ELSE 'SECURITY INVOKER' END AS security,
      p.provolatile AS volatility,
      pg_get_functiondef(p.oid) AS definition
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p')
    ORDER BY p.proname
  `)

  lines.push(h1('Functions & Procedures'))
  for (const f of functions) {
    lines.push(h2(`${f.routine_name}(${f.arguments})`))
    lines.push(`- **Returns:** ${f.return_type}`)
    lines.push(`- **Language:** ${f.language}`)
    lines.push(`- **Security:** ${f.security}`)
    lines.push(`- **Volatility:** ${{ i: 'IMMUTABLE', s: 'STABLE', v: 'VOLATILE' }[f.volatility] ?? f.volatility}`)
    if (f.definition) {
      lines.push(``)
      lines.push('```sql')
      lines.push(f.definition.trim())
      lines.push('```')
    }
  }

  // ── Write output ─────────────────────────────────────────────────────────────

  const outDir = join(ROOT, 'supabase', 'schema')
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true })

  const outPath = join(outDir, 'snapshot.md')
  writeFileSync(outPath, lines.join('\n'), 'utf8')
  console.log(`\nSchema snapshot written to supabase/schema/snapshot.md (${lines.length} lines)`)
}

main().catch(err => {
  console.error('dump-schema failed:', err.message)
  process.exit(1)
})
