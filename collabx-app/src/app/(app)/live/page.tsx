'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import Navbar from '@/components/layout/Navbar'

export default function LivePage() {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  if (loading) return null

  return (
    <div style={{ minHeight: '100vh', background: '#0A0908' }}>
      <Navbar />
      <div style={{
        paddingTop: '58px', display: 'flex', alignItems: 'center',
        justifyContent: 'center', minHeight: '100vh',
      }}>
        <div style={{ textAlign: 'center', padding: '40px 20px', maxWidth: '480px' }}>
          <div style={{ fontSize: '48px', marginBottom: '20px' }}>📡</div>
          <h1 style={{
            fontFamily: 'Cormorant Garamond, serif', fontSize: '36px',
            fontWeight: 600, color: '#F2EDE6', marginBottom: '12px',
          }}>
            Live is Coming Soon
          </h1>
          <p style={{ color: '#857D73', fontSize: '14px', lineHeight: 1.7, marginBottom: '28px' }}>
            Creators will be able to go live, accept tips, and take private
            booking requests in real time. We'll notify you when it launches.
          </p>
          <button
            onClick={() => router.push('/browse')}
            style={{
              padding: '11px 24px', borderRadius: '9px', fontSize: '13px',
              fontWeight: 500, border: '1px solid #2A2318',
              background: 'transparent', color: '#857D73', cursor: 'pointer',
            }}
          >
            ← Back to Browse
          </button>
        </div>
      </div>
    </div>
  )
}