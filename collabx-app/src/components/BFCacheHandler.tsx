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
      if (!e.persisted) return
      // Page restored from BFCache or iOS process-kill snapshot — always reload.
      // Covers: short external-redirect returns, and the 2hr+ background case where
      // iOS kills the PWA process and restores a frozen layout on reopen.
      sessionStorage.removeItem('cx_ext_redirect')
      window.location.reload()
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [])

  return null
}
