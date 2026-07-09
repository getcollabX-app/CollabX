'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { goExternal } from '@/lib/externalRedirect'

type TokenPkg = { id: string; token_amount: number; price_cents: number; label: string | null }

const FALLBACK_PKGS: TokenPkg[] = [
  { id: 'a', token_amount: 10, price_cents: 199, label: '10 Tokens' },
  { id: 'b', token_amount: 50, price_cents: 799, label: '50 Tokens' },
  { id: 'c', token_amount: 150, price_cents: 1999, label: '150 Tokens' },
]

export default function CreditsPage() {
  const router = useRouter()
  const { user, loading } = useAuth()

  const [pkgs, setPkgs] = useState<TokenPkg[]>(FALLBACK_PKGS)
  const [tokenBalance, setTokenBalance] = useState(0)
  const [buyingTokenId, setBuyingTokenId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [customAmt, setCustomAmt] = useState('')
  const [buyingCustom, setBuyingCustom] = useState(false)

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2500)
  }

  // Handle return from Stripe
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const tokParam = params.get('tokens')
    if (!tokParam) return
    const url = new URL(window.location.href)
    url.searchParams.delete('tokens')
    window.history.replaceState({}, '', url.toString())
    if (tokParam === 'success') {
      showToast('Tokens added to your account!')
      const startBalance = tokenBalance
      let attempts = 0
      const poll = setInterval(async () => {
        attempts++
        const { data } = await supabase
          .from('tokens')
          .select('balance')
          .eq('user_id', user?.id)
          .single()
        const newBalance = (data as any)?.balance ?? 0
        if (newBalance > startBalance || attempts >= 5) {
          setTokenBalance(newBalance)
          clearInterval(poll)
        }
      }, 2000)
    } else if (tokParam === 'cancelled') showToast('Purchase cancelled')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Fetch packages + token balance
  useEffect(() => {
    ;(supabase as any)
      .from('token_packages')
      .select('id, token_amount, price_cents, label')
      .eq('is_active', true)
      .limit(6)
      .then(({ data }: any) => {
        if (data && data.length > 0) setPkgs(data)
      }, () => {})
  }, [])

  useEffect(() => {
    if (!user) return
    supabase
      .from('tokens')
      .select('balance, total_earned')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        setTokenBalance(data?.balance ?? 0)
      }, () => {})

    const tokenChannel = supabase
      .channel('token-balance-' + user.id)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tokens', filter: `user_id=eq.${user.id}` },
        (payload) => { setTokenBalance((payload.new as any).balance ?? 0) },
      )
      .subscribe()
    return () => { supabase.removeChannel(tokenChannel) }
  }, [user?.id])

  const parsedCustom = parseInt(customAmt, 10)
  const customValid = customAmt !== '' && !isNaN(parsedCustom) && parsedCustom >= 100
  const customPriceDisplay = customValid
    ? `≈ $${(Math.round(parsedCustom * 0.014 * 100) / 100).toFixed(2)}`
    : ''

  const buyCustomTokens = async () => {
    if (buyingCustom || !customValid || !user) return
    setBuyingCustom(true)
    try {
      const res = await fetch('/api/checkout/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customAmount: parsedCustom, userId: user.id, returnPath: '/credits' }),
      })
      const json = await res.json()
      if (json.url) {
        goExternal(json.url)
      } else {
        showToast(json.error ?? 'Checkout failed')
        setBuyingCustom(false)
      }
    } catch {
      showToast('Something went wrong')
      setBuyingCustom(false)
    }
  }

  const buyTokens = async (pkg: TokenPkg) => {
    if (buyingTokenId || !user) return
    setBuyingTokenId(pkg.id)
    try {
      const res = await fetch('/api/checkout/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageId: pkg.id, userId: user.id, returnPath: '/credits' }),
      })
      const json = await res.json()
      if (json.url) {
        goExternal(json.url)
      } else {
        showToast(json.error ?? 'Checkout failed')
        setBuyingTokenId(null)
      }
    } catch {
      showToast('Something went wrong')
      setBuyingTokenId(null)
    }
  }

  if (loading) return <AuthLoadingScreen />
  if (!user) { router.push('/signin'); return null }

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100dvh' }}>
      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '20px 16px' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '32px' }}>
          <button
            onClick={() => router.back()}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '6px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M12 5l-7 7 7 7"/>
            </svg>
          </button>
          <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '24px', color: 'var(--text)', margin: 0 }}>
            Tokens
          </h1>
        </div>

        {/* Balance */}
        <div style={{ background: 'var(--card)', borderRadius: '16px', border: '1px solid var(--border)', padding: '28px 24px', textAlign: 'center', marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <svg width="20" height="20" viewBox="0 0 20 20">
              <circle cx="10" cy="10" r="10" fill="#F59E0B"/>
              <text x="10" y="14" textAnchor="middle" fontSize="10" fill="#fff" fontFamily="Space Grotesk, sans-serif" fontWeight="700">$</text>
            </svg>
            <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '56px', color: 'var(--teal)', lineHeight: 1 }}>
              {tokenBalance}
            </div>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginTop: '6px' }}>
            current balance
          </div>
        </div>

        {/* Token packages */}
        <p style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '10px' }}>
          Buy tokens
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {pkgs.map(pkg => {
            const isBuying = buyingTokenId === pkg.id
            const isDisabled = buyingTokenId !== null
            return (
              <button
                key={pkg.id}
                onClick={() => buyTokens(pkg)}
                disabled={isDisabled}
                style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '16px 18px', borderRadius: '14px',
                  border: '1px solid var(--border)',
                  background: isBuying ? 'rgba(13,148,136,0.07)' : 'var(--card)',
                  cursor: isDisabled ? 'not-allowed' : 'pointer',
                  opacity: isDisabled && !isBuying ? 0.5 : 1,
                  width: '100%', transition: 'background 0.15s',
                }}
              >
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '15px', color: 'var(--text)', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {isBuying && <div style={{ width: '13px', height: '13px', borderRadius: '50%', border: '2px solid var(--teal)', borderTopColor: 'transparent', animation: 'spin 0.75s linear infinite', flexShrink: 0 }} />}
                    {pkg.label ?? `${pkg.token_amount} Tokens`}
                  </div>
                  <div style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {pkg.token_amount} tokens
                  </div>
                </div>
                <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--teal)', flexShrink: 0 }}>
                  ${(pkg.price_cents / 100).toFixed(2)}
                </div>
              </button>
            )
          })}
        </div>

        {/* Custom amount */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '16px 0 14px' }}>
          <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>or</span>
          <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '8px' }}>
            Custom amount
          </label>
          <input
            type="number"
            min={100}
            value={customAmt}
            onChange={e => setCustomAmt(e.target.value)}
            placeholder="Enter token amount"
            style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', fontSize: '14px', outline: 'none', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box' } as React.CSSProperties}
          />
          {customPriceDisplay && (
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '6px' }}>
              {customPriceDisplay}
            </div>
          )}
          <button
            onClick={buyCustomTokens}
            disabled={buyingCustom || !customValid}
            style={{
              width: '100%', marginTop: '10px', padding: '13px', borderRadius: '12px', border: 'none',
              background: '#9B5CF6', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500,
              fontSize: '14px', cursor: buyingCustom || !customValid ? 'not-allowed' : 'pointer',
              opacity: buyingCustom || !customValid ? 0.5 : 1,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
            }}
          >
            {buyingCustom && <div style={{ width: '13px', height: '13px', borderRadius: '50%', border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', animation: 'spin 0.75s linear infinite', flexShrink: 0 }} />}
            {buyingCustom ? 'Redirecting…' : customValid ? `Buy ${parsedCustom} tokens` : 'Buy tokens'}
          </button>
        </div>

        <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center', marginTop: '20px', lineHeight: 1.55 }}>
          Tokens are used to tip creators on the Feed. They do not expire.
        </p>

      </div>

      {toast && (
        <div style={{ position: 'fixed', bottom: 'calc(90px + env(safe-area-inset-bottom))', left: '50%', transform: 'translateX(-50%)', background: 'rgba(30,30,30,0.92)', color: '#fff', padding: '10px 20px', borderRadius: '20px', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', zIndex: 999, whiteSpace: 'nowrap' }}>
          {toast}
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
