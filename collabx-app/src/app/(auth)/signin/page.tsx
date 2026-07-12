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
    if (!email || !password) { setError('Please fill in all fields'); return }
    setLoading(true)
    setError('')
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
    if (signInError) { setError(signInError.message); setLoading(false); return }
    const redirect = searchParams.get('redirect') ?? '/discover'
    router.push(redirect)
  }

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '12px 14px', borderRadius: '10px',
    background: 'var(--card)', border: '1px solid var(--border)',
    fontSize: '14px', outline: 'none', color: 'var(--text)',
    fontFamily: 'Space Grotesk, sans-serif',
  }

  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: '11px', fontWeight: 600,
    color: 'var(--text-muted)', marginBottom: '6px',
    textTransform: 'uppercase', letterSpacing: '0.8px',
    fontFamily: 'Space Grotesk, sans-serif',
  }

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px',
    }}>
      <div style={{ width: '100%', maxWidth: '400px' }}>

        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <span style={{
            fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
            fontSize: '28px', color: 'var(--text)',
          }}>
            Collab<span style={{ color: 'var(--teal)' }}>X</span>
          </span>
        </div>

        <div style={{
          background: 'var(--card)', borderRadius: '16px',
          border: '1px solid var(--border)',
          padding: '32px',
          boxShadow: '0 4px 24px rgba(0,0,0,0.06)',
        }}>
          <h2 style={{
            fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
            fontSize: '26px', marginBottom: '6px', color: 'var(--text)',
          }}>
            Welcome back
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '26px', fontFamily: 'Space Grotesk, sans-serif' }}>
            Sign in to your CollabX account
          </p>

          {error && (
            <div style={{
              background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
              borderRadius: '9px', padding: '10px 14px', marginBottom: '16px',
              fontSize: '13px', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif',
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
            disabled={loading || !email.trim() || !password}
            style={{
              width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
              fontWeight: 600, border: 'none', cursor: loading || !email.trim() || !password ? 'not-allowed' : 'pointer',
              background: 'var(--teal)', color: '#fff',
              opacity: loading || !email.trim() || !password ? 0.6 : 1, marginBottom: '16px',
              fontFamily: 'Space Grotesk, sans-serif',
              transition: 'opacity .15s',
            }}
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>

          <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
            No account?{' '}
            <Link
              href={`/signup${searchParams.get('redirect') ? `?redirect=${encodeURIComponent(searchParams.get('redirect')!)}` : ''}`}
              style={{ color: 'var(--text)', fontWeight: 600 }}
            >
              Join free
            </Link>
            {' · '}
            <Link href="/forgot-password" style={{ color: 'var(--text-muted)' }}>Forgot password?</Link>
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
