'use client'

import { useEffect } from 'react'

export default function BFCacheHandler() {
  useEffect(() => {
    // Track max seen innerHeight for the safety-net fallback; clear fallback guard on fresh load
    const prev = parseInt(sessionStorage.getItem('cx_max_inner_h') ?? '0', 10)
    const cur = window.innerHeight
    if (cur > prev) sessionStorage.setItem('cx_max_inner_h', String(cur))
    sessionStorage.removeItem('cx_bfcache_fallback_guard')
  }, [])

  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      const vvp = window.visualViewport?.height ?? null
      const inner = window.innerHeight
      const client = document.documentElement.clientHeight
      console.log('[BFCache] pageshow persisted=' + e.persisted, 'vvp=' + (vvp ?? 'n/a'), 'inner=' + inner, 'client=' + client)

      if (!e.persisted) return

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

  return null
}
