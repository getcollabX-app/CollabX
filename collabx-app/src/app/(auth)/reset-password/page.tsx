'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

export default function ResetPasswordPage() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [sessionReady, setSessionReady] = useState(false)
  const [sessionError, setSessionError] = useState(false)

  useEffect(() => {
    // Supabase exchanges the magic-link token from the URL hash automatically on load.
    // Wait for SIGNED_IN to confirm the session is active before allowing password change.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') {
        setSessionReady(true)
      }
    })

    // Also check if there's already an active session (page reload after magic link)
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) setSessionReady(true)
      else {
        // Give the hash exchange a moment to complete
        setTimeout(() => {
          supabase.auth.getSession().then(({ data: { session: s } }) => {
            if (!s) setSessionError(true)
          })
        }, 2000)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (success) {
      const t = setTimeout(() => router.push('/discover'), 2000)
      return () => clearTimeout(t)
    }
  }, [success, router])

  const handleSubmit = async () => {
    if (!password || !confirm) { setError('Please fill in both fields'); return }
    if (password !== confirm) { setError('Passwords do not match'); return }
    if (password.length < 8) { setError('Password must be at least 8 characters'); return }
    setLoading(true)
    setError('')
    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) { setError(updateError.message); setLoading(false); return }
    setSuccess(true)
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
          {success ? (
            <>
              <h2 style={{
                fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                fontSize: '26px', marginBottom: '6px', color: 'var(--text)',
              }}>
                Password updated
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6 }}>
                Your password has been changed. Redirecting you now…
              </p>
            </>
          ) : sessionError ? (
            <>
              <h2 style={{
                fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                fontSize: '26px', marginBottom: '6px', color: 'var(--text)',
              }}>
                Link expired
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6 }}>
                This reset link is no longer valid. Please request a new one.
              </p>
              <a
                href="/forgot-password"
                style={{
                  display: 'block', width: '100%', padding: '13px', borderRadius: '10px',
                  fontSize: '14px', fontWeight: 600, border: 'none', cursor: 'pointer',
                  background: 'var(--teal)', color: '#fff', textAlign: 'center',
                  fontFamily: 'Space Grotesk, sans-serif', textDecoration: 'none',
                  marginBottom: '16px', boxSizing: 'border-box',
                }}
              >
                Request new link
              </a>
            </>
          ) : !sessionReady ? (
            <>
              <h2 style={{
                fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                fontSize: '26px', marginBottom: '6px', color: 'var(--text)',
              }}>
                Verifying link…
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
                Please wait a moment.
              </p>
            </>
          ) : (
            <>
              <h2 style={{
                fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                fontSize: '26px', marginBottom: '6px', color: 'var(--text)',
              }}>
                New password
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '26px', fontFamily: 'Space Grotesk, sans-serif' }}>
                Choose a new password for your account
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
                  <label style={labelStyle}>New password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                    placeholder="••••••••"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Confirm password</label>
                  <input
                    type="password"
                    value={confirm}
                    onChange={e => setConfirm(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                    placeholder="••••••••"
                    style={inputStyle}
                  />
                </div>
              </div>

              <button
                onClick={handleSubmit}
                disabled={loading || !password || !confirm}
                style={{
                  width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
                  fontWeight: 600, border: 'none', cursor: loading || !password || !confirm ? 'not-allowed' : 'pointer',
                  background: 'var(--teal)', color: '#fff',
                  opacity: loading || !password || !confirm ? 0.6 : 1,
                  fontFamily: 'Space Grotesk, sans-serif',
                  transition: 'opacity .15s',
                }}
              >
                {loading ? 'Saving…' : 'Set new password'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
