'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

const ROUTE_KEY = 'cx_last_stable_route_v1'
const SCROLL_PREFIX = 'cx_scroll_v1:'
const NON_RESTORABLE = [
  '/', '/dashboard', '/live', '/signin', '/signup', '/forgot-password',
  '/reset-password', '/studio/signup', '/payment', '/creator/setup', '/admin',
]

function isRestorable(pathname: string): boolean {
  return !NON_RESTORABLE.some(path => pathname === path || pathname.startsWith(path + '/'))
}

export default function AppResumeState() {
  const pathname = usePathname()

  useEffect(() => {
    if (!isRestorable(pathname)) return
    try {
      localStorage.setItem(ROUTE_KEY, pathname + window.location.search)
      const saved = Number(localStorage.getItem(SCROLL_PREFIX + pathname) || '0')
      if (saved > 0) requestAnimationFrame(() => window.scrollTo({ top: saved, behavior: 'auto' }))
    } catch {}

    let frame = 0
    const persist = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        try { localStorage.setItem(SCROLL_PREFIX + pathname, String(window.scrollY)) } catch {}
      })
    }
    const onPageHide = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      try {
        localStorage.setItem(ROUTE_KEY, pathname + window.location.search)
        localStorage.setItem(SCROLL_PREFIX + pathname, String(window.scrollY))
      } catch {}
    }

    window.addEventListener('scroll', persist, { passive: true })
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('scroll', persist)
      window.removeEventListener('pagehide', onPageHide)
      onPageHide()
    }
  }, [pathname])

  return null
}
