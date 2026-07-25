'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

const ADMIN_USER_ID = '88806565-01b8-49ea-b518-2afa3be4da04'

type Tab = 'overview' | 'finances' | 'users' | 'verifications'
type DateRange = '7d' | '30d' | '90d' | 'all'
type TxType = 'all' | 'token_purchase' | 'booking' | 'gift' | 'withdrawal'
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

async function fetchProfileMap(ids: string[]): Promise<Record<string, any>> {
  if (!ids.length) return {}
  const { data } = await supabase.from('profiles').select('id, display_name, avatar_url').in('id', ids)
  return Object.fromEntries((data ?? []).map(p => [p.id, p]))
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
    <span style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10px', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, background: `${c}22`, color: c, border: `1px solid ${c}44`, whiteSpace: 'nowrap' }}>
      {type.replace(/_/g, ' ')}
    </span>
  )
}

function PillBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ padding: '6px 14px', borderRadius: '20px', border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`, background: active ? 'rgba(155,92,246,0.12)' : 'transparent', color: active ? 'var(--teal)' : 'var(--text-muted)', fontSize: '12px', fontFamily: 'Nunito Sans, sans-serif', cursor: 'pointer', whiteSpace: 'nowrap' }}>
      {label}
    </button>
  )
}

function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
      style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Nunito Sans, sans-serif', outline: 'none', boxSizing: 'border-box' } as React.CSSProperties}
    />
  )
}

function Pagination({ page, hasMore, onPrev, onNext }: { page: number; hasMore: boolean; onPrev: () => void; onNext: () => void }) {
  const s = (disabled: boolean): React.CSSProperties => ({ padding: '8px 18px', borderRadius: '8px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.4 : 1, fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif' })
  return (
    <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', paddingTop: '8px' }}>
      <button onClick={onPrev} disabled={page === 0} style={s(page === 0)}>Previous</button>
      <span style={{ display: 'flex', alignItems: 'center', fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>Page {page + 1}</span>
      <button onClick={onNext} disabled={!hasMore} style={s(!hasMore)}>Next</button>
    </div>
  )
}

// ── Overview Tab ─────────────────────────────────────────────────────────────

function OverviewTab({ showToast: _showToast }: { showToast: (m: string) => void }) {
  const [stats, setStats] = useState({ creators: 0, bookings: 0, revenue: 0, pendingVerifications: 0 })
  const [recentTx, setRecentTx] = useState<any[]>([])
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    const run = async () => {
      const [creatorsRes, bookingsRes, revenueRes, verifyRes, txRes] = await Promise.allSettled([
        supabase.from('profiles').select('id', { count: 'exact', head: true }).in('user_type', ['creator', 'verified_creator']),
        supabase.from('bookings').select('id', { count: 'exact', head: true }),
        (supabase.from('purchases' as any).select('amount_cents').eq('type', 'token_purchase').eq('status', 'completed') as any),
        adminFetch('/api/admin/verifications?status=pending').then(r => r.json()).then((j: any) => ({ count: (j.data ?? []).length })),
        supabase.from('token_transactions').select('id, created_at, amount, type, from_user_id').order('created_at', { ascending: false }).limit(10),
      ])

      const creators = creatorsRes.status === 'fulfilled' ? (creatorsRes.value.count ?? 0) : 0
      const bookings = bookingsRes.status === 'fulfilled' ? (bookingsRes.value.count ?? 0) : 0
      const revRows: any[] = revenueRes.status === 'fulfilled' ? ((revenueRes.value as any).data ?? []) : []
      const revenue = revRows.reduce((s: number, r: any) => s + (r.amount_cents ?? 0), 0)
      const pending = verifyRes.status === 'fulfilled' ? ((verifyRes.value as any).count ?? 0) : 0
      const txRaw: any[] = txRes.status === 'fulfilled' ? ((txRes.value as any).data ?? []) : []

      const fromIds = [...new Set(txRaw.map((t: any) => t.from_user_id).filter(Boolean))] as string[]
      const profileMap = await fetchProfileMap(fromIds)
      const tx = txRaw.map((t: any) => ({ ...t, from_profile: profileMap[t.from_user_id] ?? null }))

      setStats({ creators: creators as number, bookings: bookings as number, revenue, pendingVerifications: pending as number })
      setRecentTx(tx)
      setBusy(false)
    }
    run()
  }, [])

  if (busy) return <Spinner />

  const cards = [
    { label: 'Total Creators', value: (stats.creators as number).toLocaleString() },
    { label: 'Total Bookings', value: (stats.bookings as number).toLocaleString() },
    { label: 'Revenue', value: `$${(stats.revenue / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
    { label: 'Pending Verifications', value: (stats.pendingVerifications as number).toLocaleString() },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
        {cards.map(c => (
          <div key={c.label} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px' }}>
            <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '28px', color: 'var(--teal)', marginBottom: '4px' }}>{c.value}</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>{c.label}</div>
          </div>
        ))}
      </div>

      <div>
        <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)', margin: '0 0 12px' }}>Recent Activity</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {recentTx.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: 0 }}>No transactions yet.</p>}
          {recentTx.map((tx: any) => (
            <div key={tx.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', padding: '10px 12px' }}>
              <Avatar url={tx.from_profile?.avatar_url} name={tx.from_profile?.display_name} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {tx.from_profile?.display_name ?? 'Unknown'}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>
                  {tx.type} · {tx.amount} tokens
                </div>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', whiteSpace: 'nowrap' }}>{timeAgo(tx.created_at)}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '16px' }}>
        <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, marginBottom: '6px' }}>Visit Analytics</div>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', marginBottom: '12px', lineHeight: 1.55 }}>
          Vercel Analytics visit data is not embeddable via API — view it in the Vercel dashboard.
        </div>
        <a href="https://vercel.com/analytics" target="_blank" rel="noreferrer"
          style={{ display: 'inline-block', padding: '8px 16px', borderRadius: '8px', background: 'var(--teal)', color: '#fff', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', textDecoration: 'none', fontWeight: 500 }}>
          Open Vercel Analytics →
        </a>
      </div>
    </div>
  )
}

// ── Finances Tab ─────────────────────────────────────────────────────────────

const PAGE_FIN = 25

function FinancesTab({ showToast: _showToast }: { showToast: (m: string) => void }) {
  const [dateRange, setDateRange] = useState<DateRange>('30d')
  const [txType, setTxType] = useState<TxType>('all')
  const [search, setSearch] = useState('')
  const [transactions, setTransactions] = useState<any[]>([])
  const [busy, setBusy] = useState(true)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [totalTokens, setTotalTokens] = useState(0)

  const loadTx = useCallback(async (p = 0) => {
    setBusy(true)
    let q: any = supabase.from('token_transactions').select('id, created_at, amount, type, from_user_id, to_user_id').order('created_at', { ascending: false })
    if (dateRange !== 'all') {
      const days = dateRange === '7d' ? 7 : dateRange === '30d' ? 30 : 90
      q = q.gte('created_at', new Date(Date.now() - days * 86400000).toISOString())
    }
    if (txType !== 'all') q = q.eq('type', txType)
    q = q.range(p * PAGE_FIN, p * PAGE_FIN + PAGE_FIN)
    const { data: txRaw } = await q
    let rows: any[] = txRaw ?? []

    const ids = [...new Set([...rows.map((r: any) => r.from_user_id), ...rows.map((r: any) => r.to_user_id)].filter(Boolean))] as string[]
    const profileMap = await fetchProfileMap(ids)
    rows = rows.map((r: any) => ({ ...r, from_profile: profileMap[r.from_user_id] ?? null, to_profile: profileMap[r.to_user_id] ?? null }))

    if (search) {
      const s = search.toLowerCase()
      rows = rows.filter((r: any) => r.from_profile?.display_name?.toLowerCase().includes(s) || r.to_profile?.display_name?.toLowerCase().includes(s))
    }

    setHasMore(rows.length > PAGE_FIN)
    setTransactions(rows.slice(0, PAGE_FIN))
    setTotalTokens(rows.reduce((acc: number, r: any) => acc + (r.amount ?? 0), 0))
    setPage(p)
    setBusy(false)
  }, [dateRange, txType, search])

  useEffect(() => { loadTx(0) }, [loadTx])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px' }}>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>Total Tokens (filtered)</div>
        <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '26px', color: 'var(--teal)', marginTop: '4px' }}>{totalTokens.toLocaleString()}</div>
      </div>

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {(['7d', '30d', '90d', 'all'] as DateRange[]).map(r => (
          <PillBtn key={r} label={r === '7d' ? 'Last 7 days' : r === '30d' ? 'Last 30 days' : r === '90d' ? 'Last 90 days' : 'All time'} active={dateRange === r} onClick={() => setDateRange(r)} />
        ))}
      </div>

      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {(['all', 'token_purchase', 'booking', 'gift', 'withdrawal'] as TxType[]).map(t => (
          <PillBtn key={t} label={t === 'all' ? 'All' : t === 'token_purchase' ? 'Token Purchase' : t.charAt(0).toUpperCase() + t.slice(1)} active={txType === t} onClick={() => setTxType(t)} />
        ))}
      </div>

      <SearchInput value={search} onChange={setSearch} placeholder="Search by name…" />

      {busy ? <Spinner /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {transactions.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: 0 }}>No transactions.</p>}
          {transactions.map((tx: any) => (
            <div key={tx.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '12px', padding: '10px 12px' }}>
              <Avatar url={tx.from_profile?.avatar_url} name={tx.from_profile?.display_name} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {tx.from_profile?.display_name ?? 'Unknown'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px', flexWrap: 'wrap' }}>
                  <TypeBadge type={tx.type} />
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>
                    {tx.amount} tokens{(tx.type === 'token_purchase' || tx.type === 'purchase') ? ` ≈ $${(tx.amount * 0.014).toFixed(2)}` : ''}
                  </span>
                </div>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', whiteSpace: 'nowrap', flexShrink: 0 }}>{fmtDate(tx.created_at)}</span>
            </div>
          ))}
        </div>
      )}

      <Pagination page={page} hasMore={hasMore} onPrev={() => loadTx(page - 1)} onNext={() => loadTx(page + 1)} />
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

  const loadUsers = useCallback(async (p = 0) => {
    setBusy(true)
    let q: any = supabase.from('profiles').select('id, display_name, avatar_url, user_type, created_at, token_balance, suspended').order('created_at', { ascending: false })
    if (typeFilter === 'creator') q = q.in('user_type', ['creator', 'verified_creator'])
    else if (typeFilter !== 'all') q = q.eq('user_type', typeFilter)
    if (statusFilter === 'suspended') q = q.eq('suspended', true)
    else if (statusFilter === 'active') q = q.or('suspended.is.null,suspended.eq.false')
    q = q.range(p * PAGE_USR, p * PAGE_USR + PAGE_USR)
    const { data } = await q
    let rows: any[] = data ?? []
    if (search) {
      const s = search.toLowerCase()
      rows = rows.filter((r: any) => r.display_name?.toLowerCase().includes(s))
    }
    setHasMore(rows.length > PAGE_USR)
    setUsers(rows.slice(0, PAGE_USR))
    setPage(p)
    setBusy(false)
  }, [typeFilter, statusFilter, search])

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
          {users.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: 0 }}>No users found.</p>}
          {users.map((u: any) => (
            <div key={u.id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Avatar url={u.avatar_url} name={u.display_name} size={40} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500 }}>{u.display_name ?? 'Unknown'}</span>
                    <span style={{ padding: '1px 7px', borderRadius: '20px', fontSize: '10px', fontFamily: 'Nunito Sans, sans-serif', background: u.user_type?.includes('verified') ? 'rgba(155,92,246,0.15)' : 'rgba(255,255,255,0.07)', color: u.user_type?.includes('verified') ? 'var(--teal)' : 'var(--text-muted)' }}>
                      {u.user_type ?? 'fan'}
                    </span>
                    {u.suspended && <span style={{ padding: '1px 7px', borderRadius: '20px', fontSize: '10px', fontFamily: 'Nunito Sans, sans-serif', background: 'rgba(239,68,68,0.15)', color: '#ef4444' }}>suspended</span>}
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>
                    Joined {fmtDate(u.created_at)} · {u.token_balance ?? 0} tokens
                  </span>
                </div>
                <button onClick={() => toggleSuspend(u.id, !!u.suspended)} style={{ padding: '6px 12px', borderRadius: '8px', border: `1px solid ${u.suspended ? 'var(--green)' : '#ef4444'}`, background: 'transparent', cursor: 'pointer', color: u.suspended ? 'var(--green)' : '#ef4444', fontSize: '11px', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, flexShrink: 0 }}>
                  {u.suspended ? 'Unsuspend' : 'Suspend'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} hasMore={hasMore} onPrev={() => loadUsers(page - 1)} onNext={() => loadUsers(page + 1)} />
    </div>
  )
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
    setProcessing(v.id)
    const res = await adminFetch('/api/admin/verifications', {
      method: 'POST',
      body: JSON.stringify({ action: 'reject', id: v.id, profile_id: v.profile_id }),
    })
    if (!res.ok) { showToast('Reject failed'); setProcessing(null); return }
    setItems(prev => prev.filter((x: any) => x.id !== v.id))
    showToast('Creator rejected')
    setProcessing(null)
  }

  const statusColor = (s: string) => s === 'pending' ? '#F59E0B' : s === 'approved' ? '#22c55e' : '#ef4444'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', gap: '3px', background: 'var(--card)', borderRadius: '10px', padding: '3px', alignSelf: 'flex-start', border: '1px solid var(--border)' }}>
        {(['pending', 'reviewed'] as const).map(t => (
          <button key={t} onClick={() => setSubTab(t)} style={{ padding: '6px 18px', borderRadius: '8px', border: 'none', cursor: 'pointer', background: subTab === t ? 'var(--bg)' : 'transparent', color: subTab === t ? 'var(--text)' : 'var(--text-muted)', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500 }}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {busy ? <Spinner /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {items.length === 0 && <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: 0 }}>No {subTab} verifications.</p>}
          {items.map((v: any) => {
            const p = v.profile
            const isProcessing = processing === v.id
            return (
              <div key={v.id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Avatar url={p?.avatar_url} name={p?.display_name} size={40} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500 }}>{p?.display_name ?? 'Unknown'}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>Submitted {fmtDate(v.submitted_at)}</div>
                  </div>
                  <span style={{ padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontFamily: 'Nunito Sans, sans-serif', background: `${statusColor(v.status)}22`, color: statusColor(v.status), border: `1px solid ${statusColor(v.status)}44`, fontWeight: 500, flexShrink: 0 }}>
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
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', marginBottom: '2px' }}>Platform handles</div>
                    <div style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      {v.x_handle && <span>X: {v.x_handle}</span>}
                      {v.onlyfans_handle && <span>OnlyFans: {v.onlyfans_handle}</span>}
                      {v.fansly_handle && <span>Fansly: {v.fansly_handle}</span>}
                      {v.chaturbate_handle && <span>Chaturbate: {v.chaturbate_handle}</span>}
                    </div>
                  </div>
                )}

                {subTab === 'pending' && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button onClick={() => approve(v)} disabled={isProcessing} style={{ flex: 1, padding: '10px', borderRadius: '10px', border: 'none', background: '#22c55e', color: '#fff', cursor: isProcessing ? 'not-allowed' : 'pointer', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, fontSize: '13px', opacity: isProcessing ? 0.5 : 1 }}>
                      {isProcessing ? '…' : 'Approve'}
                    </button>
                    <button onClick={() => reject(v)} disabled={isProcessing} style={{ flex: 1, padding: '10px', borderRadius: '10px', border: '1px solid #ef4444', background: 'transparent', color: '#ef4444', cursor: isProcessing ? 'not-allowed' : 'pointer', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, fontSize: '13px', opacity: isProcessing ? 0.5 : 1 }}>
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

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2500)
  }

  if (loading) return <AuthLoadingScreen />
  if (!user || user.id !== ADMIN_USER_ID) return null

  const tabs: { key: Tab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'finances', label: 'Finances' },
    { key: 'users', label: 'Users' },
    { key: 'verifications', label: 'Verifications' },
  ]

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', paddingBottom: '80px' }}>
      {/* Sticky top bar */}
      <div style={{ position: 'sticky', top: 0, zIndex: 100, background: 'var(--card)', borderBottom: '1px solid var(--border)', height: '52px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px' }}>
        <img src="/fox-logo.png" width="28" height="28" style={{ objectFit: 'contain' }} alt="" />
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'var(--text)' }}>CollabX Admin</span>
        <button onClick={() => router.push('/profile')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif' }}>
          ← Exit
        </button>
      </div>

      {/* Sticky tab bar */}
      <div style={{ position: 'sticky', top: '52px', zIndex: 50, background: 'var(--card)', borderBottom: '1px solid var(--border)', display: 'flex', overflowX: 'auto', scrollbarWidth: 'none' }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{ padding: '14px 18px', background: 'none', border: 'none', borderBottom: `2px solid ${tab === t.key ? 'var(--teal)' : 'transparent'}`, cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif', fontSize: '13px', fontWeight: 500, color: tab === t.key ? 'var(--teal)' : 'var(--text-muted)', transition: 'color 0.15s', whiteSpace: 'nowrap' }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ padding: '20px 16px' }}>
        {tab === 'overview'       && <OverviewTab showToast={showToast} />}
        {tab === 'finances'       && <FinancesTab showToast={showToast} />}
        {tab === 'users'          && <UsersTab showToast={showToast} />}
        {tab === 'verifications'  && <VerificationsTab showToast={showToast} />}
      </div>

      {toast && (
        <div style={{ position: 'fixed', bottom: '80px', left: '50%', transform: 'translateX(-50%)', background: 'var(--teal)', color: '#fff', padding: '10px 20px', borderRadius: '24px', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', zIndex: 500, pointerEvents: 'none', whiteSpace: 'nowrap', boxShadow: '0 4px 20px rgba(0,0,0,0.3)' }}>
          {toast}
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
