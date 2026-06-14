'use client'

import { useState, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'

function SigninForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSignin = async () => {
    if (!email || !password) {
      setError('Please fill in all fields')
      return
    }
    setLoading(true)
    setError('')

    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })

    if (signInError) {
      setError(signInError.message)
      setLoading(false)
      return
    }

    const redirect = searchParams.get('redirect') ?? '/discover'
    router.push(redirect)
  }

  const inputStyle = {
    width: '100%', padding: '12px 14px', borderRadius: '10px',
    background: '#181717', border: '1px solid rgba(255,255,255,0.09)',
    fontSize: '14px', outline: 'none', color: '#F2EDE6',
    fontFamily: 'Space Grotesk, sans-serif',
  }

  const labelStyle = {
    display: 'block', fontSize: '11px', fontWeight: 600,
    color: 'rgba(242,237,230,0.65)', marginBottom: '6px',
    textTransform: 'uppercase' as const, letterSpacing: '0.8px',
  }

  return (
    <div style={{
      minHeight: '100vh', background: '#0A0908',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px',
    }}>
      <div style={{ width: '100%', maxWidth: '400px' }}>

        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6' }}>
            Collab<span style={{ color: '#FFFFFF' }}>X</span>
          </span>
        </div>

        <div style={{
          background: '#111010', borderRadius: '16px',
          border: '1px solid rgba(255,255,255,0.07)',
          padding: '32px',
          boxShadow: '0 8px 48px rgba(0,0,0,0.5)',
        }}>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '26px', marginBottom: '6px', color: '#F2EDE6', fontWeight: 600 }}>
            Welcome back
          </h2>
          <p style={{ color: 'rgba(242,237,230,0.65)', fontSize: '13px', marginBottom: '26px' }}>
            Sign in to your CollabX account
          </p>

          {error && (
            <div style={{
              background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
              borderRadius: '9px', padding: '10px 14px', marginBottom: '16px',
              fontSize: '13px', color: '#F87171',
            }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '20px' }}>
            <div>
              <label style={labelStyle}>Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSignin()}
                placeholder="your@email.com"
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSignin()}
                placeholder="••••••••"
                style={inputStyle}
              />
            </div>
          </div>

          <button
            onClick={handleSignin}
            disabled={loading}
            style={{
              width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
              fontWeight: 600, border: 'none', cursor: loading ? 'not-allowed' : 'pointer',
              background: '#FFFFFF', color: '#0A0908',
              opacity: loading ? 0.6 : 1, marginBottom: '16px',
              fontFamily: 'Space Grotesk, sans-serif',
            }}
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>

          <p style={{ textAlign: 'center', fontSize: '12px', color: 'rgba(242,237,230,0.55)' }}>
            No account?{' '}
            <Link
              href={`/signup${searchParams.get('redirect') ? `?redirect=${encodeURIComponent(searchParams.get('redirect')!)}` : ''}`}
              style={{ color: '#F2EDE6', fontWeight: 600 }}
            >
              Join free
            </Link>
            {' · '}
            <Link href="/forgot-password" style={{ color: 'rgba(242,237,230,0.55)' }}>Forgot password?</Link>
          </p>
        </div>
      </div>
    </div>
  )
}

export default function SigninPage() {
  return (
    <Suspense>
      <SigninForm />
    </Suspense>
  )
}
