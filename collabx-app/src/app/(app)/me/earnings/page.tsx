'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

type PayoutMethod = 'cashapp' | 'venmo' | 'zelle' | 'wire' | 'paypal'

interface PayoutData {
  method: PayoutMethod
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

const METHOD_LABELS: Record<PayoutMethod, string> = {
  cashapp: 'Cash App',
  venmo: 'Venmo',
  zelle: 'Zelle',
  wire: 'Wire Transfer',
  paypal: 'PayPal',
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '12px 14px', borderRadius: '10px',
  background: 'var(--bg)', border: '1px solid var(--border)',
  fontSize: '15px', outline: 'none', color: 'var(--text)',
  fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '10px', fontWeight: 500,
  color: 'var(--text-muted)', marginBottom: '6px',
  textTransform: 'uppercase', letterSpacing: '0.8px',
  fontFamily: 'Space Grotesk, sans-serif',
}

export default function EarningsPage() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const [balance, setBalance] = useState(0)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [selectedMethod, setSelectedMethod] = useState<PayoutMethod>('cashapp')
  const [saveMethod, setSaveMethod] = useState(false)
  const [payoutData, setPayoutData] = useState<PayoutData>({ method: 'cashapp' })
  const [withdrawing, setWithdrawing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    if (!loading && !user) router.push('/discover')
  }, [user, loading, router])

  useEffect(() => {
    if (!user) return
    fetchData()
  }, [user])

  const fetchData = async () => {
    if (!user) return
    const [{ data: prof }, { data: txns }] = await Promise.all([
      supabase.from('profiles').select('token_balance, payout_method').eq('id', user.id).single(),
      supabase.from('token_transactions')
        .select('id, created_at, amount, type, reference_type, from_user_id')
        .or(`from_user_id.eq.${user.id},to_user_id.eq.${user.id}`)
        .order('created_at', { ascending: false })
        .limit(20),
    ])
    if (prof) {
      setBalance((prof as any).token_balance ?? 0)
      if ((prof as any).payout_method) {
        const pm = (prof as any).payout_method as PayoutData
        setPayoutData(pm)
        setSelectedMethod(pm.method ?? 'cashapp')
      }
    }
    if (txns) setTransactions(txns as Transaction[])
  }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2000)
  }

  const handleWithdraw = async () => {
    if (balance <= 0 || !user) return
    setWithdrawing(true)
    try {
      if (saveMethod) {
        await supabase.from('profiles').update({ payout_method: { ...payoutData, method: selectedMethod } } as any).eq('id', user.id)
      }
      await supabase.from('token_transactions').insert({
        from_user_id: user.id,
        to_user_id: null,
        amount: balance,
        type: 'withdrawal',
        reference_type: 'payout',
      } as any)
      await supabase.from('profiles').update({ token_balance: 0 } as any).eq('id', user.id)
      setBalance(0)
      showToast('Withdrawal submitted')
      fetchData()
    } catch {
      showToast('Something went wrong')
    }
    setWithdrawing(false)
  }

  const handleSaveMethod = async () => {
    if (!user) return
    setSaving(true)
    await supabase.from('profiles').update({ payout_method: { ...payoutData, method: selectedMethod } } as any).eq('id', user.id)
    setSaving(false)
    showToast('Payment method saved')
  }

  const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

  const formatType = (tx: Transaction) => {
    if (tx.type === 'withdrawal') return 'Withdrawal'
    if (tx.type === 'booking') return tx.from_user_id === user?.id ? 'Booking payment sent' : 'Booking payment received'
    if (tx.type === 'tip') return 'Tip received'
    if (tx.type === 'unlock') return 'Content unlock'
    return tx.type
  }

  const isDebit = (tx: Transaction) => tx.type === 'withdrawal' || tx.from_user_id === user?.id

  if (loading) return null

  const dollars = (balance / 100).toFixed(2)

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)' }}>
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
        <button onClick={() => router.back()} style={{ position: 'absolute', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>Earnings</span>
      </div>

      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '80px 16px 100px' }}>

        {/* Balance card */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '24px', marginBottom: '16px', textAlign: 'center' }}>
          <p style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 8px' }}>Available Balance</p>
          <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '44px', color: 'var(--text)', margin: '0 0 20px', lineHeight: 1 }}>${dollars}</p>
          <button
            onClick={handleWithdraw}
            disabled={balance <= 0 || withdrawing}
            style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: balance > 0 ? 'var(--teal)' : 'var(--border)', color: '#fff', fontSize: '15px', fontWeight: 500, cursor: balance > 0 && !withdrawing ? 'pointer' : 'not-allowed', fontFamily: 'Space Grotesk, sans-serif', opacity: withdrawing ? 0.6 : 1 }}>
            {withdrawing ? 'Processing…' : balance <= 0 ? 'No balance to withdraw' : 'Withdraw Funds'}
          </button>
        </div>

        {/* Payout method */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '16px' }}>
          <p style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 14px' }}>Payout Method</p>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '16px' }}>
            {(Object.keys(METHOD_LABELS) as PayoutMethod[]).map(m => (
              <button key={m} onClick={() => setSelectedMethod(m)} style={{ padding: '6px 12px', borderRadius: '99px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${selectedMethod === m ? 'var(--teal)' : 'var(--border)'}`, background: selectedMethod === m ? 'rgba(192,132,252,0.12)' : 'transparent', color: selectedMethod === m ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                {METHOD_LABELS[m]}
              </button>
            ))}
          </div>

          {selectedMethod === 'cashapp' && (
            <div style={{ marginBottom: '12px' }}>
              <label style={labelStyle}>$Cashtag</label>
              <input style={inputStyle} placeholder="$username" value={payoutData.cashapp_tag ?? ''} onChange={e => setPayoutData(p => ({ ...p, cashapp_tag: e.target.value }))} />
            </div>
          )}
          {selectedMethod === 'venmo' && (
            <div style={{ marginBottom: '12px' }}>
              <label style={labelStyle}>Venmo username</label>
              <input style={inputStyle} placeholder="@username" value={payoutData.venmo_username ?? ''} onChange={e => setPayoutData(p => ({ ...p, venmo_username: e.target.value }))} />
            </div>
          )}
          {selectedMethod === 'zelle' && (
            <div style={{ marginBottom: '12px' }}>
              <label style={labelStyle}>Phone or email</label>
              <input style={inputStyle} placeholder="+1 (555) 000-0000 or email" value={payoutData.zelle_contact ?? ''} onChange={e => setPayoutData(p => ({ ...p, zelle_contact: e.target.value }))} />
            </div>
          )}
          {selectedMethod === 'wire' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '12px' }}>
              <div><label style={labelStyle}>Bank Name</label><input style={inputStyle} placeholder="Chase, Wells Fargo…" value={payoutData.wire_bank ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_bank: e.target.value }))} /></div>
              <div><label style={labelStyle}>Routing Number</label><input style={inputStyle} placeholder="9 digits" value={payoutData.wire_routing ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_routing: e.target.value }))} /></div>
              <div><label style={labelStyle}>Account Number</label><input style={inputStyle} placeholder="Account number" value={payoutData.wire_account ?? ''} onChange={e => setPayoutData(p => ({ ...p, wire_account: e.target.value }))} /></div>
            </div>
          )}
          {selectedMethod === 'paypal' && (
            <div style={{ marginBottom: '12px' }}>
              <label style={labelStyle}>PayPal email</label>
              <input style={inputStyle} type="email" placeholder="you@email.com" value={payoutData.paypal_email ?? ''} onChange={e => setPayoutData(p => ({ ...p, paypal_email: e.target.value }))} />
            </div>
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginBottom: '12px' }}>
            <input type="checkbox" checked={saveMethod} onChange={e => setSaveMethod(e.target.checked)} style={{ width: '15px', height: '15px', accentColor: 'var(--teal)' }} />
            <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>Save this payment method</span>
          </label>

          <button onClick={handleSaveMethod} disabled={saving} style={{ width: '100%', padding: '12px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', opacity: saving ? 0.6 : 1 }}>
            {saving ? 'Saving…' : 'Save Payment Method'}
          </button>

          <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '14px', lineHeight: 1.6 }}>
            Payouts are processed manually within 3–5 business days. CollabX is not a money services business. Earnings reflect platform credit only and are not FDIC insured.
          </p>
        </div>

        {/* Recent activity */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px' }}>
          <p style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 14px' }}>Recent Activity</p>
          {transactions.length === 0 ? (
            <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center', padding: '16px 0' }}>No activity yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {transactions.map((tx, i) => (
                <div key={tx.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: i < transactions.length - 1 ? '1px solid var(--border)' : 'none' }}>
                  <div>
                    <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{formatType(tx)}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>{formatDate(tx.created_at)}</div>
                  </div>
                  <div style={{ fontSize: '14px', color: isDebit(tx) ? 'var(--red)' : 'var(--green)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
                    {isDebit(tx) ? '-' : '+'}${(tx.amount / 100).toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {toast && (
        <div style={{ position: 'fixed', bottom: '90px', left: '50%', transform: 'translateX(-50%)', background: 'rgba(34,197,94,0.9)', color: '#fff', padding: '10px 20px', borderRadius: '99px', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', zIndex: 999, whiteSpace: 'nowrap' }}>{toast}</div>
      )}
    </div>
  )
}
