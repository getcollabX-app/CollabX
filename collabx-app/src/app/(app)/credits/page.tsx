'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { startCheckout } from '@/lib/checkout'

const PRESETS = [
  { credits: 50,  cents: 500,  label: 'Starter',  note: null },
  { credits: 100, cents: 900,  label: 'Popular',   note: 'Most popular' },
  { credits: 200, cents: 1600, label: 'Pro',        note: 'Best value' },
]

export default function CreditsPage() {
  const router = useRouter()
  const { user, profile, loading } = useAuth()
  const [custom, setCustom] = useState('')
  const [buying, setBuying] = useState<string | null>(null)

  if (loading) return <AuthLoadingScreen />
  if (!user) { router.push('/signin'); return null }

  const balance = (profile as any)?.boost_credits ?? 0

  const handlePreset = async (p: typeof PRESETS[0]) => {
    if (buying) return
    setBuying(p.label)
    try {
      await startCheckout({
        type: 'boost_credits',
        referenceId: user.id,
        amountCents: p.cents,
        quantity: p.credits,
        description: `${p.credits} boost credits`,
        returnPath: '/credits',
        userId: user.id,
      })
    } finally {
      setBuying(null)
    }
  }

  const customCredits = parseInt(custom) || 0
  const customCents = customCredits > 0 ? Math.ceil(customCredits * 9) : 0

  const handleCustom = async () => {
    if (buying || customCredits < 1) return
    setBuying('custom')
    try {
      await startCheckout({
        type: 'boost_credits',
        referenceId: user.id,
        amountCents: customCents,
        quantity: customCredits,
        description: `${customCredits} boost credits`,
        returnPath: '/credits',
        userId: user.id,
      })
    } finally {
      setBuying(null)
    }
  }

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--bg)',
      paddingBottom: 'calc(72px + env(safe-area-inset-bottom))',
    }}>
      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '20px 16px' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '32px' }}>
          <button
            onClick={() => router.back()}
            style={{
              background: 'none', border: 'none', cursor: 'pointer', padding: '6px',
              color: 'var(--text-muted)', display: 'flex', alignItems: 'center',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M12 5l-7 7 7 7"/>
            </svg>
          </button>
          <h1 style={{
            fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
            fontSize: '24px', color: 'var(--text)', margin: 0,
          }}>Credits</h1>
        </div>

        {/* Balance */}
        <div style={{
          background: 'var(--card)', borderRadius: '16px',
          border: '1px solid var(--border)',
          padding: '28px 24px', textAlign: 'center', marginBottom: '24px',
        }}>
          <div style={{
            fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
            fontSize: '64px', color: 'var(--teal)', lineHeight: 1,
          }}>
            {balance}
          </div>
          <div style={{
            fontSize: '11px', color: 'var(--text-muted)',
            fontFamily: 'Space Grotesk, sans-serif',
            textTransform: 'uppercase', letterSpacing: '0.8px', marginTop: '6px',
          }}>
            current credits
          </div>
        </div>

        {/* Preset cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '20px' }}>
          {PRESETS.map(p => (
            <button
              key={p.label}
              onClick={() => handlePreset(p)}
              disabled={!!buying}
              style={{
                background: 'var(--card)', border: '1px solid var(--border)',
                borderRadius: '14px', padding: '16px 12px', cursor: buying ? 'not-allowed' : 'pointer',
                opacity: buying && buying !== p.label ? 0.5 : 1,
                textAlign: 'center', position: 'relative', transition: 'transform 0.15s',
              }}
            >
              {p.note && (
                <div style={{
                  position: 'absolute', top: '-1px', left: '50%', transform: 'translateX(-50%)',
                  background: 'var(--teal)', color: '#fff',
                  fontSize: '9px', fontWeight: 600, padding: '2px 8px', borderRadius: '0 0 6px 6px',
                  fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap', letterSpacing: '0.3px',
                }}>
                  {p.note}
                </div>
              )}
              <div style={{
                fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif',
                marginBottom: '6px', marginTop: p.note ? '10px' : '0',
              }}>
                {p.label}
              </div>
              <div style={{
                fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                fontSize: '28px', color: 'var(--teal)', lineHeight: 1,
              }}>
                {p.credits}
              </div>
              <div style={{
                fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif',
                marginTop: '4px',
              }}>
                ${(p.cents / 100).toFixed(0)}
              </div>
            </button>
          ))}
        </div>

        {/* Custom amount */}
        <div style={{
          background: 'var(--card)', borderRadius: '14px',
          border: '1px solid var(--border)', padding: '20px',
        }}>
          <div style={{
            fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif',
            textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '12px',
          }}>
            Custom amount
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <input
              type="number"
              min="1"
              value={custom}
              onChange={e => setCustom(e.target.value)}
              placeholder="Credits"
              style={{
                flex: 1, padding: '11px 14px', borderRadius: '10px',
                background: 'var(--bg)', border: '1px solid var(--border)',
                fontSize: '14px', color: 'var(--text)', outline: 'none',
                fontFamily: 'Space Grotesk, sans-serif',
              }}
            />
            <button
              onClick={handleCustom}
              disabled={!!buying || customCredits < 1}
              style={{
                padding: '11px 18px', borderRadius: '10px', border: 'none',
                background: 'var(--teal)', color: '#fff',
                fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '13px',
                cursor: buying || customCredits < 1 ? 'not-allowed' : 'pointer',
                opacity: buying || customCredits < 1 ? 0.4 : 1,
                whiteSpace: 'nowrap',
              }}
            >
              {buying === 'custom' ? 'Loading…' : customCredits > 0 ? `Buy — $${(customCents / 100).toFixed(2)}` : 'Buy'}
            </button>
          </div>
        </div>

      </div>
    </div>
  )
}
