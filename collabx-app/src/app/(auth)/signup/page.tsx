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

  // Redirect already-logged-in users — skip if this component itself just
  // performed the signup and set the redirect in motion.
  useEffect(() => {
    if (!authLoading && user && !redirectingRef.current) router.push('/discover')
  }, [user, authLoading, router])

  const handleSignup = async () => {
    if (!email || !password || !displayName) {
      setError('Please fill in all fields')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }
    setLoading(true)
    setError('')

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } },
    })

    if (signUpError) {
      setError(signUpError.message)
      setLoading(false)
      return
    }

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
      <div style={{ width: '100%', maxWidth: '420px' }}>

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
            Create your account
          </h2>
          <p style={{ color: 'rgba(242,237,230,0.65)', fontSize: '13px', marginBottom: '26px', lineHeight: 1.5 }}>
            Join the marketplace. Free to start.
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={labelStyle}>Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                placeholder="How you appear on CollabX"
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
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
                onKeyDown={e => e.key === 'Enter' && handleSignup()}
                placeholder="Min. 8 characters"
                style={inputStyle}
              />
            </div>
          </div>

          {/* Creator checkbox */}
          <div
            onClick={() => setIsCreator(p => !p)}
            style={{
              display: 'flex', alignItems: 'center', gap: '12px',
              marginTop: '20px', marginBottom: '20px',
              padding: '14px', borderRadius: '10px', cursor: 'pointer',
              border: `1px solid ${isCreator ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.07)'}`,
              background: isCreator ? 'rgba(255,255,255,0.05)' : 'transparent',
              transition: 'all .15s',
              userSelect: 'none',
            }}
          >
            <div style={{
              width: '20px', height: '20px', borderRadius: '5px', flexShrink: 0,
              border: `1.5px solid ${isCreator ? '#FFFFFF' : 'rgba(255,255,255,0.25)'}`,
              background: isCreator ? '#FFFFFF' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all .15s',
            }}>
              {isCreator && (
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                  <path d="M2 6l3 3 5-5" stroke="#0A0908" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </div>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '2px' }}>I&apos;m a creator</div>
              <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.65)' }}>List your profile, set rates, accept bookings</div>
            </div>
          </div>

          <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.28)', marginBottom: '18px', lineHeight: 1.6 }}>
            By joining you confirm you are 18+ and agree to our{' '}
            <Link href="/terms" style={{ color: 'rgba(242,237,230,0.5)' }}>Terms</Link> and{' '}
            <Link href="/privacy" style={{ color: 'rgba(242,237,230,0.5)' }}>Privacy Policy</Link>.
          </p>

          {/* Age confirmation checkbox */}
          <div
            onClick={() => setAgeConfirmed(p => !p)}
            style={{
              display: 'flex', alignItems: 'center', gap: '10px',
              marginBottom: '16px', cursor: 'pointer', userSelect: 'none',
            }}
          >
            <div style={{
              width: '18px', height: '18px', borderRadius: '4px', flexShrink: 0,
              border: `1.5px solid ${ageConfirmed ? '#FFFFFF' : 'rgba(255,255,255,0.25)'}`,
              background: ageConfirmed ? '#FFFFFF' : 'transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all .15s',
            }}>
              {ageConfirmed && (
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                  <path d="M2 6l3 3 5-5" stroke="#0A0908" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </div>
            <span style={{ fontSize: '12px', color: 'rgba(242,237,230,0.7)', fontFamily: 'Space Grotesk, sans-serif' }}>
              I confirm I am 18 years of age or older
            </span>
          </div>

          <button
            onClick={handleSignup}
            disabled={loading || !ageConfirmed}
            style={{
              width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
              fontWeight: 600, border: 'none',
              cursor: loading || !ageConfirmed ? 'not-allowed' : 'pointer',
              background: '#FFFFFF', color: '#0A0908',
              opacity: loading || !ageConfirmed ? 0.4 : 1,
              fontFamily: 'Space Grotesk, sans-serif',
              transition: 'opacity .15s',
            }}
          >
            {loading ? 'Creating account…' : 'Create Account'}
          </button>

          <p style={{ textAlign: 'center', marginTop: '16px', fontSize: '12px', color: 'rgba(242,237,230,0.55)' }}>
            Already have an account?{' '}
            <Link
              href={`/signin${searchParams.get('redirect') ? `?redirect=${encodeURIComponent(searchParams.get('redirect')!)}` : ''}`}
              style={{ color: '#F2EDE6', fontWeight: 600 }}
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
