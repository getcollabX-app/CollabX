// TEMP TIMING — measures tab-return → refetch chain; console-only

const _raw: { stage: string; t: number; meta: Record<string, unknown> | null }[] = []

export const returnTimer = {
  mark(stage: string, meta?: Record<string, unknown> | null) {
    if (typeof window === 'undefined') return
    _raw.push({ stage, t: performance.now(), meta: meta ?? null })
    if (stage === 'refetch-done') _log()
  },

  reset() {
    _raw.length = 0
  },
}

function _log() {
  const visible = _raw.find(m => m.stage === 'visible')
  if (!visible) return
  const v = visible.t
  const d = _raw.find(m => m.stage === 'recovered-dispatched')?.t
  const r = _raw.find(m => m.stage === 'refetch-done')?.t
  console.group('[CX TIMING] tab-return chain')
  for (const m of _raw) {
    const metas = m.meta ? ' ' + Object.entries(m.meta).map(([k, val]) => `${k}=${val}`).join(' ') : ''
    console.log(`  +${(m.t - v).toFixed(1)}ms  ${m.stage}${metas}`)
  }
  if (d != null) console.log(`  vis→dispatched: ${(d - v).toFixed(1)}ms`)
  if (d != null && r != null) console.log(`  dispatched→done: ${(r - d).toFixed(1)}ms`)
  if (r != null) console.log(`  vis→done total: ${(r - v).toFixed(1)}ms`)
  console.groupEnd()
}
