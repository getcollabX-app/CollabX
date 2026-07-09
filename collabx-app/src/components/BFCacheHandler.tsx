'use client'

import { useState, useEffect } from 'react'

export default function BFCacheHandler() {
  const [diagVp, setDiagVp] = useState<{ vvp: number | null; inner: number; client: number } | null>(null) // TEMP DIAG

  useEffect(() => {
    // Track max seen innerHeight for the safety-net fallback; clear fallback guard on fresh load
    const prev = parseInt(sessionStorage.getItem('cx_max_inner_h') ?? '0', 10)
    const cur = window.innerHeight
    if (cur > prev) sessionStorage.setItem('cx_max_inner_h', String(cur))
    sessionStorage.removeItem('cx_bfcache_fallback_guard')
  }, [])

  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      const vvp = window.visualViewport?.height ?? null // TEMP DIAG
      const inner = window.innerHeight // TEMP DIAG
      const client = document.documentElement.clientHeight // TEMP DIAG
      console.log('[BFCache] pageshow persisted=' + e.persisted, 'vvp=' + (vvp ?? 'n/a'), 'inner=' + inner, 'client=' + client) // TEMP DIAG

      if (!e.persisted) return

      setDiagVp({ vvp, inner, client }) // TEMP DIAG

      // Primary path: deterministic flag set by goExternal() before every external redirect
      const flagged = sessionStorage.getItem('cx_ext_redirect')
      if (flagged) {
        sessionStorage.removeItem('cx_ext_redirect') // clear before reload — loop-safe by design
        window.location.reload()
        return
      }

      // Safety-net: catches unflagged bfcache corruption (target=_blank, future integrations)
      if (
        document.visibilityState === 'visible' &&
        window.visualViewport &&
        Math.abs(inner - window.visualViewport.height) === 0 &&
        inner < 500
      ) {
        const maxH = parseInt(sessionStorage.getItem('cx_max_inner_h') ?? '0', 10)
        if (maxH > 500 && !sessionStorage.getItem('cx_bfcache_fallback_guard')) {
          sessionStorage.setItem('cx_bfcache_fallback_guard', '1')
          window.location.reload()
        }
      }
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [])

  if (!diagVp) return null // TEMP DIAG

  // TEMP DIAG overlay — tap to dismiss
  return (
    <div
      onClick={() => setDiagVp(null)}
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999,
        background: 'rgba(0,0,0,0.82)', padding: '10px 14px 12px', cursor: 'pointer',
      }}
    >
      <pre style={{ margin: 0, fontFamily: 'monospace', fontSize: '11px', color: '#4ade80', lineHeight: 1.6, whiteSpace: 'pre' }}>{[
        '[TEMP DIAG] pageshow persisted=true',
        `vvp.h   = ${diagVp.vvp ?? 'n/a'}`,
        `inner   = ${diagVp.inner}`,
        `client  = ${diagVp.client}`,
        `inner-vvp  = ${diagVp.vvp != null ? diagVp.inner - diagVp.vvp : 'n/a'}`,
        `client-vvp = ${diagVp.vvp != null ? diagVp.client - diagVp.vvp : 'n/a'}`,
        'tap to dismiss',
      ].join('\n')}</pre>
    </div>
  )
}
