'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

type BookingAudience = 'all' | 'studios' | 'fans' | 'creators' | 'none' | ''

const BOOKING_OPTIONS: { value: BookingAudience; label: string; sub: string }[] = [
  { value: 'all',      label: 'Everyone',            sub: 'Fans, creators and studios' },
  { value: 'studios',  label: 'Professional Studios', sub: 'Studio accounts only' },
  { value: 'fans',     label: 'Fans',                 sub: 'Individual fans only' },
  { value: 'creators', label: 'Other Creators',       sub: 'Creator-to-creator only' },
  { value: 'none',     label: 'No Bookings',          sub: 'Not accepting bookings right now' },
]

const RATE_TYPES = ['/hour', '/day', '/session']

type RateEntry = { type: string; amount: string }

function RateEntryRow({ entry, usedTypes, onChange, onRemove }: { entry: RateEntry; usedTypes: string[]; onChange: (e: RateEntry) => void; onRemove: () => void }) {
  const available = RATE_TYPES.filter(t => t === entry.type || !usedTypes.includes(t))
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '10px' }}>
      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', flex: 1 }}>
        {available.map(rt => (
          <button key={rt} type="button" onClick={() => onChange({ ...entry, type: rt })} style={{ padding: '5px 12px', borderRadius: '99px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${entry.type === rt ? 'var(--teal)' : 'var(--border)'}`, background: entry.type === rt ? 'rgba(192,132,252,0.12)' : 'transparent', color: entry.type === rt ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{rt}</button>
        ))}
      </div>
      <div style={{ position: 'relative', width: '88px', flexShrink: 0 }}>
        <span style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontSize: '14px', pointerEvents: 'none' }}>$</span>
        <input type="number" inputMode="decimal" value={entry.amount} onChange={e => onChange({ ...entry, amount: e.target.value })} placeholder="350" min="0" style={{ width: '100%', padding: '8px 8px 8px 22px', borderRadius: '8px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '13px', outline: 'none', fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box' }} />
      </div>
      <button type="button" onClick={onRemove} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '18px', cursor: 'pointer', padding: '0 2px', lineHeight: 1, flexShrink: 0 }}>×</button>
    </div>
  )
}

function RateEntriesList({ rates, onChange, label }: { rates: RateEntry[]; onChange: (r: RateEntry[]) => void; label: string }) {
  const usedTypes = rates.map(r => r.type).filter(Boolean)
  return (
    <div>
      <label style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>{label}</label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
        {rates.map((entry, i) => (
          <RateEntryRow key={i} entry={entry} usedTypes={usedTypes.filter((_, j) => j !== i)} onChange={updated => onChange(rates.map((r, j) => j === i ? updated : r))} onRemove={() => onChange(rates.filter((_, j) => j !== i))} />
        ))}
      </div>
      {rates.length < 3 && (
        <button type="button" onClick={() => onChange([...rates, { type: '', amount: '' }])} style={{ padding: '7px 16px', borderRadius: '99px', fontSize: '12px', cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>+ Add rate</button>
      )}
    </div>
  )
}

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} style={{ width: '42px', height: '24px', borderRadius: '12px', padding: 0, border: 'none', cursor: 'pointer', flexShrink: 0, background: on ? 'var(--teal)' : 'var(--border)', transition: 'background .2s', position: 'relative' }}>
      <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', transition: 'left .2s', left: on ? '21px' : '3px' }} />
    </button>
  )
}

const sectionHead: React.CSSProperties = {
  fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)',
  fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase',
  letterSpacing: '0.8px', margin: '0 0 14px',
}

