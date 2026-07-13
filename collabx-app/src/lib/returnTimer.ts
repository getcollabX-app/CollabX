// TEMP TIMING — return + rebuild timing; console + on-screen overlay

interface Mark { stage: string; t: number; meta: Record<string, unknown> | null }

const _raw: Mark[] = []
let _resetAt = 0
// Monotonic from first mark ever — overlay always shows elapsed since session start.
let _sessionStart = 0

// ── On-screen overlay (persists across navigations; tap header to dismiss) ────
let _overlay: HTMLDivElement | null = null

function _ensureOverlay(): HTMLDivElement | null {
  if (typeof document === 'undefined') return null
  if (_overlay && document.body.contains(_overlay)) return _overlay
  const ov = document.createElement('div')
  ov.id = 'cx-timing-overlay'
  ov.style.cssText =
    'position:fixed;top:0;left:0;right:0;z-index:99999;' +
    'background:rgba(0,0,0,0.88);color:#4ade80;font:11px/1.6 monospace;' +
    'padding:0 8px 4px;max-height:45vh;overflow-y:auto;' +
    'pointer-events:auto;box-sizing:border-box;-webkit-overflow-scrolling:touch;'
  const header = document.createElement('div')
  header.style.cssText =
    'color:#94a3b8;border-bottom:1px solid #1e293b;padding:3px 0 2px;' +
    'cursor:pointer;user-select:none;-webkit-user-select:none;'
  header.textContent = '// CX TIMING  tap to dismiss'
  header.addEventListener('click', () => { ov.remove(); _overlay = null })
  ov.appendChild(header)
  document.body.appendChild(ov)
  _overlay = ov
  return ov
}

function _appendLine(text: string, color?: string) {
  if (typeof window === 'undefined') return
  const ov = _ensureOverlay()
  if (!ov) return
  const el = document.createElement('div')
  el.textContent = text
  if (color) el.style.color = color
  ov.appendChild(el)
  ov.scrollTop = ov.scrollHeight
}

// ── Public API ────────────────────────────────────────────────────────────────

export const returnTimer = {
  mark(stage: string, meta?: Record<string, unknown> | null) {
    if (typeof window === 'undefined') return
    const now = performance.now()
    if (!_sessionStart) _sessionStart = now  // monotonic anchor — set once, never changed
    _raw.push({ stage, t: now, meta: meta ?? null })

    // Overlay always shows time since session start (monotonic, never resets).
    const overlayRel = `+${((now - _sessionStart) / 1000).toFixed(2)}s`
    const metas = meta
      ? ' ' + Object.entries(meta).map(([k, v]) => `${k}=${v}`).join(' ')
      : ''

    const isRebuild = stage.startsWith('rebuild') ||
      stage === 'auth-relistened' ||
      stage === 'realtime-reconnected-dispatched'
    const isTimeout = stage.includes('timeout')
    const color = isTimeout ? '#f87171' : isRebuild ? '#fb923c' : undefined

    _appendLine(`${overlayRel} ${stage}${metas}`, color)

    if (stage === 'nav-refetch-done' || stage === 'refetch-done') _logConsole()
  },

  reset() {
    _raw.length = 0
    _resetAt = typeof window !== 'undefined' ? performance.now() : 0
    // Overlay: separator line only — never clears the history (persists across returns)
    _appendLine('─── return ───', '#64748b')
  },
}

// ── Console summary (fires on refetch-done) ───────────────────────────────────
// Console uses reset-relative timing (shows deltas within the return sequence).

function _logConsole() {
  const anchor = _raw.find(m => m.stage === 'visible' || m.stage === 'rebuild-start')
  if (!anchor) return
  const v = anchor.t
  const d = _raw.find(m =>
    m.stage === 'recovered-dispatched' || m.stage === 'rebuild-swapped',
  )?.t
  const r = _raw.find(m =>
    m.stage === 'nav-refetch-done' || m.stage === 'refetch-done',
  )?.t
  console.group('[CX TIMING] return chain')
  for (const m of _raw) {
    const metas = m.meta
      ? ' ' + Object.entries(m.meta).map(([k, val]) => `${k}=${val}`).join(' ')
      : ''
    console.log(`  +${(m.t - v).toFixed(1)}ms  ${m.stage}${metas}`)
  }
  if (d != null) console.log(`  anchor→swapped: ${(d - v).toFixed(1)}ms`)
  if (d != null && r != null) console.log(`  swapped→done: ${(r - d).toFixed(1)}ms`)
  if (r != null) console.log(`  total: ${(r - v).toFixed(1)}ms`)
  console.groupEnd()
}
