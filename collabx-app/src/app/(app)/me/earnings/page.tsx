'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

type PayoutMethod = 'cashapp' | 'venmo' | 'zelle' | 'wire' | 'paypal'

interface PayoutData {
  method?: PayoutMethod
  cashapp_tag?: string
  venmo_username?: string
  zelle_contact?: string
  wire_bank?: string
  wire_routing?: string
  wire_account?: string
  paypal_email?: string
}

interface Transaction {
  id: string
  created_at: string
  amount: number
  type: string
  reference_type: string | null
  from_user_id: string | null
}

const METHODS: { key: PayoutMethod; label: string; icon: string; placeholder: string; field: keyof PayoutData }[] = [
  { key: 'cashapp',  label: 'Cash App',      icon: '💵', placeholder: '$username',            field: 'cashapp_tag' },
  { key: 'venmo',   label: 'Venmo',          icon: '💙', placeholder: '@username',            field: 'venmo_username' },
  { key: 'zelle',   label: 'Zelle',          icon: '🟣', placeholder: 'Phone or email',       field: 'zelle_contact' },
  { key: 'paypal',  label: 'PayPal',         icon: '🅿️', placeholder: 'PayPal email',         field: 'paypal_email' },
  { key: 'wire',    label: 'Wire Transfer',  icon: '🏦', placeholder: 'Bank name',             field: 'wire_bank' },
]

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '11px 13px', borderRadius: '10px',
  background: 'var(--bg)', border: '1px solid var(--border)',
  fontSize: '14px', outline: 'none', color: 'var(--text)',
  fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box',
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

