'use client'

import { useState, useEffect, useRef, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

function SignupForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const redirectingRef = useRef(false)
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isCreator, setIsCreator] = useState(false)
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!authLoading && user && !redirectingRef.current) router.push('/discover')
  }, [user, authLoading, router])

  const handleSignup = async () => {
    if (!isCreator) return
    if (!email || !password || !displayName) { setError('Please fill in all fields'); return }
    if (password.length < 8) { setError('Password must be at least 8 characters'); return }
    setLoading(true)
    setError('')

    const { data, error: signUpError } = await supabase.auth.signUp({
      email, password,
      options: { data: { display_name: displayName, user_type: isCreator ? 'creator' : 'user' } },
    })

    if (signUpError) { setError(signUpError.message); setLoading(false); return }

    if (data.user) {
      await supabase.from('profiles').upsert({
        id: data.user.id,
        display_name: displayName,
        user_type: isCreator ? 'creator' : 'user',
      })
      if (isCreator) {
        await supabase.from('creator_listings').insert({
          profile_id: data.user.id,
          categories: [],
          visible: true,
        })
      }
    }

    redirectingRef.current = true
    router.push(isCreator ? '/creator/setup' : '/discover')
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
      <div style={{ width: '100%', maxWidth: '420px' }}>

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
            Create your account
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '26px', lineHeight: 1.5, fontFamily: 'Space Grotesk, sans-serif' }}>
            Join the marketplace. Free to start.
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={labelStyle}>Display Name</label>
              <input type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="How you appear on CollabX" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="your@email.com" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Password</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSignup()} placeholder="Min. 8 characters" style={inputStyle} />
            </div>
          </div>

          {/* Creator toggle */}
          <div
            onClick={() => setIsCreator(p => !p)}
            style={{
              display: 'flex', alignItems: 'center', gap: '12px',
              marginTop: '20px', marginBottom: '20px',
              padding: '14px', borderRadius: '10px', cursor: 'pointer',
              border: `1px solid ${isCreator ? 'var(--teal)' : 'var(--border)'}`,
              background: isCreator ? 'rgba(13,148,136,0.06)' : 'transparent',
              transition: 'all .15s', userSelect: 'none',
            }}
          >
            <div style={{
              width: '20px', height: '20px', borderRadius: '5px', flexShrink: 0,
              border: `1.5px solid ${isCreator ? 'var(--teal)' : 'var(--border)'}`,
              background: isCreator ? 'var(--teal)' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all .15s',
            }}>
              {isCreator && (
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                  <path d="M2 6l3 3 5-5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </div>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)', marginBottom: '2px', fontFamily: 'Space Grotesk, sans-serif' }}>I&apos;m a creator</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>List your profile, set rates, accept bookings</div>
            </div>
          </div>

          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '18px', lineHeight: 1.6, fontFamily: 'Space Grotesk, sans-serif' }}>
            By joining you confirm you are 18+ and agree to our{' '}
            <Link href="/terms" style={{ color: 'var(--text)' }}>Terms</Link> and{' '}
            <Link href="/privacy" style={{ color: 'var(--text)' }}>Privacy Policy</Link>.
          </p>

          {/* Age confirmation */}
          <div
            onClick={() => setAgeConfirmed(p => !p)}
            style={{
              display: 'flex', alignItems: 'center', gap: '10px',
              marginBottom: '16px', cursor: 'pointer', userSelect: 'none',
            }}
          >
            <div style={{
              width: '18px', height: '18px', borderRadius: '4px', flexShrink: 0,
              border: `1.5px solid ${ageConfirmed ? 'var(--teal)' : 'var(--border)'}`,
              background: ageConfirmed ? 'var(--teal)' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all .15s',
            }}>
              {ageConfirmed && (
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                  <path d="M2 6l3 3 5-5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </div>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
              I confirm I am 18 years of age or older
            </span>
          </div>

          <button
            onClick={handleSignup}
            disabled={!isCreator || loading || !ageConfirmed || !displayName.trim() || !email.trim() || !password}
            style={{
              width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
              fontWeight: 600, border: 'none',
              cursor: !isCreator || loading || !ageConfirmed || !displayName.trim() || !email.trim() || !password ? 'not-allowed' : 'pointer',
              background: 'var(--teal)', color: '#fff',
              opacity: !isCreator || loading || !ageConfirmed || !displayName.trim() || !email.trim() || !password ? 0.4 : 1,
              fontFamily: 'Space Grotesk, sans-serif',
              transition: 'opacity .15s',
            }}
          >
            {!isCreator ? 'Joining as a fan opens in July' : loading ? 'Creating account…' : 'Create Creator Account'}
          </button>

          {!isCreator && (
            <div style={{ marginTop: '14px', padding: '12px 14px', borderLeft: '3px solid rgba(168,85,247,0.55)', background: 'rgba(168,85,247,0.05)', borderRadius: '0 8px 8px 0' }}>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0, lineHeight: 1.55 }}>
                CollabX opens to fans and bookers in July 2026. If you&apos;re a creator, check the <strong style={{ color: 'var(--text)' }}>Creator</strong> box above to join now.
              </p>
            </div>
          )}

          <p style={{ textAlign: 'center', marginTop: '16px', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
            Already have an account?{' '}
            <Link
              href={`/signin${searchParams.get('redirect') ? `?redirect=${encodeURIComponent(searchParams.get('redirect')!)}` : ''}`}
              style={{ color: 'var(--text)', fontWeight: 600 }}
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  )
}
