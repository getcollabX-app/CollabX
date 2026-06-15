'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'

export default function HomePage() {
  const { loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading) router.replace('/discover')
  }, [loading, router])

  return (
    <div style={{
      minHeight: '100vh',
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
