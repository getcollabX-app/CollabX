'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

const USER_TYPES = [
  {
    id: 'creator',
    icon: '🎬',
    title: "I'm a Creator",
    desc: 'List your profile, set rates, accept bookings and collaborate',
    fee: 'Free listing · 8% per booking',
  },
  {
    id: 'user',
    icon: '🔍',
    title: "I'm here to explore",
    desc: 'Browse creators, book sessions, and unlock exclusive content',
    fee: 'Free · Pay per booking',
  },
  {
    id: 'studio',
    icon: '🏢',
    title: 'Studio or Brand',
    desc: 'Scout talent, run campaigns, and manage productions',
    fee: '$100/mo · 2 months free trial',
  },
]

export default function SignupPage() {
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [userType, setUserType] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [ofHandle, setOfHandle] = useState('')
  const [xHandle, setXHandle] = useState('')
  const [companyEmail, setCompanyEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSignup = async () => {
    if (!email || !password || !displayName) {
      setError('Please fill in all required fields')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }
    setLoading(true)
    setError('')

    const { data, error: signUpError } = await supabase.auth.signUp({ email, password })

    if (signUpError) {
      setError(signUpError.message)
      setLoading(false)
      return
    }

    if (data.user) {
      const { error: profileError } = await supabase.from('profiles').insert({
        id: data.user.id,
        display_name: displayName,
        user_type: userType || 'user',
        of_handle: ofHandle || null,
        x_handle: xHandle || null,
      })

      if (profileError) {
        setError(profileError.message)
        setLoading(false)
        return
      }

      if (userType === 'creator' || userType === 'verified_creator') {
        await supabase.from('creator_listings').insert({
          profile_id: data.user.id,
          categories: [],
          visible: true,
        })
      }

      router.push('/browse')
    }
    setLoading(false)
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
        width: '100%', maxWidth: '460px',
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

          {/* Progress */}
          <div style={{ display: 'flex', gap: '6px', marginBottom: '24px' }}>
            {[0, 1].map(i => (
              <div key={i} style={{
                flex: 1, height: '3px', borderRadius: '2px',
                background: i <= step ? '#B8895A' : '#2A2318',
                transition: 'background .3s',
              }} />
            ))}
          </div>

          {/* Step 0 - Account type */}
          {step === 0 && (
            <>
              <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '26px', marginBottom: '6px', color: '#F2EDE6' }}>
                Join CollabX
              </h2>
              <p style={{ color: '#857D73', fontSize: '13px', marginBottom: '22px' }}>
                What brings you here? We'll personalize your experience.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
                {USER_TYPES.map(type => (
                  <div
                    key={type.id}
                    onClick={() => setUserType(type.id)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '14px',
                      padding: '14px 16px', borderRadius: '12px', cursor: 'pointer',
                      border: `1.5px solid ${userType === type.id ? '#B8895A' : '#2A2318'}`,
                      background: userType === type.id ? 'rgba(184,137,90,0.08)' : '#1E1915',
                      transition: 'all .2s',
                    }}
                  >
                    <span style={{ fontSize: '24px', flexShrink: 0 }}>{type.icon}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '2px', color: '#F2EDE6' }}>{type.title}</div>
                      <div style={{ fontSize: '11px', color: '#857D73', lineHeight: 1.4 }}>{type.desc}</div>
                      <div style={{ fontSize: '10px', color: '#B8895A', marginTop: '4px', fontWeight: 500 }}>{type.fee}</div>
                    </div>
                    <div style={{
                      width: '18px', height: '18px', borderRadius: '50%', flexShrink: 0,
                      border: `1.5px solid ${userType === type.id ? '#B8895A' : '#3A3025'}`,
                      background: userType === type.id ? '#B8895A' : 'transparent',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: '#fff', fontSize: '10px',
                    }}>
                      {userType === type.id ? '✓' : ''}
                    </div>
                  </div>
                ))}
              </div>
              <button
                onClick={() => userType && setStep(1)}
                disabled={!userType}
                style={{
                  width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
                  fontWeight: 600, border: 'none', cursor: userType ? 'pointer' : 'not-allowed',
                  background: userType ? 'linear-gradient(135deg,#9A6E3F,#B8895A)' : '#1E1915',
                  color: userType ? '#fff' : '#524C44', transition: 'all .2s',
                }}
              >
                Continue →
              </button>
              <p style={{ textAlign: 'center', marginTop: '14px', fontSize: '12px', color: '#857D73' }}>
                Already have an account?{' '}
                <Link href="/signin" style={{ color: '#B8895A', fontWeight: 600 }}>Sign in</Link>
              </p>
            </>
          )}

          {/* Step 1 - Credentials */}
          {step === 1 && (
            <>
              <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '26px', marginBottom: '6px', color: '#F2EDE6' }}>
                Create your account
              </h2>
              <p style={{ color: '#857D73', fontSize: '13px', marginBottom: '22px' }}>
                Your information is encrypted and never shared.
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
                <label style={labelStyle}>Display Name</label>
                <input type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="How you appear on CollabX" style={inputStyle} />
              </div>
              <div style={{ marginBottom: '14px' }}>
                <label style={labelStyle}>Email</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="your@email.com" style={inputStyle} />
              </div>
              <div style={{ marginBottom: '14px' }}>
                <label style={labelStyle}>Password</label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Min. 8 characters" style={inputStyle} />
              </div>

              {(userType === 'creator' || userType === 'verified_creator') && (
                <>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={labelStyle}>OnlyFans Handle (optional)</label>
                    <input type="text" value={ofHandle} onChange={e => setOfHandle(e.target.value)} placeholder="yourhandle" style={inputStyle} />
                  </div>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={labelStyle}>X / Twitter Handle (optional)</label>
                    <input type="text" value={xHandle} onChange={e => setXHandle(e.target.value)} placeholder="@yourhandle" style={inputStyle} />
                  </div>
                </>
              )}

              {userType === 'studio' && (
                <div style={{ marginBottom: '14px' }}>
                  <label style={labelStyle}>Company Email or Website</label>
                  <input type="text" value={companyEmail} onChange={e => setCompanyEmail(e.target.value)} placeholder="studio@company.com" style={inputStyle} />
                </div>
              )}

              <p style={{ fontSize: '11px', color: '#524C44', marginBottom: '14px', lineHeight: 1.5 }}>
                By joining you confirm you are 18+ and agree to our{' '}
                <Link href="/terms" style={{ color: '#B8895A' }}>Terms</Link> and{' '}
                <Link href="/privacy" style={{ color: '#B8895A' }}>Privacy Policy</Link>.
              </p>

              <button
                onClick={handleSignup}
                disabled={loading}
                style={{
                  width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
                  fontWeight: 600, border: 'none', cursor: loading ? 'not-allowed' : 'pointer',
                  background: 'linear-gradient(135deg,#9A6E3F,#B8895A)', color: '#fff',
                  opacity: loading ? 0.7 : 1, marginBottom: '8px',
                }}
              >
                {loading ? 'Creating account...' : 'Create Account'}
              </button>
              <button
                onClick={() => setStep(0)}
                style={{
                  width: '100%', padding: '11px', borderRadius: '10px', fontSize: '13px',
                  fontWeight: 500, border: '1px solid #2A2318',
                  background: 'transparent', color: '#857D73', cursor: 'pointer',
                }}
              >
                ← Back
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}