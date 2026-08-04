'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { usePageData } from '@/lib/pageData'
import { qt } from '@/lib/queryWithTimeout'

type PayoutMethod = 'cashapp' | 'venmo' | 'zelle' | 'wire' | 'paypal'

interface PayoutData {
  method?: PayoutMethod
  cashapp_tag?: string
  venmo_username?: string
  zelle_contact?: string
  wire_name?: string
  wire_bank?: string
  wire_routing?: string
  wire_account?: string
  wire_account_type?: 'checking' | 'savings'
  wire_address?: string
  paypal_email?: string
}

interface Transaction {
  id: string
  created_at: string
  amount_cents: number
  entry_type: string
  booking_id: string | null
  booking_request_id: string | null
}

const METHODS: { key: PayoutMethod; label: string; icon: string; placeholder: string; field: keyof PayoutData }[] = [
  { key: 'cashapp',  label: 'Cash App',      icon: '💵', placeholder: '$username',            field: 'cashapp_tag' },
  { key: 'venmo',   label: 'Venmo',          icon: '💙', placeholder: '@username',            field: 'venmo_username' },
  { key: 'zelle',   label: 'Zelle',          icon: '🟣', placeholder: 'Phone or email',       field: 'zelle_contact' },
  { key: 'paypal',  label: 'PayPal',         icon: '🅿️', placeholder: 'PayPal email',         field: 'paypal_email' },
  { key: 'wire',    label: 'Wire Transfer',  icon: '🏦', placeholder: 'Bank name',             field: 'wire_bank' },
]

