'use client'

import { useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const handleSubmit = async () => {
    if (!email) { setError('Please enter your email address'); return }
    setLoading(true)
    setError('')
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + '/reset-password',
    })
    if (resetError) { setError(resetError.message); setLoading(false); return }
    setSent(true)
    setLoading(false)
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
          {sent ? (
            <>
              <h2 style={{
                fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                fontSize: '26px', marginBottom: '6px', color: 'var(--text)',
              }}>
                Check your inbox
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6 }}>
                We sent a password reset link to <strong style={{ color: 'var(--text)' }}>{email}</strong>. Check your spam folder if you don&apos;t see it.
              </p>
              <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                <Link href="/signin" style={{ color: 'var(--text)', fontWeight: 600 }}>Back to sign in</Link>
              </p>
            </>
          ) : (
            <>
              <h2 style={{
                fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                fontSize: '26px', marginBottom: '6px', color: 'var(--text)',
              }}>
                Reset password
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '26px', fontFamily: 'Space Grotesk, sans-serif' }}>
                Enter your email and we&apos;ll send you a reset link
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

              <div style={{ marginBottom: '20px' }}>
                <label style={labelStyle}>Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                  placeholder="your@email.com"
                  style={inputStyle}
                />
              </div>

              <button
                onClick={handleSubmit}
                disabled={loading || !email.trim()}
                style={{
                  width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
                  fontWeight: 600, border: 'none', cursor: loading || !email.trim() ? 'not-allowed' : 'pointer',
                  background: 'var(--teal)', color: '#fff',
                  opacity: loading || !email.trim() ? 0.6 : 1, marginBottom: '16px',
                  fontFamily: 'Space Grotesk, sans-serif',
                  transition: 'opacity .15s',
                }}
              >
                {loading ? 'Sending…' : 'Send reset link'}
              </button>

              <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                <Link href="/signin" style={{ color: 'var(--text-muted)' }}>Back to sign in</Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