export default function PreferencesPage() {
  const router = useRouter()
  const { user, loading } = useAuth()

  const [acceptBookings, setAcceptBookings] = useState(false)
  const [availableNow, setAvailableNow] = useState(false)
  const [bookingAudience, setBookingAudience] = useState<BookingAudience>('')
  const [studioRateType, setStudioRateType] = useState<'discuss' | 'fixed'>('discuss')
  const [studioRate, setStudioRate] = useState('')
  const [fanRates, setFanRates] = useState<RateEntry[]>([])
  const [creatorRates, setCreatorRates] = useState<RateEntry[]>([])
  const [applyRateToAll, setApplyRateToAll] = useState(false)
  const [unifiedRates, setUnifiedRates] = useState<RateEntry[]>([])
  const [ratesRosterOnly, setRatesRosterOnly] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const [fetching, setFetching] = useState(true)

  useEffect(() => {
    if (!loading && !user) router.push('/discover')
  }, [user, loading, router])

  useEffect(() => {
    if (!user) return
    fetchData()
  }, [user])

  const fetchData = async () => {
    if (!user) return
    setFetching(true)
    const [{ data: pd }, { data: ld }] = await Promise.all([
      supabase.from('profiles').select('available_now').eq('id', user.id).single(),
      supabase.from('creator_listings').select('accept_bookings, booking_audience, fan_rates, creator_rates, studio_rate_type, studio_rate, apply_rate_to_all, rates_roster_only').eq('profile_id', user.id).maybeSingle(),
    ])
    if (pd) setAvailableNow((pd as any).available_now ?? false)
    if (ld) {
      setAcceptBookings((ld as any).accept_bookings ?? false)
      if (ld.booking_audience) setBookingAudience(ld.booking_audience as BookingAudience)
      if (ld.studio_rate_type) setStudioRateType(ld.studio_rate_type as 'discuss' | 'fixed')
      if ((ld as any).studio_rate) setStudioRate(String((ld as any).studio_rate))
      if ((ld as any).apply_rate_to_all != null) setApplyRateToAll((ld as any).apply_rate_to_all)
      if ((ld as any).rates_roster_only != null) setRatesRosterOnly((ld as any).rates_roster_only)
      if ((ld as any).apply_rate_to_all) {
        if (Array.isArray((ld as any).fan_rates)) setUnifiedRates((ld as any).fan_rates)
      } else {
        if (Array.isArray((ld as any).fan_rates)) setFanRates((ld as any).fan_rates)
        if (Array.isArray((ld as any).creator_rates)) setCreatorRates((ld as any).creator_rates)
      }
    }
    setFetching(false)
  }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2000)
  }

  const toggleAcceptBookings = async () => {
    if (!user) return
    const next = !acceptBookings
    setAcceptBookings(next)
    await supabase.from('creator_listings').update({ accept_bookings: next } as any).eq('profile_id', user.id)
  }

  const toggleAvailableNow = async () => {
    if (!user) return
    const next = !availableNow
    setAvailableNow(next)
    await supabase.from('profiles').update({ available_now: next } as any).eq('id', user.id)
  }

  const handleSave = async () => {
    if (!user) return
    setSaving(true)
    const payload: Record<string, unknown> = {
      profile_id: user.id,
      booking_audience: bookingAudience,
      accept_bookings: bookingAudience !== 'none',
      studio_rate_type: studioRateType,
      apply_rate_to_all: applyRateToAll,
      rates_roster_only: ratesRosterOnly,
    }
    if (applyRateToAll) {
      const valid = unifiedRates.filter(r => r.type && r.amount)
      payload.fan_rates = valid
      payload.creator_rates = valid
    } else {
      if (bookingAudience === 'all' || bookingAudience === 'fans') payload.fan_rates = fanRates.filter(r => r.type && r.amount)
      if (bookingAudience === 'all' || bookingAudience === 'creators') payload.creator_rates = creatorRates.filter(r => r.type && r.amount)
      if (bookingAudience === 'all' || bookingAudience === 'studios') {
        payload.studio_rate_type = studioRateType
        if (studioRateType === 'fixed') payload.studio_rate = parseFloat(studioRate) || null
      }
    }
    const { error } = await supabase.from('creator_listings').upsert(payload, { onConflict: 'profile_id' })
    setSaving(false)
    if (error) showToast('Something went wrong')
    else showToast('Preferences saved')
  }

  if (loading || fetching) return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.8s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)' }}>
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
        <button onClick={() => router.back()} style={{ position: 'absolute', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>Change Preferences</span>
      </div>

      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '80px 16px 100px' }}>

        {/* Section 1: Availability */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>
          <p style={sectionHead}>Availability</p>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
            <div>
              <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Accept bookings</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Allow others to send booking requests</div>
            </div>
            <Toggle on={acceptBookings} onToggle={toggleAcceptBookings} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0' }}>
            <div>
              <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Available now</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>Show a green dot on your profile</div>
            </div>
            <Toggle on={availableNow} onToggle={toggleAvailableNow} />
          </div>
        </div>

        {/* Section 2: Booking audience */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>
          <p style={sectionHead}>Who Can Book You</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {BOOKING_OPTIONS.map(opt => {
              const active = bookingAudience === opt.value
              return (
                <button key={opt.value} type="button" onClick={() => setBookingAudience(opt.value)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderRadius: '10px', border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`, background: active ? 'rgba(192,132,252,0.08)' : 'transparent', cursor: 'pointer', textAlign: 'left', transition: 'all .15s' }}>
                  <div>
                    <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{opt.label}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>{opt.sub}</div>
                  </div>
                  <div style={{ width: '18px', height: '18px', borderRadius: '50%', border: `2px solid ${active ? 'var(--teal)' : 'var(--border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: '12px' }}>
                    {active && <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--teal)' }} />}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Section 3: Rates */}
        {bookingAudience && bookingAudience !== 'none' && (
          <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '20px' }}>
            <p style={sectionHead}>Your Rates</p>

            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px', cursor: 'pointer' }}>
              <input type="checkbox" checked={applyRateToAll} onChange={e => setApplyRateToAll(e.target.checked)} style={{ width: '16px', height: '16px', accentColor: 'var(--teal)' }} />
              <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Apply same rate to all</span>
            </label>

            {applyRateToAll ? (
              <div style={{ marginBottom: '16px' }}>
                <RateEntriesList rates={unifiedRates} onChange={setUnifiedRates} label="All audiences" />
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '16px' }}>
                {(bookingAudience === 'all' || bookingAudience === 'fans') && (
                  <RateEntriesList rates={fanRates} onChange={setFanRates} label="Fan rates" />
                )}
                {(bookingAudience === 'all' || bookingAudience === 'creators') && (
                  <RateEntriesList rates={creatorRates} onChange={setCreatorRates} label="Creator rates" />
                )}
                {(bookingAudience === 'all' || bookingAudience === 'studios') && (
                  <div>
                    <label style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Space Grotesk, sans-serif' }}>Studio rate</label>
                    <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                      {(['discuss', 'fixed'] as const).map(v => (
                        <button key={v} type="button" onClick={() => setStudioRateType(v)} style={{ padding: '8px 16px', borderRadius: '99px', fontSize: '13px', cursor: 'pointer', border: `1px solid ${studioRateType === v ? 'var(--teal)' : 'var(--border)'}`, background: studioRateType === v ? 'rgba(192,132,252,0.12)' : 'transparent', color: studioRateType === v ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                          {v === 'discuss' ? 'Discuss rate' : 'Fixed rate'}
                        </button>
                      ))}
                    </div>
                    {studioRateType === 'fixed' && (
                      <div style={{ position: 'relative' }}>
                        <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif', pointerEvents: 'none' }}>$</span>
                        <input type="number" inputMode="decimal" value={studioRate} onChange={e => setStudioRate(e.target.value)} placeholder="500" min="0" style={{ width: '100%', padding: '12px 12px 12px 26px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '15px', outline: 'none', fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box' }} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
              <input type="checkbox" checked={ratesRosterOnly} onChange={e => setRatesRosterOnly(e.target.checked)} style={{ width: '16px', height: '16px', accentColor: 'var(--teal)' }} />
              <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Show rates to roster members only</span>
            </label>
          </div>
        )}

        <button onClick={handleSave} disabled={saving} style={{ width: '100%', padding: '15px', borderRadius: '12px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '15px', fontWeight: 500, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', opacity: saving ? 0.6 : 1 }}>
          {saving ? 'Saving…' : 'Save Preferences'}
        </button>
      </div>

      {toast && (
        <div style={{ position: 'fixed', bottom: '90px', left: '50%', transform: 'translateX(-50%)', background: 'rgba(34,197,94,0.9)', color: '#fff', padding: '10px 20px', borderRadius: '99px', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', zIndex: 999, whiteSpace: 'nowrap' }}>{toast}</div>
      )}
    </div>
  )
}
