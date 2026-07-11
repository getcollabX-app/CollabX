/**
 * dump-schema.mjs
 *
 * Read-only schema snapshot for the collabX Supabase project.
 * Queries information_schema + pg_catalog via the PostgREST REST API.
 * Outputs a human-readable Markdown file at supabase/schema/snapshot.md.
 *
 * Zero DDL / DML — pure SELECTs only.
 *
 * Run with:
 *   node scripts/dump-schema.mjs
 *
 * Requires Node ≥ 18 (native fetch).
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

// ─── Resolve paths ─────────────────────────────────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

// ─── Parse .env.local ──────────────────────────────────────────────────────────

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

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
}

const REST_BASE = `${SUPABASE_URL}/rest/v1`

// ─── Fetch helpers ─────────────────────────────────────────────────────────────

async function pgRest(table, params = {}, schema = 'public') {
  const url = new URL(`${REST_BASE}/${table}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const headers = {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    'Accept-Profile': schema,
    Accept: 'application/json',
    Prefer: 'count=none',
  }
  const res = await fetch(url.toString(), { headers })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`POST ${table} [${schema}] → ${res.status}: ${text}`)
  }
  return res.json()
}

function h1(t) { return `\n# ${t}\n` }
function h2(t) { return `\n## ${t}\n` }
function h3(t) { return `\n### ${t}\n` }

// ─── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const lines = []
  lines.push(`# CollabX Schema Snapshot`)
  lines.push(``)
  lines.push(`Generated: ${new Date().toISOString()}`)
  lines.push(`Source: Supabase project at ${SUPABASE_URL}`)
  lines.push(``)

  // ── 1. Columns (information_schema) ────────────────────────────────────────

  console.log('Fetching columns…')
  const columns = await pgRest('columns', {
    table_schema: 'eq.public',
    order: 'table_name,ordinal_position',
    select: 'table_name,column_name,ordinal_position,column_default,is_nullable,data_type,character_maximum_length,udt_name',
    limit: '2000',
  }, 'information_schema')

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

  // ── 2. Constraints (information_schema) ────────────────────────────────────

  console.log('Fetching table constraints…')
  const tableConstraints = await pgRest('table_constraints', {
    constraint_schema: 'eq.public',
    order: 'table_name,constraint_name',
    select: 'table_name,constraint_name,constraint_type',
    limit: '2000',
  }, 'information_schema')

  console.log('Fetching check constraints…')
  const checkConstraints = await pgRest('check_constraints', {
    constraint_schema: 'eq.public',
    select: 'constraint_name,check_clause',
    limit: '500',
  }, 'information_schema')

  const checkByName = {}
  for (const c of checkConstraints) checkByName[c.constraint_name] = c.check_clause

  console.log('Fetching referential constraints…')
  const refConstraints = await pgRest('referential_constraints', {
    constraint_schema: 'eq.public',
    select: 'constraint_name,unique_constraint_name,match_option,update_rule,delete_rule',
    limit: '500',
  }, 'information_schema')

  const refByName = {}
  for (const r of refConstraints) refByName[r.constraint_name] = r

  lines.push(h1('Constraints'))
  lines.push('| Table | Name | Type | Detail |')
  lines.push('|-------|------|------|--------|')

  for (const c of tableConstraints) {
    let detail = ''
    if (c.constraint_type === 'CHECK') {
      detail = checkByName[c.constraint_name] ?? ''
    } else if (c.constraint_type === 'FOREIGN KEY') {
      const r = refByName[c.constraint_name]
      if (r) detail = `→ ${r.unique_constraint_name} | on_update: ${r.update_rule} | on_delete: ${r.delete_rule}`
    }
    lines.push(`| ${c.table_name} | \`${c.constraint_name}\` | ${c.constraint_type} | ${detail} |`)
  }

  // ── 3. RLS Policies (pg_catalog) ────────────────────────────────────────────

  console.log('Fetching RLS policies…')
  // pg_policies is a pg_catalog view — use the pg_catalog Accept-Profile
  const policies = await pgRest('pg_policies', {
    schemaname: 'eq.public',
    order: 'tablename,policyname',
    select: 'schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check',
    limit: '500',
  }, 'pg_catalog')

  lines.push(h1('RLS Policies'))

  let lastTable = ''
  for (const p of policies) {
    if (p.tablename !== lastTable) {
      lines.push(h2(p.tablename))
      lastTable = p.tablename
    }
    lines.push(h3(`${p.policyname} (${p.cmd})`))
    lines.push(`- **Permissive:** ${p.permissive}`)
    lines.push(`- **Roles:** ${(p.roles ?? []).join(', ')}`)
    if (p.qual) lines.push(`- **USING:** \`${p.qual}\``)
    if (p.with_check) lines.push(`- **WITH CHECK:** \`${p.with_check}\``)
  }

  // ── 4. Functions (information_schema routines) ──────────────────────────────

  console.log('Fetching routines…')
  const routines = await pgRest('routines', {
    routine_schema: 'eq.public',
    order: 'routine_name',
    select: 'routine_name,routine_type,data_type,security_type,is_deterministic,routine_definition',
    limit: '500',
  }, 'information_schema')

  console.log('Fetching routine parameters…')
  const params = await pgRest('parameters', {
    specific_schema: 'eq.public',
    order: 'specific_name,ordinal_position',
    select: 'specific_name,parameter_name,ordinal_position,parameter_mode,data_type,udt_name',
    limit: '2000',
  }, 'information_schema')

  const paramsByRoutine = {}
  for (const param of params) {
    if (!paramsByRoutine[param.specific_name]) paramsByRoutine[param.specific_name] = []
    paramsByRoutine[param.specific_name].push(param)
  }

  lines.push(h1('Functions & Procedures'))

  for (const r of routines) {
    const routineParams = paramsByRoutine[r.routine_name] ?? []
    const sig = routineParams
      .sort((a, b) => a.ordinal_position - b.ordinal_position)
      .map(p => `${p.parameter_mode} ${p.parameter_name ?? ''} ${p.udt_name}`.trim())
      .join(', ')

    lines.push(h2(`${r.routine_name}(${sig})`))
    lines.push(`- **Type:** ${r.routine_type}`)
    lines.push(`- **Returns:** ${r.data_type}`)
    lines.push(`- **Security:** ${r.security_type}`)
    lines.push(`- **Deterministic:** ${r.is_deterministic}`)
    if (r.routine_definition) {
      lines.push(``)
      lines.push('```sql')
      lines.push(r.routine_definition)
      lines.push('```')
    }
  }

  // ── Write output ────────────────────────────────────────────────────────────

  const outDir = join(ROOT, 'supabase', 'schema')
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true })

  const outPath = join(outDir, 'snapshot.md')
  writeFileSync(outPath, lines.join('\n'), 'utf8')
  console.log(`\nSchema snapshot written to supabase/schema/snapshot.md (${lines.length} lines)`)
}

main().catch(err => {
  console.error('dump-schema failed:', err)
  process.exit(1)
})