function payoutDetailLines(method: PayoutMethod, data: PayoutData): string[] {
  switch (method) {
    case 'cashapp': return data.cashapp_tag ? [`Cash App: ${data.cashapp_tag}`] : []
    case 'venmo': return data.venmo_username ? [`Venmo: ${data.venmo_username}`] : []
    case 'zelle': return data.zelle_contact ? [`Zelle: ${data.zelle_contact}`] : []
    case 'paypal': return data.paypal_email ? [`PayPal: ${data.paypal_email}`] : []
    case 'wire': return [
      data.wire_name && `Name: ${data.wire_name}`,
      data.wire_bank && `Bank: ${data.wire_bank}`,
      data.wire_routing && `Routing: ${data.wire_routing}`,
      data.wire_account && `Account: ${data.wire_account}`,
      data.wire_account_type && `Type: ${data.wire_account_type}`,
      data.wire_address && `Address: ${data.wire_address}`,
    ].filter(Boolean) as string[]
    default: return []
  }
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '11px 13px', borderRadius: '10px',
  background: 'var(--bg)', border: '1px solid var(--border)',
  fontSize: '14px', outline: 'none', color: 'var(--text)',
  fontFamily: 'Inter, sans-serif', boxSizing: 'border-box',
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

export default function EarningsPage() {
  const router = useRouter()
  const { user, loading } = useAuth()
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

  const { data: earningsData, status: earningsStatus, reload: reloadEarnings } = usePageData<{
    balance: number
    totalEarned: number
    transactions: Transaction[]
    hasMore: boolean
  }>('cx_earnings_cache_v2', async () => {
    if (!user) return null
    const { data, error } = await qt(supabase.rpc('get_earnings_summary' as any, { p_offset: 0, p_limit: 20 } as any), 3000, 'earnings.summary')
    if (error) throw error
    const summary = (data ?? {}) as any
    return {
      balance: summary.balance_cents ?? 0,
      totalEarned: summary.total_earned_cents ?? 0,
      transactions: summary.transactions ?? [],
      hasMore: summary.has_more ?? false,
    }
  })

  const [balance, setBalance] = useState(earningsData?.balance ?? 0)
  const [totalEarned, setTotalEarned] = useState(earningsData?.totalEarned ?? 0)
  const [transactions, setTransactions] = useState<Transaction[]>(earningsData?.transactions ?? [])
  const [hasMore, setHasMore] = useState(earningsData?.hasMore ?? false)

  useEffect(() => {
    if (earningsData) {
      setBalance(earningsData.balance)
      setTotalEarned(earningsData.totalEarned)
      setTransactions(earningsData.transactions)
      setHasMore(earningsData.hasMore)
      txOffset.current = earningsData.transactions.length
    }
  }, [earningsData])

  useEffect(() => {
    if (!user) return
    qt(supabase.rpc('get_my_profile'), 3000, 'earnings.payout').then(({ data }) => {
      if ((data as any)?.payout_method) {
        const pm = (data as any).payout_method as PayoutData
        setPayoutData(pm)
        setSelectedMethod(pm.method ?? 'cashapp')
      }
    })
  }, [user?.id])

  useEffect(() => {
    if (!loading && !user) router.push('/discover')
  }, [user, loading, router])

  const loadMore = async () => {
    if (!user || loadingMore) return
    setLoadingMore(true)
    const { data } = await supabase.rpc('get_earnings_summary' as any, { p_offset: txOffset.current, p_limit: 20 } as any)
    const summary = (data ?? {}) as any
    const more = (summary.transactions ?? []) as Transaction[]
    setTransactions(prev => [...prev, ...more])
    setHasMore(summary.has_more ?? false)
    txOffset.current += more.length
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
      const snapshot = { ...payoutData, method: selectedMethod }
      const { data, error } = await supabase.rpc('request_earnings_withdrawal' as any, { p_amount_cents: cents, p_payout_snapshot: snapshot } as any)
      if (error) throw error
      void supabase.from('profiles').update({ payout_method: snapshot } as any).eq('id', user.id)
      setBalance((data as any)?.balance_cents ?? (balance - cents))
      setSuccess(true)
      setShowWithdraw(false)
      reloadEarnings()
    } catch {
      showToast('Something went wrong')
    }
    setWithdrawing(false)
  }

  const formatType = (tx: Transaction) => {
    if (tx.entry_type === 'booking_credit') return 'Booking received'
    if (tx.entry_type === 'withdrawal_hold') return 'Withdrawal requested'
    if (tx.entry_type === 'withdrawal_complete') return 'Withdrawal completed'
    if (tx.entry_type === 'withdrawal_reversal') return 'Withdrawal returned'
    if (tx.entry_type === 'admin_adjustment') return 'Balance adjustment'
    return 'Transaction'
  }

  const txIcon = (tx: Transaction) => {
    if (tx.entry_type.startsWith('withdrawal')) return '↑'
    if (tx.entry_type === 'booking_credit') return '📅'
    return '•'
  }

  const isDebit = (tx: Transaction) => tx.amount_cents < 0

  const dollars = (balance / 100).toFixed(2)
  const maxWithdraw = (balance / 100).toFixed(2)
  const withdrawCents = Math.round(parseFloat(withdrawAmount || '0') * 100)
  const withdrawValid = withdrawCents >= 100 && withdrawCents <= balance

  const selectedMethodDef = METHODS.find(m => m.key === selectedMethod)!

  if (loading) return <AuthLoadingScreen />

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', fontFamily: 'Inter, sans-serif' }}>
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
          {totalEarned > 0 && (
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
              ${(totalEarned / 100).toFixed(2)} total earned
            </p>
          )}
          <div style={{ display: 'flex', gap: '10px', marginTop: '22px' }}>
            <button
              onClick={() => historyRef.current?.scrollIntoView({ behavior: 'smooth' })}
              style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}
            >
              History
            </button>
            <button
              onClick={openWithdraw}
              disabled={balance <= 0}
              style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', background: balance > 0 ? '#7C3AED' : 'var(--border)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: balance > 0 ? 'pointer' : 'not-allowed', fontFamily: 'Inter, sans-serif', opacity: balance <= 0 ? 0.5 : 1 }}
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
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '22px', color: 'var(--text)', margin: '0 0 8px', fontWeight: 300 }}>Request submitted</p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 24px', lineHeight: 1.5 }}>Your withdrawal is pending review. Payouts are typically processed within 3–5 business days.</p>
            <button onClick={() => setSuccess(false)} style={{ padding: '11px 28px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Done</button>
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
                              <input style={inputStyle} placeholder="Account holder legal name" value={payoutData.wire_name ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_name: e.target.value }))} />
                              <input style={inputStyle} placeholder="Bank name" value={payoutData.wire_bank ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_bank: e.target.value }))} />
                              <input style={inputStyle} placeholder="Routing number (9 digits)" value={payoutData.wire_routing ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_routing: e.target.value }))} />
                              <input style={inputStyle} placeholder="Account number" value={payoutData.wire_account ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_account: e.target.value }))} />
                              <div style={{ display: 'flex', gap: '8px' }}>
                                {(['checking', 'savings'] as const).map(t => (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => setPayoutData(p => ({ ...p, wire_account_type: t }))}
                                    style={{ flex: 1, padding: '9px', borderRadius: '8px', border: `1px solid ${payoutData.wire_account_type === t ? '#7C3AED' : 'var(--border)'}`, background: payoutData.wire_account_type === t ? 'rgba(124,58,237,0.12)' : 'var(--bg)', color: payoutData.wire_account_type === t ? '#7C3AED' : 'var(--text)', fontSize: '13px', fontFamily: 'Inter, sans-serif', cursor: 'pointer', textTransform: 'capitalize' }}
                                  >
                                    {t}
                                  </button>
                                ))}
                              </div>
                              <input style={inputStyle} placeholder="Billing address" value={payoutData.wire_address ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_address: e.target.value }))} />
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
                    style={{ width: '100%', padding: '13px', borderRadius: '12px', border: 'none', background: '#7C3AED', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}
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
                  <button onClick={() => setStep(1)} style={{ flex: 1, padding: '13px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Back</button>
                  <button
                    onClick={() => setStep(3)}
                    disabled={!withdrawValid}
                    style={{ flex: 2, padding: '13px', borderRadius: '12px', border: 'none', background: withdrawValid ? '#7C3AED' : 'var(--border)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: withdrawValid ? 'pointer' : 'not-allowed', fontFamily: 'Inter, sans-serif', opacity: withdrawValid ? 1 : 0.5 }}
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
                    <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Method</span>
                    <span style={{ fontSize: '14px', color: 'var(--text)' }}>{selectedMethodDef.icon} {selectedMethodDef.label}</span>
                  </div>
                  {payoutDetailLines(selectedMethod, payoutData).map(line => (
                    <div key={line} style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px' }}>
                      <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{line.split(': ')[0]}</span>
                      <span style={{ fontSize: '14px', color: 'var(--text)' }}>{line.split(': ').slice(1).join(': ')}</span>
                    </div>
                  ))}
                </div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 12px' }}>
                  Review the details above — this is exactly what we'll use to pay you. Go back to edit anything before confirming.
                </p>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 20px' }}>
                  Payouts are processed manually within 3–5 business days. Platform credit only, not FDIC insured.
                </p>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button onClick={() => setStep(2)} style={{ flex: 1, padding: '13px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Back</button>
                  <button
                    onClick={handleWithdraw}
                    disabled={withdrawing}
                    style={{ flex: 2, padding: '13px', borderRadius: '12px', border: 'none', background: '#7C3AED', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: withdrawing ? 'not-allowed' : 'pointer', fontFamily: 'Inter, sans-serif', opacity: withdrawing ? 0.7 : 1 }}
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
                        {debit ? '−' : '+'}${(Math.abs(tx.amount_cents) / 100).toFixed(2)}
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
                    style={{ background: 'none', border: 'none', color: '#7C3AED', fontSize: '14px', fontWeight: 500, cursor: loadingMore ? 'default' : 'pointer', fontFamily: 'Inter, sans-serif', padding: '4px 0' }}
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
        <div style={{ position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 20px)', left: '50%', transform: 'translateX(-50%)', background: 'rgba(30,30,40,0.95)', color: '#fff', padding: '10px 20px', borderRadius: '20px', fontSize: '13px', fontFamily: 'Inter, sans-serif', zIndex: 999, whiteSpace: 'nowrap', boxShadow: '0 4px 16px rgba(0,0,0,0.4)' }}>
          {toast}
        </div>
      )}
    </div>
  )
}
