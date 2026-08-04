'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

const ADMIN_USER_ID = '88806565-01b8-49ea-b518-2afa3be4da04'

type Tab = 'overview' | 'finances' | 'marketing' | 'users' | 'verifications' | 'support'
type DateRange = '7d' | '30d' | '90d' | 'all'
type TxType = 'all' | 'gold' | 'boosts' | 'superlikes' | 'token_purchase' | 'booking'
type UserTypeFilter = 'all' | 'creator' | 'fan' | 'studio'
type StatusFilter = 'all' | 'active' | 'suspended'

// ── Utilities ────────────────────────────────────────────────────────────────

function timeAgo(iso: string): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

async function adminFetch(path: string, options?: RequestInit) {
  const { data: { session } } = await supabase.auth.getSession()
  const token = session?.access_token ?? ''
  return fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...((options?.headers as Record<string, string>) ?? {}),
    },
  })
}

// ── Shared UI ────────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '40px 0' }}>
      <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.75s linear infinite' }} />
    </div>
  )
}

function Avatar({ url, name, size = 32 }: { url?: string | null; name?: string | null; size?: number }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, background: 'var(--card)', border: '1px solid var(--border)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {url
        ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <span style={{ fontSize: size * 0.38, fontFamily: 'Georgia, serif', fontStyle: 'italic', color: 'var(--text-muted)' }}>{name?.[0]?.toUpperCase() ?? '?'}</span>
      }
    </div>
  )
}

function TypeBadge({ type }: { type: string }) {
  const clr: Record<string, string> = { token_purchase: '#22c55e', purchase: '#22c55e', booking: '#3b82f6', gift: '#F59E0B', withdrawal: '#ef4444' }
  const c = clr[type] ?? 'var(--text-muted)'
  return (
    <span style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10px', fontFamily: 'Inter, sans-serif', fontWeight: 500, background: `${c}22`, color: c, border: `1px solid ${c}44`, whiteSpace: 'nowrap' }}>
      {type.replace(/_/g, ' ')}
    </span>
  )
}

function PillBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ padding: '6px 14px', borderRadius: '20px', border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`, background: active ? 'rgba(155,92,246,0.12)' : 'transparent', color: active ? 'var(--teal)' : 'var(--text-muted)', fontSize: '12px', fontFamily: 'Inter, sans-serif', cursor: 'pointer', whiteSpace: 'nowrap' }}>
      {label}
    </button>
  )
}

function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
      style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Inter, sans-serif', outline: 'none', boxSizing: 'border-box' } as React.CSSProperties}
    />
  )
}

function Pagination({ page, hasMore, onPrev, onNext }: { page: number; hasMore: boolean; onPrev: () => void; onNext: () => void }) {
  const s = (disabled: boolean): React.CSSProperties => ({ padding: '8px 18px', borderRadius: '8px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.4 : 1, fontSize: '13px', fontFamily: 'Inter, sans-serif' })
  return (
    <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', paddingTop: '8px' }}>
      <button onClick={onPrev} disabled={page === 0} style={s(page === 0)}>Previous</button>
      <span style={{ display: 'flex', alignItems: 'center', fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>Page {page + 1}</span>
      <button onClick={onNext} disabled={!hasMore} style={s(!hasMore)}>Next</button>
    </div>
  )
}

// ── Overview Tab ─────────────────────────────────────────────────────────────

function OverviewTab({ showToast: _showToast }: { showToast: (m: string) => void }) {
  const [range, setRange] = useState<'day' | 'week' | 'month' | 'year' | 'all'>('month')
  const [stats, setStats] = useState({ newUsers: 0, bookings: 0, amountSpentCents: 0, goldPurchases: 0, boostPurchases: 0, grossIncomeCents: 0, transactionVolumeCents: 0 })
  const [recentTx, setRecentTx] = useState<any[]>([])
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    const run = async () => {
      setBusy(true)
      const response = await adminFetch(`/api/admin/overview?range=${range}`)
      const body = await response.json()
      if (!response.ok) { _showToast(body.error ?? 'Dashboard failed to load'); setBusy(false); return }
      setStats(body.metrics)
      setRecentTx(body.recentPurchases ?? [])
      setBusy(false)
    }
    run()
  }, [range, _showToast])

  if (busy) return <Spinner />

  const cards = [
    { label: 'New users', value: stats.newUsers.toLocaleString() },
    { label: 'Bookings', value: stats.bookings.toLocaleString() },
    { label: 'Amount spent', value: `$${(stats.amountSpentCents / 100).toFixed(2)}` },
    { label: 'Gold purchases', value: stats.goldPurchases.toLocaleString() },
    { label: 'Boost purchases', value: stats.boostPurchases.toLocaleString() },
    { label: 'Income gained', value: `$${(stats.grossIncomeCents / 100).toFixed(2)}` },
    { label: 'Transaction volume', value: `$${(stats.transactionVolumeCents / 100).toFixed(2)}` },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {(['day', 'week', 'month', 'year', 'all'] as const).map(item => <PillBtn key={item} label={item === 'all' ? 'All time' : item[0].toUpperCase() + item.slice(1)} active={range === item} onClick={() => setRange(item)} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
        {cards.map(c => (
          <div key={c.label} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '28px', color: 'var(--teal)', marginBottom: '4px' }}>{c.value}</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>{c.label}</div>
          </div>
        ))}
      </div>

      <div>
        <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)', margin: '0 0 12px' }}>Recent Activity</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {recentTx.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', margin: 0 }}>No transactions yet.</p>}
          {recentTx.map((tx: any) => (
            <div key={tx.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', padding: '10px 12px' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {String(tx.type).replace(/_/g, ' ')}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
                  ${(Number(tx.amount_cents) / 100).toFixed(2)}
                </div>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap' }}>{timeAgo(tx.created_at)}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px' }}>
        <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500, marginBottom: '6px' }}>Visit Analytics</div>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginBottom: '12px', lineHeight: 1.55 }}>
          Vercel Analytics visit data is not embeddable via API — view it in the Vercel dashboard.
        </div>
        <a href="https://vercel.com/analytics" target="_blank" rel="noreferrer"
          style={{ display: 'inline-block', padding: '8px 16px', borderRadius: '8px', background: 'var(--teal)', color: '#fff', fontSize: '13px', fontFamily: 'Inter, sans-serif', textDecoration: 'none', fontWeight: 500 }}>
          Open Vercel Analytics →
        </a>
      </div>
    </div>
  )
}

// ── Finances Tab ─────────────────────────────────────────────────────────────

function FinancesTab({ showToast }: { showToast: (m: string) => void }) {
  const [financeSubTab, setFinanceSubTab] = useState<'transactions' | 'balances' | 'withdrawals'>('transactions')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', gap: '3px', background: 'var(--card)', borderRadius: '10px', padding: '3px', alignSelf: 'flex-start', border: '1px solid var(--border)' }}>
        {(['transactions', 'balances', 'withdrawals'] as const).map(t => (
          <button key={t} onClick={() => setFinanceSubTab(t)} style={{ padding: '6px 18px', borderRadius: '8px', border: 'none', cursor: 'pointer', background: financeSubTab === t ? 'var(--bg)' : 'transparent', color: financeSubTab === t ? 'var(--text)' : 'var(--text-muted)', fontSize: '13px', fontFamily: 'Inter, sans-serif', fontWeight: 500 }}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {financeSubTab === 'transactions' && <TransactionsSubTab showToast={showToast} />}
      {financeSubTab === 'balances' && <BalancesSubTab showToast={showToast} />}
      {financeSubTab === 'withdrawals' && <WithdrawalsSubTab showToast={showToast} />}
    </div>
  )
}

function TransactionsSubTab({ showToast: _showToast }: { showToast: (m: string) => void }) {
  const [dateRange, setDateRange] = useState<DateRange>('30d')
  const [txType, setTxType] = useState<TxType>('all')
  const [search, setSearch] = useState('')
  const [transactions, setTransactions] = useState<any[]>([])
  const [busy, setBusy] = useState(true)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [totals, setTotals] = useState({ grossCents: 0, platformCents: 0, transactions: 0 })

  const loadTx = useCallback(async (p = 0) => {
    setBusy(true)
    const params = new URLSearchParams({ page: String(p), range: dateRange, type: txType, search })
    const response = await adminFetch(`/api/admin/finances?${params}`)
    const body = await response.json()
    if (!response.ok) { _showToast(body.error ?? 'Finances failed to load'); setBusy(false); return }
    setHasMore(Boolean(body.hasMore))
    setTransactions(body.data ?? [])
    setTotals(body.totals ?? { grossCents: 0, platformCents: 0, transactions: 0 })
    setPage(p)
    setBusy(false)
  }, [dateRange, txType, search])

  useEffect(() => { loadTx(0) }, [loadTx])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: '8px' }}>
        {[['Volume', `$${(totals.grossCents / 100).toFixed(2)}`], ['Platform income', `$${(totals.platformCents / 100).toFixed(2)}`], ['Transactions', totals.transactions.toLocaleString()]].map(([label, value]) => <div key={label} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px' }}><div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>{label}</div><div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '22px', color: 'var(--teal)', marginTop: '4px' }}>{value}</div></div>)}
      </div>

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {(['7d', '30d', '90d', 'all'] as DateRange[]).map(r => (
          <PillBtn key={r} label={r === '7d' ? 'Last 7 days' : r === '30d' ? 'Last 30 days' : r === '90d' ? 'Last 90 days' : 'All time'} active={dateRange === r} onClick={() => setDateRange(r)} />
        ))}
      </div>

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {(['all', 'gold', 'boosts', 'superlikes', 'token_purchase', 'booking'] as TxType[]).map(t => (
          <PillBtn key={t} label={t === 'all' ? 'All' : t === 'token_purchase' ? 'Token Purchase' : t.charAt(0).toUpperCase() + t.slice(1)} active={txType === t} onClick={() => setTxType(t)} />
        ))}
      </div>

      <SearchInput value={search} onChange={setSearch} placeholder="Search by name…" />

      {busy ? <Spinner /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {transactions.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', margin: 0 }}>No transactions.</p>}
          {transactions.map((tx: any) => (
            <div key={tx.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', padding: '10px 12px' }}>
              <Avatar url={tx.user?.avatar_url} name={tx.user?.display_name} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {tx.user?.display_name ?? 'Unknown'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px', flexWrap: 'wrap' }}>
                  <TypeBadge type={tx.type} />
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
                    ${(Number(tx.gross_cents) / 100).toFixed(2)} volume · ${(Number(tx.platform_cents) / 100).toFixed(2)} platform
                  </span>
                </div>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap', flexShrink: 0 }}>{fmtDate(tx.created_at)}</span>
            </div>
          ))}
        </div>
      )}

      <Pagination page={page} hasMore={hasMore} onPrev={() => loadTx(page - 1)} onNext={() => loadTx(page + 1)} />
    </div>
  )
}

function BalancesSubTab({ showToast }: { showToast: (m: string) => void }) {
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const [busy, setBusy] = useState(true)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)

  const load = useCallback(async (p = 0) => {
    setBusy(true)
    const params = new URLSearchParams({ page: String(p), search })
    const response = await adminFetch(`/api/admin/balances?${params}`)
    const body = await response.json()
    if (!response.ok) { showToast(body.error ?? 'Balances failed to load'); setBusy(false); return }
    setRows(body.data ?? [])
    setHasMore(Boolean(body.hasMore))
    setPage(p)
    setBusy(false)
  }, [search, showToast])

  useEffect(() => { load(0) }, [load])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <SearchInput value={search} onChange={setSearch} placeholder="Search creators…" />
      {busy ? <Spinner /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {rows.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', margin: 0 }}>No creators found.</p>}
          {rows.map((row: any) => (
            <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', padding: '10px 12px' }}>
              <Avatar url={row.avatar_url} name={row.display_name} />
              <div style={{ flex: 1, minWidth: 0, fontSize: '13px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {row.display_name ?? 'Unknown'}
              </div>
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '16px', color: 'var(--teal)', flexShrink: 0 }}>
                ${(row.balance_cents / 100).toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} hasMore={hasMore} onPrev={() => load(page - 1)} onNext={() => load(page + 1)} />
    </div>
  )
}

function payoutDetailLines(snapshot: any): string[] {
  if (!snapshot) return []
  switch (snapshot.method) {
    case 'cashapp': return snapshot.cashapp_tag ? [`Cash App: ${snapshot.cashapp_tag}`] : []
    case 'venmo': return snapshot.venmo_username ? [`Venmo: ${snapshot.venmo_username}`] : []
    case 'zelle': return snapshot.zelle_contact ? [`Zelle: ${snapshot.zelle_contact}`] : []
    case 'paypal': return snapshot.paypal_email ? [`PayPal: ${snapshot.paypal_email}`] : []
    case 'wire': return [
      snapshot.wire_name && `Name: ${snapshot.wire_name}`,
      snapshot.wire_bank && `Bank: ${snapshot.wire_bank}`,
      snapshot.wire_routing && `Routing: ${snapshot.wire_routing}`,
      snapshot.wire_account && `Account: ${snapshot.wire_account}`,
      snapshot.wire_account_type && `Type: ${snapshot.wire_account_type}`,
      snapshot.wire_address && `Address: ${snapshot.wire_address}`,
    ].filter(Boolean) as string[]
    default: return []
  }
}

function WithdrawalsSubTab({ showToast }: { showToast: (m: string) => void }) {
  const [subTab, setSubTab] = useState<'pending' | 'history'>('pending')
  const [items, setItems] = useState<any[]>([])
  const [busy, setBusy] = useState(true)
  const [processing, setProcessing] = useState<string | null>(null)

  const load = useCallback(async () => {
    setBusy(true)
    const res = await adminFetch(`/api/admin/withdrawals?status=${subTab === 'pending' ? 'pending' : 'history'}`)
    const body = await res.json()
    if (!res.ok) { showToast(body.error ?? 'Withdrawals failed to load'); setBusy(false); return }
    setItems(body.data ?? [])
    setBusy(false)
  }, [subTab, showToast])

  useEffect(() => { load() }, [load])

  const settle = async (w: any, action: 'complete' | 'cancel') => {
    let providerReference: string | null = null
    if (action === 'cancel') {
      providerReference = window.prompt('Reason for cancelling this withdrawal?')?.trim() || null
      if (!providerReference) return
    }
    setProcessing(w.id)
    const res = await adminFetch('/api/admin/withdrawals', {
      method: 'POST',
      body: JSON.stringify({ withdrawalId: w.id, action, providerReference }),
    })
    const body = await res.json()
    if (!res.ok) { showToast(body.error ?? 'Action failed'); setProcessing(null); return }
    setItems(prev => prev.filter((x: any) => x.id !== w.id))
    showToast(action === 'complete' ? 'Withdrawal marked complete' : 'Withdrawal cancelled, balance restored')
    setProcessing(null)
  }

  const statusColor = (s: string) => s === 'pending' ? '#F59E0B' : s === 'completed' ? '#22c55e' : '#ef4444'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', gap: '3px', background: 'var(--card)', borderRadius: '10px', padding: '3px', alignSelf: 'flex-start', border: '1px solid var(--border)' }}>
        {(['pending', 'history'] as const).map(t => (
          <button key={t} onClick={() => setSubTab(t)} style={{ padding: '6px 18px', borderRadius: '8px', border: 'none', cursor: 'pointer', background: subTab === t ? 'var(--bg)' : 'transparent', color: subTab === t ? 'var(--text)' : 'var(--text-muted)', fontSize: '13px', fontFamily: 'Inter, sans-serif', fontWeight: 500 }}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {busy ? <Spinner /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {items.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', margin: 0 }}>No {subTab === 'pending' ? 'pending' : ''} withdrawals.</p>}
          {items.map((w: any) => {
            const isProcessing = processing === w.id
            const lines = payoutDetailLines(w.payout_snapshot)
            return (
              <div key={w.id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Avatar url={w.user?.avatar_url} name={w.user?.display_name} size={40} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500 }}>{w.user?.display_name ?? 'Unknown'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>Requested {fmtDate(w.requested_at)}</div>
                  </div>
                  <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'var(--teal)', flexShrink: 0 }}>${(w.amount_cents / 100).toFixed(2)}</span>
                </div>

                {lines.length > 0 && (
                  <div style={{ padding: '9px 11px', borderRadius: '9px', background: 'var(--bg)', fontSize: '12px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    {lines.map(line => <span key={line}>{line}</span>)}
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontFamily: 'Inter, sans-serif', background: `${statusColor(w.status)}22`, color: statusColor(w.status), border: `1px solid ${statusColor(w.status)}44`, fontWeight: 500 }}>
                    {w.status}
                  </span>
                  {w.provider_reference && <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>{w.provider_reference}</span>}
                </div>

                {subTab === 'pending' && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => settle(w, 'complete')} disabled={isProcessing} style={{ flex: 1, padding: '10px', borderRadius: '10px', border: 'none', background: '#22c55e', color: '#fff', cursor: isProcessing ? 'not-allowed' : 'pointer', fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: '13px', opacity: isProcessing ? 0.5 : 1 }}>
                      {isProcessing ? '…' : 'Mark Paid'}
                    </button>
                    <button onClick={() => settle(w, 'cancel')} disabled={isProcessing} style={{ flex: 1, padding: '10px', borderRadius: '10px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', cursor: isProcessing ? 'not-allowed' : 'pointer', fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: '13px', opacity: isProcessing ? 0.5 : 1 }}>
                      {isProcessing ? '…' : 'Cancel'}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Users Tab ────────────────────────────────────────────────────────────────

const PAGE_USR = 20

function UsersTab({ showToast }: { showToast: (m: string) => void }) {
  const [typeFilter, setTypeFilter] = useState<UserTypeFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState<any[]>([])
  const [busy, setBusy] = useState(true)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [detailUser, setDetailUser] = useState<any>(null)

  const loadUsers = useCallback(async (p = 0) => {
    setBusy(true)
    const params = new URLSearchParams({ page: String(p), type: typeFilter, status: statusFilter, search })
    const response = await adminFetch(`/api/admin/users/suspend?${params}`)
    const body = await response.json()
    if (!response.ok) { showToast(body.error ?? 'Users failed to load'); setBusy(false); return }
    setHasMore(Boolean(body.hasMore))
    setUsers(body.data ?? [])
    setPage(p)
    setBusy(false)
  }, [typeFilter, statusFilter, search, showToast])

  useEffect(() => { loadUsers(0) }, [loadUsers])

  const toggleSuspend = async (userId: string, cur: boolean) => {
    const res = await adminFetch('/api/admin/users/suspend', {
      method: 'POST',
      body: JSON.stringify({ profile_id: userId, suspended: !cur }),
    })
    if (!res.ok) { showToast('Action failed'); return }
    setUsers(prev => prev.map((u: any) => u.id === userId ? { ...u, suspended: !cur } : u))
    showToast(!cur ? 'User suspended' : 'User unsuspended')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {(['all', 'creator', 'fan', 'studio'] as UserTypeFilter[]).map(t => (
          <PillBtn key={t} label={t.charAt(0).toUpperCase() + t.slice(1)} active={typeFilter === t} onClick={() => setTypeFilter(t)} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {(['all', 'active', 'suspended'] as StatusFilter[]).map(s => (
          <PillBtn key={s} label={s.charAt(0).toUpperCase() + s.slice(1)} active={statusFilter === s} onClick={() => setStatusFilter(s)} />
        ))}
      </div>
      <SearchInput value={search} onChange={setSearch} placeholder="Search by name…" />

      {busy ? <Spinner /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {users.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', margin: 0 }}>No users found.</p>}
          {users.map((u: any) => (
            <div key={u.id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Avatar url={u.avatar_url} name={u.display_name} size={40} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500 }}>{u.display_name ?? 'Unknown'}</span>
                    <span style={{ padding: '1px 7px', borderRadius: '20px', fontSize: '10px', fontFamily: 'Inter, sans-serif', background: u.user_type?.includes('verified') ? 'rgba(155,92,246,0.15)' : 'rgba(255,255,255,0.07)', color: u.user_type?.includes('verified') ? 'var(--teal)' : 'var(--text-muted)' }}>
                      {u.user_type ?? 'fan'}
                    </span>
                    {u.suspended && <span style={{ padding: '1px 7px', borderRadius: '20px', fontSize: '10px', fontFamily: 'Inter, sans-serif', background: 'rgba(239,68,68,0.15)', color: '#ef4444' }}>suspended</span>}
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
                    Joined {fmtDate(u.created_at)} · {u.total_swipes ?? 0} swipes · {u.reels_uploaded ?? 0} reels · {u.tokens_earned ?? 0} tokens earned
                  </span>
                </div>
                <button onClick={() => toggleSuspend(u.id, !!u.suspended)} style={{ padding: '6px 12px', borderRadius: '8px', border: `1px solid ${u.suspended ? 'var(--green)' : '#ef4444'}`, background: 'transparent', cursor: 'pointer', color: u.suspended ? 'var(--green)' : '#ef4444', fontSize: '11px', fontFamily: 'Inter, sans-serif', fontWeight: 500, flexShrink: 0 }}>
                  {u.suspended ? 'Unsuspend' : 'Suspend'}
                </button>
                <button onClick={() => setDetailUser(u)} style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--teal)', background: 'transparent', color: 'var(--teal)', cursor: 'pointer', fontSize: '11px' }}>Manage feed</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} hasMore={hasMore} onPrev={() => loadUsers(page - 1)} onNext={() => loadUsers(page + 1)} />
      {detailUser && <ViewerQueue user={detailUser} onClose={() => setDetailUser(null)} showToast={showToast} />}
    </div>
  )
}

function ViewerQueue({ user, onClose, showToast }: { user: any; onClose: () => void; showToast: (message: string) => void }) {
  const [inventory, setInventory] = useState<any>(null)
  const [reelIds, setReelIds] = useState<string[]>([])
  const [cardIds, setCardIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  useEffect(() => { void adminFetch(`/api/admin/users/detail?userId=${user.id}`).then(async response => { const body = await response.json(); if (!response.ok) return showToast(body.error ?? 'Inventory failed'); setInventory(body); setReelIds((body.overrides ?? []).filter((row: any) => row.content_type === 'reel').map((row: any) => row.content_id)); setCardIds((body.overrides ?? []).filter((row: any) => row.content_type === 'card').map((row: any) => row.content_id)) }) }, [user.id, showToast])
  const reorder = (ids: string[], setIds: (ids: string[]) => void, from: number, to: number) => { const next = [...ids]; const [item] = next.splice(from, 1); next.splice(to, 0, item); setIds(next) }
  const save = async () => { setSaving(true); const response = await adminFetch('/api/admin/users/detail', { method: 'POST', body: JSON.stringify({ userId: user.id, reelIds, cardIds }) }); const body = await response.json(); setSaving(false); if (!response.ok) return showToast(body.error ?? 'Queue failed to save'); showToast('Viewer queues saved'); onClose() }
  const queue = (label: string, ids: string[], setIds: (ids: string[]) => void, options: any[], name: (item: any) => string) => <section><h4 style={{ color: 'var(--text)', marginBottom: '8px' }}>{label}</h4><select defaultValue="" onChange={event => { if (event.target.value && !ids.includes(event.target.value)) setIds([...ids, event.target.value]); event.target.value = '' }} style={{ width: '100%', padding: '10px', background: 'var(--card)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: '8px' }}><option value="">Add content…</option>{options.filter(item => !ids.includes(item.id ?? item.profile_id)).map(item => <option key={item.id ?? item.profile_id} value={item.id ?? item.profile_id}>{name(item)}</option>)}</select><div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>{ids.map((id, index) => { const item = options.find(option => (option.id ?? option.profile_id) === id); return <div key={id} draggable onDragStart={event => event.dataTransfer.setData('text/plain', String(index))} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); reorder(ids, setIds, Number(event.dataTransfer.getData('text/plain')), index) }} style={{ padding: '10px', borderRadius: '8px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', display: 'flex', gap: '8px', cursor: 'grab' }}><span style={{ color: 'var(--text-muted)' }}>☰ {index + 1}</span><span style={{ flex: 1 }}>{item ? name(item) : id}</span><button onClick={() => setIds(ids.filter(value => value !== id))} style={{ border: 0, background: 'none', color: '#ef4444' }}>Remove</button></div> })}</div></section>
  return <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--bg)', overflowY: 'auto', padding: '24px' }}><div style={{ maxWidth: '760px', margin: '0 auto' }}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 style={{ color: 'var(--text)' }}>{user.display_name} · Viewer controls</h2><button onClick={onClose} style={{ border: 0, background: 'none', color: 'var(--text)', fontSize: '24px' }}>×</button></div><p style={{ color: 'var(--text-muted)' }}>Drag queued items into the exact order. After these play, the normal algorithm continues.</p>{!inventory ? <Spinner /> : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: '20px' }}>{queue('Reel queue', reelIds, setReelIds, inventory.reels, item => `${item.profiles?.display_name ?? 'Creator'} · ${item.caption ?? 'Reel'}`)}{queue('Card queue', cardIds, setCardIds, inventory.cards, item => item.profiles?.display_name ?? 'Creator')}</div>}<button onClick={() => void save()} disabled={saving || !inventory} style={{ width: '100%', marginTop: '24px', padding: '13px', border: 0, borderRadius: '10px', background: 'var(--teal)', color: '#fff' }}>{saving ? 'Saving…' : 'Save queues'}</button></div></div>
}

// ── Verifications Tab ────────────────────────────────────────────────────────

function VerificationsTab({ showToast }: { showToast: (m: string) => void }) {
  const [subTab, setSubTab] = useState<'pending' | 'reviewed'>('pending')
  const [items, setItems] = useState<any[]>([])
  const [busy, setBusy] = useState(true)
  const [enlarged, setEnlarged] = useState<string | null>(null)
  const [processing, setProcessing] = useState<string | null>(null)

  const loadVerifications = useCallback(async () => {
    setBusy(true)
    const res = await adminFetch(`/api/admin/verifications?status=${subTab === 'pending' ? 'pending' : 'reviewed'}`)
    const j = await res.json()
    setItems(j.data ?? [])
    setBusy(false)
  }, [subTab])

  useEffect(() => { loadVerifications() }, [loadVerifications])

  const approve = async (v: any) => {
    setProcessing(v.id)
    const res = await adminFetch('/api/admin/verifications', {
      method: 'POST',
      body: JSON.stringify({ action: 'approve', id: v.id, profile_id: v.profile_id }),
    })
    if (!res.ok) { showToast('Approve failed'); setProcessing(null); return }
    setItems(prev => prev.filter((x: any) => x.id !== v.id))
    showToast('Creator approved!')
    setProcessing(null)
  }

  const reject = async (v: any) => {
    const reason = window.prompt('What additional information is required?')?.trim()
    if (!reason) return
    setProcessing(v.id)
    const res = await adminFetch('/api/admin/verifications', {
      method: 'POST',
      body: JSON.stringify({ action: 'reject', id: v.id, profile_id: v.profile_id, reason }),
    })
    if (!res.ok) { showToast('Reject failed'); setProcessing(null); return }
    setItems(prev => [...prev.filter((x: any) => x.id !== v.id), { ...v, status: 'needs_info', reviewer_notes: reason }])
    showToast('Information request sent through Support')
    setProcessing(null)
  }

  const statusColor = (s: string) => s === 'pending' ? '#F59E0B' : s === 'approved' ? '#22c55e' : s === 'needs_info' ? '#9b5cf6' : '#ef4444'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', gap: '3px', background: 'var(--card)', borderRadius: '10px', padding: '3px', alignSelf: 'flex-start', border: '1px solid var(--border)' }}>
        {(['pending', 'reviewed'] as const).map(t => (
          <button key={t} onClick={() => setSubTab(t)} style={{ padding: '6px 18px', borderRadius: '8px', border: 'none', cursor: 'pointer', background: subTab === t ? 'var(--bg)' : 'transparent', color: subTab === t ? 'var(--text)' : 'var(--text-muted)', fontSize: '13px', fontFamily: 'Inter, sans-serif', fontWeight: 500 }}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {busy ? <Spinner /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {items.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', margin: 0 }}>No {subTab} verifications.</p>}
          {items.map((v: any) => {
            const p = v.profile
            const isProcessing = processing === v.id
            return (
              <div key={v.id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Avatar url={p?.avatar_url} name={p?.display_name} size={40} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500 }}>{p?.display_name ?? 'Unknown'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>Submitted {fmtDate(v.submitted_at)}</div>
                  </div>
                  <span style={{ padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontFamily: 'Inter, sans-serif', background: `${statusColor(v.status)}22`, color: statusColor(v.status), border: `1px solid ${statusColor(v.status)}44`, fontWeight: 500, flexShrink: 0 }}>
                    {v.status}
                  </span>
                </div>

                {v.selfie_url && (
                  <div onClick={() => setEnlarged(v.selfie_url as string)} style={{ width: '80px', height: '80px', borderRadius: '8px', overflow: 'hidden', cursor: 'pointer', flexShrink: 0 }}>
                    <img src={v.selfie_url} alt="selfie" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </div>
                )}

                {(v.x_handle || v.onlyfans_handle || v.fansly_handle || v.chaturbate_handle) && (
                  <div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginBottom: '2px' }}>Platform handles</div>
                    <div style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      {v.x_handle && <span>X: {v.x_handle}</span>}
                      {v.onlyfans_handle && <span>OnlyFans: {v.onlyfans_handle}</span>}
                      {v.fansly_handle && <span>Fansly: {v.fansly_handle}</span>}
                      {v.chaturbate_handle && <span>Chaturbate: {v.chaturbate_handle}</span>}
                    </div>
                  </div>
                )}

                {v.reviewer_notes && <div style={{ padding: '9px 11px', borderRadius: '9px', background: 'rgba(155,92,246,.1)', color: 'var(--text)', fontSize: '12px', fontFamily: 'Inter, sans-serif' }}><strong>Requested information:</strong> {v.reviewer_notes}</div>}

                {subTab === 'pending' && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => approve(v)} disabled={isProcessing} style={{ flex: 1, padding: '10px', borderRadius: '10px', border: 'none', background: '#22c55e', color: '#fff', cursor: isProcessing ? 'not-allowed' : 'pointer', fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: '13px', opacity: isProcessing ? 0.5 : 1 }}>
                      {isProcessing ? '…' : 'Approve'}
                    </button>
                    <button onClick={() => reject(v)} disabled={isProcessing} style={{ flex: 1, padding: '10px', borderRadius: '10px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', cursor: isProcessing ? 'not-allowed' : 'pointer', fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: '13px', opacity: isProcessing ? 0.5 : 1 }}>
                      {isProcessing ? '…' : 'Reject'}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {enlarged && (
        <div onClick={() => setEnlarged(null)} style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(0,0,0,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
          <img src={enlarged} alt="" style={{ maxWidth: '100%', maxHeight: '90vh', objectFit: 'contain', borderRadius: '12px' }} onClick={e => e.stopPropagation()} />
          <button onClick={() => setEnlarged(null)} style={{ position: 'absolute', top: '20px', right: '20px', background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', cursor: 'pointer', color: '#fff', fontSize: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
        </div>
      )}
    </div>
  )
}

function SupportTab({ showToast }: { showToast: (m: string) => void }) {
  const [threads, setThreads] = useState<any[]>([])
  const [active, setActive] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(true)
  const loadThreads = useCallback(async () => { setBusy(true); const res = await adminFetch('/api/admin/support'); const body = await res.json(); if (!res.ok) showToast(body.error ?? 'Support failed to load'); else setThreads(body.data ?? []); setBusy(false) }, [showToast])
  useEffect(() => { void loadThreads() }, [loadThreads])
  const open = async (thread: any) => { const res = await adminFetch(`/api/admin/support?conversationId=${thread.id}`); const body = await res.json(); if (!res.ok) return showToast(body.error ?? 'Conversation failed to load'); setActive({ ...thread, profile: body.profile }); setMessages(body.messages ?? []) }
  const send = async () => { if (!active || !text.trim()) return; const content = text.trim(); setText(''); const res = await adminFetch('/api/admin/support', { method: 'POST', body: JSON.stringify({ conversationId: active.id, content }) }); const body = await res.json(); if (!res.ok) { setText(content); return showToast(body.error ?? 'Message failed') } setMessages(prev => [...prev, body.data]); void loadThreads() }
  if (busy) return <Spinner />
  if (active) return <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}><button onClick={() => { setActive(null); void loadThreads() }} style={{ alignSelf: 'flex-start', border: 'none', background: 'none', color: 'var(--teal)', cursor: 'pointer' }}>← All conversations</button><h3 style={{ margin: 0, color: 'var(--text)' }}>{active.profile?.display_name ?? 'User'}</h3><div style={{ minHeight: '45vh', display: 'flex', flexDirection: 'column', gap: '7px' }}>{messages.map(message => <div key={message.id} style={{ alignSelf: message.sender_id === ADMIN_USER_ID ? 'flex-end' : 'flex-start', maxWidth: '75%', padding: '9px 12px', borderRadius: '12px', background: message.sender_id === ADMIN_USER_ID ? 'var(--teal)' : 'var(--card)', color: message.sender_id === ADMIN_USER_ID ? '#fff' : 'var(--text)', fontSize: '13px' }}>{message.content}</div>)}</div><div style={{ display: 'flex', gap: '8px' }}><input value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void send() }} placeholder="Reply as CollabX Support" style={{ flex: 1, padding: '11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)' }} /><button onClick={() => void send()} style={{ border: 0, borderRadius: '10px', padding: '0 18px', background: 'var(--teal)', color: '#fff' }}>Send</button></div></div>
  return <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>{threads.length === 0 && <p style={{ color: 'var(--text-muted)' }}>No support conversations.</p>}{threads.map(thread => <button key={thread.id} onClick={() => void open(thread)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '10px', textAlign: 'left', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', cursor: 'pointer' }}><Avatar url={thread.profile?.avatar_url} name={thread.profile?.display_name} /><span style={{ flex: 1 }}><strong>{thread.profile?.display_name ?? 'Unknown'}</strong><span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{thread.lastMessage?.content}</span></span>{thread.unread > 0 && <span style={{ minWidth: '22px', height: '22px', borderRadius: '11px', background: 'var(--teal)', color: '#fff', display: 'grid', placeItems: 'center', fontSize: '11px' }}>{thread.unread}</span>}</button>)}</div>
}

function MarketingTab({ showToast }: { showToast: (message: string) => void }) {
  const [data, setData] = useState<any>(null)
  const [name, setName] = useState('')
  const [type, setType] = useState<'reel' | 'card'>('reel')
  const [contentId, setContentId] = useState('')
  const [position, setPosition] = useState(2)
  const load = useCallback(async () => { const response = await adminFetch('/api/admin/marketing'); const body = await response.json(); if (!response.ok) showToast(body.error ?? 'Marketing failed to load'); else setData(body) }, [showToast])
  useEffect(() => { void load() }, [load])
  const create = async () => { const response = await adminFetch('/api/admin/marketing', { method: 'POST', body: JSON.stringify({ name, contentType: type, contentId, placementPosition: position }) }); const body = await response.json(); if (!response.ok) return showToast(body.error ?? 'Campaign failed'); setName(''); setContentId(''); showToast('Campaign is active'); void load() }
  const status = async (id: string, next: string) => { const response = await adminFetch('/api/admin/marketing', { method: 'POST', body: JSON.stringify({ action: 'status', id, status: next }) }); if (!response.ok) return showToast('Campaign update failed'); void load() }
  if (!data) return <Spinner />
  const options = type === 'reel' ? data.reels : data.cards
  return <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}><div style={{ padding: '16px', border: '1px solid var(--border)', borderRadius: '14px', background: 'var(--card)', display: 'grid', gap: '10px' }}><h3 style={{ margin: 0, color: 'var(--text)' }}>New CollabX ad campaign</h3><input value={name} onChange={event => setName(event.target.value)} placeholder="Campaign name" style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text)' }} /><div style={{ display: 'flex', gap: '8px' }}><select value={type} onChange={event => { setType(event.target.value as any); setContentId('') }} style={{ padding: '10px', background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: '8px' }}><option value="reel">Reel ad</option><option value="card">Card ad</option></select><select value={contentId} onChange={event => setContentId(event.target.value)} style={{ flex: 1, padding: '10px', background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: '8px' }}><option value="">Choose existing content…</option>{options.map((item: any) => <option key={item.id ?? item.profile_id} value={item.id ?? item.profile_id}>{type === 'reel' ? `${item.profiles?.display_name ?? 'Creator'} · ${item.caption ?? 'Reel'}` : item.profiles?.display_name ?? 'Creator'}</option>)}</select></div><label style={{ color: 'var(--text-muted)', fontSize: '12px' }}>Insert after item <input type="number" min="0" max="100" value={position} onChange={event => setPosition(Number(event.target.value))} style={{ width: '70px', marginLeft: '8px', padding: '7px', background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: '7px' }} /></label><button onClick={() => void create()} disabled={!name.trim() || !contentId} style={{ padding: '11px', border: 0, borderRadius: '9px', background: 'var(--teal)', color: '#fff' }}>Launch campaign</button></div><div style={{ display: 'grid', gap: '8px' }}>{data.campaigns.map((campaign: any) => <div key={campaign.id} style={{ padding: '13px', border: '1px solid var(--border)', borderRadius: '12px', background: 'var(--card)', color: 'var(--text)', display: 'flex', alignItems: 'center', gap: '12px' }}><div style={{ flex: 1 }}><strong>{campaign.name}</strong><span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '12px' }}>{campaign.content_type} · position {campaign.placement_position} · {campaign.impressions} impressions · {campaign.clicks} clicks · {campaign.impressions ? ((campaign.clicks / campaign.impressions) * 100).toFixed(1) : '0.0'}% CTR</span></div><span style={{ fontSize: '11px', color: campaign.status === 'active' ? '#22c55e' : '#f59e0b' }}>{campaign.status}</span><button onClick={() => void status(campaign.id, campaign.status === 'active' ? 'paused' : 'active')} style={{ border: '1px solid var(--border)', background: 'none', color: 'var(--text)', borderRadius: '7px', padding: '6px 10px' }}>{campaign.status === 'active' ? 'Pause' : 'Activate'}</button></div>)}</div></div>
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function AdminPage() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const [tab, setTab] = useState<Tab>('overview')
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!loading && (!user || user.id !== ADMIN_USER_ID)) {
      router.replace('/discover')
    }
  }, [user, loading, router])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2500)
  }, [])

  if (loading) return <AuthLoadingScreen />
  if (!user || user.id !== ADMIN_USER_ID) return null

  const tabs: { key: Tab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'finances', label: 'Finances' },
    { key: 'marketing', label: 'Marketing' },
    { key: 'users', label: 'Users' },
    { key: 'verifications', label: 'Verifications' },
    { key: 'support', label: 'Messages' },
  ]

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', paddingBottom: '80px' }}>
      {/* Sticky top bar */}
      <div style={{ position: 'sticky', top: 0, zIndex: 100, background: 'var(--card)', borderBottom: '1px solid var(--border)', height: '52px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px' }}>
        <img src="/fox-logo.png" width="28" height="28" style={{ objectFit: 'contain' }} alt="" />
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'var(--text)' }}>CollabX Admin</span>
        <button onClick={() => router.push('/profile')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Inter, sans-serif' }}>
          ← Exit
        </button>
      </div>

      {/* Sticky tab bar */}
      <div style={{ position: 'sticky', top: '52px', zIndex: 50, background: 'var(--card)', borderBottom: '1px solid var(--border)', display: 'flex', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{ padding: '14px 18px', background: 'none', border: 'none', borderBottom: `2px solid ${tab === t.key ? 'var(--teal)' : 'transparent'}`, cursor: 'pointer', fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, color: tab === t.key ? 'var(--teal)' : 'var(--text-muted)', transition: 'color 0.15s', whiteSpace: 'nowrap' }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ padding: '20px 16px' }}>
        {tab === 'overview'       && <OverviewTab showToast={showToast} />}
        {tab === 'finances'       && <FinancesTab showToast={showToast} />}
        {tab === 'marketing'      && <MarketingTab showToast={showToast} />}
        {tab === 'users'          && <UsersTab showToast={showToast} />}
        {tab === 'verifications'  && <VerificationsTab showToast={showToast} />}
        {tab === 'support'        && <SupportTab showToast={showToast} />}
      </div>

      {toast && (
        <div style={{ position: 'fixed', bottom: '80px', left: '50%', transform: 'translateX(-50%)', background: 'var(--teal)', color: '#fff', padding: '10px 20px', borderRadius: '24px', fontSize: '13px', fontFamily: 'Inter, sans-serif', zIndex: 500, pointerEvents: 'none', whiteSpace: 'nowrap', boxShadow: '0 4px 20px rgba(0,0,0,0.3)' }}>
          {toast}
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
