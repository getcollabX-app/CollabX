'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

export default function StudioSignupPage() {
  const router = useRouter()
  const [companyName, setCompanyName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [website, setWebsite] = useState('')
  const [intendedUse, setIntendedUse] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const handleSubmit = async () => {
    if (!companyName || !email || !password || !intendedUse) {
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
        display_name: companyName,
        user_type: 'studio',
        bio: `Website: ${website || '—'}\nIntended use: ${intendedUse}`,
      })

      if (profileError) {
        setError(profileError.message)
        setLoading(false)
        return
      }

      setSubmitted(true)
    }
    setLoading(false)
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

  if (submitted) {
    return (
      <div style={{
        minHeight: '100vh', background: '#0A0908',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
      }}>
        <div style={{ textAlign: 'center', maxWidth: '400px' }}>
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '48px', fontWeight: 600, marginBottom: '16px', color: '#F2EDE6' }}>
            Application received.
          </div>
          <p style={{ fontSize: '14px', color: 'rgba(242,237,230,0.45)', lineHeight: 1.75, marginBottom: '28px', fontFamily: 'Space Grotesk, sans-serif' }}>
            We review studio applications within 24 hours. You'll receive an email at{' '}
            <span style={{ color: '#F2EDE6' }}>{email}</span> once your account is approved.
          </p>
          <Link href="/" style={{
            display: 'inline-block', padding: '12px 28px', borderRadius: '10px',
            fontSize: '13px', fontWeight: 600, background: '#FFFFFF', color: '#0A0908',
            fontFamily: 'Space Grotesk, sans-serif',
          }}>Back to CollabX</Link>
        </div>
      </div>
    )
  }

  return (
    <div style={{
      minHeight: '100vh', background: '#0A0908',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '20px',
    }}>
      <div style={{ width: '100%', maxWidth: '460px' }}>

        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <Link href="/studio" style={{ textDecoration: 'none' }}>
            <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '24px', fontWeight: 600, color: '#F2EDE6' }}>
              Collab<span style={{ color: '#FFFFFF' }}>X</span>
            </span>
            <span style={{
              fontSize: '10px', fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase',
              color: 'rgba(255,255,255,0.3)', fontFamily: 'Space Grotesk, sans-serif',
              marginLeft: '10px',
            }}>Studio</span>
          </Link>
        </div>

        <div style={{
          background: '#111010', borderRadius: '16px',
          border: '1px solid rgba(255,255,255,0.07)',
          padding: '32px',
          boxShadow: '0 8px 48px rgba(0,0,0,0.5)',
        }}>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '26px', marginBottom: '6px', color: '#F2EDE6', fontWeight: 600 }}>
            Apply for Studio Access
          </h2>
          <p style={{ color: 'rgba(242,237,230,0.65)', fontSize: '13px', marginBottom: '26px', fontFamily: 'Space Grotesk, sans-serif' }}>
            $85/month after approval. For adult production companies and brands only.
          </p>

          {error && (
            <div style={{
              background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
              borderRadius: '9px', padding: '10px 14px', marginBottom: '16px',
              fontSize: '13px', color: '#F87171', fontFamily: 'Space Grotesk, sans-serif',
            }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={labelStyle}>Company Name <span style={{ color: '#F87171' }}>*</span></label>
              <input type="text" value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="Your studio or brand name" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Contact Email <span style={{ color: '#F87171' }}>*</span></label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="studio@company.com" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Password <span style={{ color: '#F87171' }}>*</span></label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Min. 8 characters" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Website</label>
              <input type="url" value={website} onChange={e => setWebsite(e.target.value)} placeholder="https://yourstudio.com" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Intended Use <span style={{ color: '#F87171' }}>*</span></label>
              <textarea
                value={intendedUse}
                onChange={e => setIntendedUse(e.target.value)}
                rows={3}
                placeholder="Briefly describe your production company and how you plan to use CollabX…"
                style={{ ...inputStyle, resize: 'vertical' as const }}
              />
            </div>
          </div>

          <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', margin: '18px 0', lineHeight: 1.6, fontFamily: 'Space Grotesk, sans-serif' }}>
            By applying you confirm your company operates legally in your jurisdiction and agree to our{' '}
            <Link href="/terms" style={{ color: 'rgba(242,237,230,0.45)' }}>Terms</Link> and{' '}
            <Link href="/privacy" style={{ color: 'rgba(242,237,230,0.45)' }}>Privacy Policy</Link>.
          </p>

          <button
            onClick={handleSubmit}
            disabled={loading || !companyName.trim() || !email.trim() || !password || !intendedUse.trim()}
            style={{
              width: '100%', padding: '13px', borderRadius: '10px', fontSize: '14px',
              fontWeight: 600, border: 'none',
              cursor: (loading || !companyName.trim() || !email.trim() || !password || !intendedUse.trim()) ? 'not-allowed' : 'pointer',
              background: '#FFFFFF', color: '#0A0908',
              opacity: (loading || !companyName.trim() || !email.trim() || !password || !intendedUse.trim()) ? 0.4 : 1,
              fontFamily: 'Space Grotesk, sans-serif',
            }}
          >
            {loading ? 'Submitting…' : 'Submit Application'}
          </button>

          <p style={{ textAlign: 'center', marginTop: '16px', fontSize: '12px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif' }}>
            Already approved?{' '}
            <Link href="/signin" style={{ color: '#F2EDE6', fontWeight: 600 }}>Sign in</Link>
            {' · '}
            <Link href="/studio" style={{ color: 'rgba(242,237,230,0.65)' }}>Learn more</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
