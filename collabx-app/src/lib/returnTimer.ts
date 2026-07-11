// TEMP TIMING — measures tab-return → refetch chain; remove when lag is resolved

type Mark = { stage: string; delta: number; meta: Record<string, unknown> | null }

const _raw: { stage: string; t: number; meta: Record<string, unknown> | null }[] = []

export const returnTimer = {
  mark(stage: string, meta?: Record<string, unknown> | null) {
    if (typeof window === 'undefined') return
    _raw.push({ stage, t: performance.now(), meta: meta ?? null })
    if (stage === 'refetch-done') _fire()
  },

  reset() {
    _raw.length = 0
  },
}

function _fire() {
  const visible = _raw.find(m => m.stage === 'visible')
  if (!visible) return // not a return-triggered refetch — skip
  const v = visible.t
  const d = _raw.find(m => m.stage === 'recovered-dispatched')?.t
  const r = _raw.find(m => m.stage === 'refetch-done')?.t
  const marks: Mark[] = _raw.map(m => ({ stage: m.stage, delta: +(m.t - v).toFixed(1), meta: m.meta }))
  window.dispatchEvent(new CustomEvent('cx-return-timing', {
    detail: {
      marks,
      visToDispatched: d != null ? +((d - v).toFixed(1)) : null,
      dispToRefetch:   d != null && r != null ? +((r - d).toFixed(1)) : null,
      visToRefetch:    r != null ? +((r - v).toFixed(1)) : null,
    },
  }))
}