export default function EarningsPage() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const [balance, setBalance] = useState(0)
  const [totalEarned, setTotalEarned] = useState(0)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [toast, setToast] = useState('')
  const [showWithdraw, setShowWithdraw] = useState(false)
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [selectedMethod, setSelectedMethod] = useState<PayoutMethod>('cashapp')
  const [payoutData, setPayoutData] = useState<PayoutData>({})
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawing, setWithdrawing] = useState(false)
  const [success, setSuccess] = useState(false)
  const txOffset = useRef(0)
  const historyRef = useRef<HTMLDivElement>(null)
  const hasHydratedFromCacheRef = useRef(false)

  useEffect(() => {
    if (!loading && !user) router.push('/discover')
  }, [user, loading, router])

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem('cx_earnings_cache')
      if (cached) {
        const p = JSON.parse(cached)
        const ageMs = Date.now() - p.savedAt
        if (ageMs < 10 * 60 * 1000) {
          setBalance(p.balance ?? 0)
          setTotalEarned(p.totalEarned ?? 0)
          if (Array.isArray(p.transactions)) setTransactions(p.transactions)
          hasHydratedFromCacheRef.current = true
        }
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (user) fetchData()
  }, [user?.id])

  const fetchData = async () => {
    if (!user) return
    const [tokRes, savedRes, txRes] = await Promise.all([
      supabase.from('tokens').select('balance, total_earned').eq('user_id', user.id).maybeSingle(),
      supabase.from('profiles').select('payout_method').eq('id', user.id).single(),
      supabase.from('token_transactions')
        .select('id, created_at, amount, type, reference_type, from_user_id')
        .or(`from_user_id.eq.${user.id},to_user_id.eq.${user.id}`)
        .order('created_at', { ascending: false })
        .limit(21),
    ])
    setBalance((tokRes.data as any)?.balance ?? 0)
    setTotalEarned((tokRes.data as any)?.total_earned ?? 0)
    if ((savedRes.data as any)?.payout_method) {
      const pm = (savedRes.data as any).payout_method as PayoutData
      setPayoutData(pm)
      setSelectedMethod(pm.method ?? 'cashapp')
    }
    const txns = (txRes.data ?? []) as Transaction[]
    setHasMore(txns.length > 20)
    const displayTxns = txns.slice(0, 20)
    setTransactions(displayTxns)
    txOffset.current = Math.min(txns.length, 20)
    try {
      sessionStorage.setItem('cx_earnings_cache', JSON.stringify({
        balance: (tokRes.data as any)?.balance ?? 0,
        totalEarned: (tokRes.data as any)?.total_earned ?? 0,
        transactions: displayTxns,
        savedAt: Date.now(),
      }))
    } catch {}
  }

  const loadMore = async () => {
    if (!user || loadingMore) return
    setLoadingMore(true)
    const { data } = await supabase.from('token_transactions')
      .select('id, created_at, amount, type, reference_type, from_user_id')
      .or(`from_user_id.eq.${user.id},to_user_id.eq.${user.id}`)
      .order('created_at', { ascending: false })
      .range(txOffset.current, txOffset.current + 20)
    const more = (data ?? []) as Transaction[]
    setTransactions(prev => [...prev, ...more.slice(0, 20)])
    setHasMore(more.length > 20)
    txOffset.current += Math.min(more.length, 20)
    setLoadingMore(false)
  }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2500)
  }

  const openWithdraw = () => {
    setStep(1)
    setWithdrawAmount('')
    setSuccess(false)
    setShowWithdraw(true)
  }

  const handleWithdraw = async () => {
    if (!user) return
    const cents = Math.round(parseFloat(withdrawAmount) * 100)
    if (!cents || cents < 100 || cents > balance) return
    setWithdrawing(true)
    try {
      await supabase.from('profiles').update({ payout_method: { ...payoutData, method: selectedMethod } } as any).eq('id', user.id)
      await supabase.from('token_transactions').insert({
        from_user_id: user.id,
        to_user_id: null,
        amount: cents,
        type: 'withdrawal',
        reference_type: 'payout',
      } as any)
      await supabase.from('tokens').upsert({ user_id: user.id, balance: balance - cents } as any, { onConflict: 'user_id' })
      setBalance(b => b - cents)
      setSuccess(true)
      setShowWithdraw(false)
      await fetchData()
    } catch {
      showToast('Something went wrong')
    }
    setWithdrawing(false)
  }

  const formatType = (tx: Transaction) => {
    if (tx.type === 'withdrawal') return 'Withdrawal'
    if (tx.type === 'booking') return tx.from_user_id === user?.id ? 'Booking sent' : 'Booking received'
    if (tx.type === 'tip') return 'Tip received'
    if (tx.type === 'unlock') return 'Content unlock'
    if (tx.type === 'boost') return 'Boost credits'
    return tx.type ?? 'Transaction'
  }

  const txIcon = (tx: Transaction) => {
    if (tx.type === 'withdrawal') return '↑'
    if (tx.type === 'booking') return tx.from_user_id === user?.id ? '📅' : '📅'
    if (tx.type === 'tip') return '⭐'
    if (tx.type === 'unlock') return '🔓'
    if (tx.type === 'boost') return '🚀'
    return '•'
  }

  const isDebit = (tx: Transaction) => tx.type === 'withdrawal' || tx.from_user_id === user?.id

  const dollars = (balance / 100).toFixed(2)
  const maxWithdraw = (balance / 100).toFixed(2)
  const withdrawCents = Math.round(parseFloat(withdrawAmount || '0') * 100)
  const withdrawValid = withdrawCents >= 100 && withdrawCents <= balance

  const selectedMethodDef = METHODS.find(m => m.key === selectedMethod)!
  const savedHandle = payoutData[selectedMethodDef.field] as string | undefined

  if (loading) return null

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', fontFamily: 'Space Grotesk, sans-serif' }}>
      <style>{`
        @keyframes fadeSlideUp { from { opacity: 0; transform: translateY(12px) } to { opacity: 1; transform: translateY(0) } }
        @keyframes scaleIn { from { transform: scale(0.7); opacity: 0 } to { transform: scale(1); opacity: 1 } }
      `}</style>

      {/* Top bar */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', height: '56px', background: 'var(--bg)', borderBottom: '1px solid var(--border)', paddingTop: 'env(safe-area-inset-top)' }}>
        <button onClick={() => router.back()} style={{ position: 'absolute', left: '12px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '8px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>Earnings</span>
      </div>

      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '72px 16px 100px' }}>

        {/* Balance card */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '20px', padding: '28px 24px 20px', marginBottom: '12px', textAlign: 'center' }}>
          <p style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.9px', margin: '0 0 10px' }}>Available Balance</p>
          <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '52px', color: 'var(--text)', margin: 0, lineHeight: 1 }}>${dollars}</p>
          {balance > 0 && (
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '6px 0 0' }}>({balance.toLocaleString()} tokens)</p>
          )}
          {totalEarned > 0 && (
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
              ${(totalEarned / 100).toFixed(2)} total earned
            </p>
          )}
          <div style={{ display: 'flex', gap: '10px', marginTop: '22px' }}>
            <button
              onClick={() => historyRef.current?.scrollIntoView({ behavior: 'smooth' })}
              style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              History
            </button>
            <button
              onClick={openWithdraw}
              disabled={balance <= 0}
              style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', background: balance > 0 ? '#7C3AED' : 'var(--border)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: balance > 0 ? 'pointer' : 'not-allowed', fontFamily: 'Space Grotesk, sans-serif', opacity: balance <= 0 ? 0.5 : 1 }}
            >
              Withdraw
            </button>
          </div>
        </div>

        {/* Success card */}
        {success && (
          <div style={{ background: 'var(--card)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: '20px', padding: '32px 24px', marginBottom: '12px', textAlign: 'center', animation: 'fadeSlideUp 0.35s ease' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(34,197,94,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', animation: 'scaleIn 0.3s ease' }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--green)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '22px', color: 'var(--text)', margin: '0 0 8px', fontWeight: 300 }}>Payment on the way</p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 24px', lineHeight: 1.5 }}>Your withdrawal is being processed. Payouts typically arrive within 3–5 business days.</p>
            <button onClick={() => setSuccess(false)} style={{ padding: '11px 28px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Done</button>
          </div>
        )}

        {/* Withdrawal flow */}
        {showWithdraw && !success && (
          <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '20px', marginBottom: '12px', overflow: 'hidden', animation: 'fadeSlideUp 0.25s ease' }}>
            {/* Step header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                {[1, 2, 3].map(n => (
                  <div key={n} style={{ width: '24px', height: '24px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 600, background: step >= n ? '#7C3AED' : 'var(--bg)', color: step >= n ? '#fff' : 'var(--text-muted)', transition: 'background 0.2s' }}>
                    {n}
                  </div>
                ))}
                <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginLeft: '4px' }}>
                  {step === 1 ? 'Choose method' : step === 2 ? 'Enter amount' : 'Confirm'}
                </span>
              </div>
              <button onClick={() => setShowWithdraw(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', lineHeight: 1, padding: '0 2px' }}>×</button>
            </div>

            {/* Step 1: Method */}
            {step === 1 && (
              <div>
                {METHODS.map((m, idx) => {
                  const active = selectedMethod === m.key
                  const saved = payoutData[m.field] as string | undefined
                  return (
                    <div key={m.key} style={{ borderBottom: idx < METHODS.length - 1 ? '1px solid var(--border)' : 'none' }}>
                      <button
                        onClick={() => setSelectedMethod(m.key)}
                        style={{ display: 'flex', alignItems: 'center', gap: '12px', width: '100%', padding: '14px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}
                      >
                        <div style={{ width: '20px', height: '20px', borderRadius: '50%', border: `2px solid ${active ? '#7C3AED' : 'var(--border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {active && <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#7C3AED' }} />}
                        </div>
                        <span style={{ fontSize: '20px', flexShrink: 0 }}>{m.icon}</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: '14px', color: 'var(--text)', fontWeight: 500 }}>{m.label}</div>
                          {saved && <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '1px' }}>{saved}</div>}
                        </div>
                      </button>
                      {active && (
                        <div style={{ padding: '0 20px 16px' }}>
                          {m.key === 'wire' ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              <input style={inputStyle} placeholder="Bank name" value={payoutData.wire_bank ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_bank: e.target.value }))} />
                              <input style={inputStyle} placeholder="Routing number (9 digits)" value={payoutData.wire_routing ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_routing: e.target.value }))} />
                              <input style={inputStyle} placeholder="Account number" value={payoutData.wire_account ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_account: e.target.value }))} />
                            </div>
                          ) : (
                            <input
                              style={inputStyle}
                              placeholder={m.placeholder}
                              value={(payoutData[m.field] as string) ?? ''}
                              onChange={e => setPayoutData(p => ({ ...p, [m.field]: e.target.value }))}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
                <div style={{ padding: '16px 20px' }}>
                  <button
                    onClick={() => setStep(2)}
                    style={{ width: '100%', padding: '13px', borderRadius: '12px', border: 'none', background: '#7C3AED', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
                  >
                    Continue
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Amount */}
            {step === 2 && (
              <div style={{ padding: '28px 24px' }}>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 20px', textAlign: 'center' }}>How much to withdraw?</p>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', marginBottom: '10px' }}>
                  <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '40px', color: 'var(--text-muted)', lineHeight: 1 }}>$</span>
                  <input
                    autoFocus
                    type="number"
                    min="1"
                    max={parseFloat(maxWithdraw)}
                    step="0.01"
                    placeholder="0.00"
                    value={withdrawAmount}
                    onChange={e => setWithdrawAmount(e.target.value)}
                    style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '48px', fontWeight: 300, color: 'var(--text)', background: 'none', border: 'none', outline: 'none', width: '160px', textAlign: 'left', lineHeight: 1 }}
                  />
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', marginBottom: '24px' }}>
                  Available: ${maxWithdraw}
                  {parseFloat(withdrawAmount || '0') > 0 && (
                    <button onClick={() => setWithdrawAmount(maxWithdraw)} style={{ background: 'none', border: 'none', color: '#7C3AED', cursor: 'pointer', fontSize: '12px', marginLeft: '8px', padding: 0 }}>Max</button>
                  )}
                </p>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button onClick={() => setStep(1)} style={{ flex: 1, padding: '13px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Back</button>
                  <button
                    onClick={() => setStep(3)}
                    disabled={!withdrawValid}
                    style={{ flex: 2, padding: '13px', borderRadius: '12px', border: 'none', background: withdrawValid ? '#7C3AED' : 'var(--border)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: withdrawValid ? 'pointer' : 'not-allowed', fontFamily: 'Space Grotesk, sans-serif', opacity: withdrawValid ? 1 : 0.5 }}
                  >
                    Continue
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Confirm */}
            {step === 3 && (
              <div style={{ padding: '24px' }}>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 20px', textAlign: 'center' }}>Confirm withdrawal</p>
                <div style={{ background: 'var(--bg)', borderRadius: '12px', padding: '16px', marginBottom: '20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Amount</span>
                    <span style={{ fontSize: '14px', color: 'var(--text)', fontWeight: 600 }}>${parseFloat(withdrawAmount).toFixed(2)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Tokens</span>
                    <span style={{ fontSize: '14px', color: 'var(--text)' }}>{withdrawCents.toLocaleString()}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Method</span>
                    <span style={{ fontSize: '14px', color: 'var(--text)' }}>{selectedMethodDef.icon} {selectedMethodDef.label}</span>
                  </div>
                  {savedHandle && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>To</span>
                      <span style={{ fontSize: '14px', color: 'var(--text)' }}>{savedHandle}</span>
                    </div>
                  )}
                </div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 20px' }}>
                  Payouts are processed manually within 3–5 business days. Platform credit only, not FDIC insured.
                </p>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button onClick={() => setStep(2)} style={{ flex: 1, padding: '13px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Back</button>
                  <button
                    onClick={handleWithdraw}
                    disabled={withdrawing}
                    style={{ flex: 2, padding: '13px', borderRadius: '12px', border: 'none', background: '#7C3AED', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: withdrawing ? 'not-allowed' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', opacity: withdrawing ? 0.7 : 1 }}
                  >
                    {withdrawing ? 'Processing…' : 'Confirm Withdrawal'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Transaction history */}
        <div ref={historyRef} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '20px', overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
            <p style={{ margin: 0, fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.9px' }}>Transaction History</p>
          </div>

          {transactions.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center' }}>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)', margin: 0 }}>No transactions yet.</p>
            </div>
          ) : (
            <div>
              {transactions.map((tx, i) => {
                const debit = isDebit(tx)
                return (
                  <div key={tx.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 20px', borderBottom: i < transactions.length - 1 ? '1px solid var(--border)' : 'none' }}>
                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: debit ? 'rgba(239,68,68,0.1)' : 'rgba(34,197,94,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', flexShrink: 0 }}>
                      {txIcon(tx)}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '14px', color: 'var(--text)', fontWeight: 500 }}>{formatType(tx)}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{formatDate(tx.created_at)}</div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: 600, color: debit ? 'var(--red)' : 'var(--green)' }}>
                        {debit ? '−' : '+'}${(tx.amount / 100).toFixed(2)}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {tx.amount.toLocaleString()} tokens
                      </div>
                    </div>
                  </div>
                )
              })}

              {hasMore && (
                <div style={{ padding: '14px 20px', borderTop: '1px solid var(--border)', textAlign: 'center' }}>
                  <button
                    onClick={loadMore}
                    disabled={loadingMore}
                    style={{ background: 'none', border: 'none', color: '#7C3AED', fontSize: '14px', fontWeight: 500, cursor: loadingMore ? 'default' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', padding: '4px 0' }}
                  >
                    {loadingMore ? 'Loading…' : 'Load more'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', bottom: 'calc(80px + env(safe-area-inset-bottom))', left: '50%', transform: 'translateX(-50%)', background: 'rgba(30,30,40,0.95)', color: '#fff', padding: '10px 20px', borderRadius: '20px', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', zIndex: 999, whiteSpace: 'nowrap', boxShadow: '0 4px 16px rgba(0,0,0,0.4)' }}>
          {toast}
        </div>
      )}
    </div>
  )
}
