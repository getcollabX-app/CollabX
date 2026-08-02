'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'

const NON_RESTORABLE = [
  '/', '/dashboard', '/live', '/signin', '/signup', '/forgot-password',
  '/reset-password', '/studio/signup', '/payment', '/creator/setup', '/admin',
]

function safeRestoreTarget(value: string | null): string | null {
  if (!value?.startsWith('/') || value.startsWith('//')) return null
  try {
    const url = new URL(value, window.location.origin)
    if (url.origin !== window.location.origin) return null
    if (NON_RESTORABLE.some(path => url.pathname === path || url.pathname.startsWith(path + '/'))) return null
    return url.pathname + url.search
  } catch { return null }
}

export default function HomePage() {
  const { loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (loading) return
    let target = '/discover'
    if (new URLSearchParams(window.location.search).get('source') === 'pwa') {
      try {
        const saved = safeRestoreTarget(localStorage.getItem('cx_last_stable_route_v1'))
        if (saved) target = saved
      } catch {}
    }
    router.replace(target)
  }, [loading, router])

  return (
    <div style={{
      background: '#F5F0E8',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}>
      <img src="/fox-logo.png" width="120" height="120"
        style={{ objectFit: 'contain' }} alt="CollabX" />
    </div>
  )
}
