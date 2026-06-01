'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

export default function SigninPage() {
  const router = useRouter()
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

    router.push('/browse')
  }

  const inputStyle = {
    width: '100%', padding: '11px 14px', borderRadius: '10px',
    background: '#1E1915', border: '1.5px solid #2A2318',
    fontSize: '14px', outline: 'none', color: '#F2EDE6',
  }

  const labelStyle = {
    display: 'block', fontSize: '11px', fontWeight: 600,
    color: '#857D73', marginBottom: '6px',
    textTransform: 'uppercase' as const, letterSpacing: '0.4px',
  }

  return (
    <div style={{
      minHeight: '100vh', background: '#0A0908',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px',
    }}>
      <div style={{
        width: '100%', maxWidth: '420px',
        background: '#161210', borderRadius: '20px',
        border: '1px solid #2A2318', overflow: 'hidden',
        boxShadow: '0 4px 40px rgba(0,0,0,0.4)',
      }}>
        <div style={{ height: '3px', background: 'linear-gradient(90deg,#7D5530,#B8895A,#D4B896)' }} />
        <div style={{ padding: '32px' }}>

          {/* Logo */}
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '24px', fontWeight: 600, color: '#F2EDE6' }}>
              Collab<span style={{ color: '#B8895A' }}>X</span>
            </span>
          </div>

          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '26px', marginBottom: '6px', color: '#F2EDE6' }}>
            Welcome back
          </h2>
          <p style={{ color: '#857D73', fontSize: '13px', marginBottom: '22px' }}>
            Sign in to your CollabX account
          </p>

          {error && (
            <div style={{
              background: 'rgba(224,85,85,0.08)', border: '1px solid rgba(224,85,85,0.2)',
              borderRadius: '9px', padding: '10px 14px', marginBottom: '14px',
              fontSize: '13px', color: '#E05555',
            }}>
              {error}
            </div>
          )}

          <div style={{ marginBottom: '14px' }}>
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

          <div style={{ marginBottom: '20px' }}>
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

          <button
            onClick={handleSignin}
            disabled={loading}
            style={{
              width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
              fontWeight: 600, border: 'none', cursor: loading ? 'not-allowed' : 'pointer',
              background: 'linear-gradient(135deg,#9A6E3F,#B8895A)', color: '#fff',
              opacity: loading ? 0.7 : 1, marginBottom: '14px',
            }}
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>

          <p style={{ textAlign: 'center', fontSize: '12px', color: '#857D73' }}>
            No account?{' '}
            <Link href="/signup" style={{ color: '#B8895A', fontWeight: 600 }}>Join free</Link>
            {' · '}
            <Link href="/forgot-password" style={{ color: '#524C44' }}>Forgot password?</Link>
          </p>
        </div>
      </div>
    </div>
  )
}