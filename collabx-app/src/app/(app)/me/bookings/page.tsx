'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

// ── Types ──────────────────────────────────────────────────────────────────────

type RateEntry = { duration: string; amount: string }

// ── Constants ──────────────────────────────────────────────────────────────────

const DURATIONS = ['½hr', 'hr', 'day', 'night']

const AMOUNT_ITEMS: string[] = []
const AMOUNT_LABELS: string[] = []
for (let v = 0; v <= 500; v += 25) { AMOUNT_ITEMS.push(String(v)); AMOUNT_LABELS.push(`$${v}`) }
for (let v = 550; v <= 2000; v += 50) { AMOUNT_ITEMS.push(String(v)); AMOUNT_LABELS.push(`$${v}`) }
for (let v = 2100; v <= 5000; v += 100) { AMOUNT_ITEMS.push(String(v)); AMOUNT_LABELS.push(`$${v}`) }

// ── Toggle ─────────────────────────────────────────────────────────────────────

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} style={{ width: '42px', height: '24px', borderRadius: '12px', padding: 0, border: 'none', cursor: 'pointer', flexShrink: 0, background: on ? 'var(--teal)' : 'var(--border)', transition: 'background .2s', position: 'relative' }}>
      <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', transition: 'left .2s', left: on ? '21px' : '3px' }} />
    </button>
  )
}

// ── DrumPicker (copied exactly from setup/page.tsx) ────────────────────────────

function DrumPicker({ items, labels, value, onChange }: {
  items: string[]
  labels?: string[]
  value: string
  onChange: (val: string) => void
}) {
  const ITEM_H = 36
  const selIdx = Math.max(0, items.indexOf(value))
  const [dragging, setDragging] = useState(false)
  const [rawOffset, setRawOffset] = useState(0)
  const startYRef = useRef(0)
  const startIdxRef = useRef(0)

  const clampIdx = (n: number) => Math.max(0, Math.min(items.length - 1, n))

  const onStart = (y: number) => {
    startYRef.current = y
    startIdxRef.current = selIdx
    setRawOffset(0)
    setDragging(true)
  }
  const onMove = (y: number) => {
    if (!dragging) return
    setRawOffset(y - startYRef.current)
  }
  const onEnd = (y: number) => {
    if (!dragging) return
    setDragging(false)
    const steps = -Math.round((y - startYRef.current) / ITEM_H)
    onChange(items[clampIdx(startIdxRef.current + steps)])
    setRawOffset(0)
  }

  const ty = (2 - selIdx) * ITEM_H + rawOffset
  const liveIdx = selIdx - rawOffset / ITEM_H

  return (
    <div
      style={{ height: `${ITEM_H * 5}px`, overflow: 'hidden', position: 'relative', userSelect: 'none', touchAction: 'none', cursor: 'grab' }}
      onTouchStart={e => onStart(e.touches[0].clientY)}
      onTouchMove={e => { e.preventDefault(); onMove(e.touches[0].clientY) }}
      onTouchEnd={e => onEnd(e.changedTouches[0].clientY)}
      onMouseDown={e => { e.preventDefault(); onStart(e.clientY) }}
      onMouseMove={e => { if (dragging) onMove(e.clientY) }}
      onMouseUp={e => onEnd(e.clientY)}
      onMouseLeave={e => { if (dragging) onEnd(e.clientY) }}
    >
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: `${ITEM_H * 2}px`, background: 'linear-gradient(to bottom, var(--bg), transparent)', zIndex: 2, pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${ITEM_H * 2}px`, background: 'linear-gradient(to top, var(--bg), transparent)', zIndex: 2, pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', top: `${ITEM_H * 2}px`, left: 0, right: 0, height: `${ITEM_H}px`, borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', zIndex: 1, pointerEvents: 'none' }} />
      <div style={{ transform: `translateY(${ty}px)`, transition: dragging ? 'none' : 'transform 0.2s ease' }}>
        {items.map((item, i) => {
          const dist = Math.abs(i - liveIdx)
          let fSize = 13, op = 0.3, col = 'var(--text-muted)'
          if (dist < 0.5) { fSize = 20; op = 1; col = 'var(--text)' }
          else if (dist < 1.5) { fSize = 16; op = 0.6 }
          return (
            <div key={item} style={{ height: `${ITEM_H}px`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: fSize, color: col, opacity: op, fontFamily: 'Space Grotesk, sans-serif', transition: dragging ? 'none' : 'font-size 0.15s, opacity 0.15s' }}>
              {labels ? labels[i] : item}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── StarRating ─────────────────────────────────────────────────────────────────

function StarRating({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div style={{ display: 'flex', gap: '6px' }}>
      {[1, 2, 3, 4, 5].map(star => (
        <button
          key={star}
          type="button"
          onClick={() => onChange(value === star ? null : star)}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', fontSize: '24px', color: value !== null && star <= value ? '#f59e0b' : 'var(--border)', lineHeight: 1 }}
        >★</button>
      ))}
    </div>
  )
}

// ── BookingSection ─────────────────────────────────────────────────────────────

interface SectionProps {
  title: string
  enabledNote: string
  enabled: boolean
  askForOffers: boolean
  rates: RateEntry[]
  minRating: number | null
  saving: boolean
  onToggleEnabled: () => void
  onToggleAskOffers: () => void
  onRatesChange: (r: RateEntry[]) => void
  onMinRatingChange: (v: number | null) => void
  onSave: () => void
}

function BookingSection({ title, enabledNote, enabled, askForOffers, rates, minRating, saving, onToggleEnabled, onToggleAskOffers, onRatesChange, onMinRatingChange, onSave }: SectionProps) {
  const usedDurations = rates.map(r => r.duration).filter(Boolean)
  const allUsed = DURATIONS.every(d => usedDurations.includes(d))
  const canAddRate = !allUsed && rates.length < 4

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '16px', color: 'var(--text)' }}>{title}</span>
        <Toggle on={enabled} onToggle={onToggleEnabled} />
      </div>

      {!enabled ? (
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
          Not accepting {enabledNote} bookings
        </p>
      ) : (
        <>
          {/* Ask for offers */}
          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', marginBottom: '16px' }}>
            <input
              type="checkbox"
              checked={askForOffers}
              onChange={() => onToggleAskOffers()}
              style={{ width: '16px', height: '16px', accentColor: 'var(--teal)', flexShrink: 0 }}
            />
            <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Ask for offers</span>
          </label>

          {askForOffers && (
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '-8px 0 16px 26px' }}>
              Bookers will submit their own offer
            </p>
          )}

          {/* Fee entries — dims when ask_for_offers is checked */}
          <div style={{ opacity: askForOffers ? 0.4 : 1, pointerEvents: askForOffers ? 'none' : 'auto', transition: 'opacity .2s', marginBottom: '16px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '10px' }}>
              {rates.map((entry, i) => {
                const otherUsed = rates.filter((_, j) => j !== i).map(r => r.duration).filter(Boolean)
                const availableDurations = DURATIONS.filter(d => !otherUsed.includes(d))
                return (
                  <div key={i} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', flex: 1 }}>
                        {availableDurations.map(d => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              const next = [...rates]
                              next[i] = { ...next[i], duration: d }
                              onRatesChange(next)
                            }}
                            style={{ padding: '5px 12px', borderRadius: '99px', fontSize: '12px', cursor: 'pointer', border: `1px solid ${entry.duration === d ? 'var(--teal)' : 'var(--border)'}`, background: entry.duration === d ? 'rgba(192,132,252,0.12)' : 'transparent', color: entry.duration === d ? 'var(--teal)' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}
                          >{d}</button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRatesChange(rates.filter((_, j) => j !== i))}
                        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '0 2px', lineHeight: 1, marginLeft: '8px', flexShrink: 0 }}
                      >×</button>
                    </div>
                    <DrumPicker
                      items={AMOUNT_ITEMS}
                      labels={AMOUNT_LABELS}
                      value={entry.amount || '0'}
                      onChange={v => {
                        const next = [...rates]
                        next[i] = { ...next[i], amount: v }
                        onRatesChange(next)
                      }}
                    />
                  </div>
                )
              })}
            </div>
            {canAddRate && (
              <button
                type="button"
                onClick={() => onRatesChange([...rates, { duration: '', amount: '0' }])}
                style={{ padding: '8px 16px', borderRadius: '99px', fontSize: '12px', cursor: 'pointer', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}
              >+ Add rate</button>
            )}
          </div>

          {/* Minimum rating */}
          <div style={{ marginBottom: '20px' }}>
            <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 10px' }}>Minimum rating required</p>
            <StarRating value={minRating} onChange={onMinRatingChange} />
          </div>

          {/* Save */}
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            style={{ width: '100%', padding: '13px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: saving ? 'not-allowed' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', opacity: saving ? 0.6 : 1 }}
          >{saving ? 'Saving…' : 'Save'}</button>
        </>
      )}
    </div>
  )
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function ManageBookingsPage() {
  const router = useRouter()
  const { user, profile, loading } = useAuth()

  const [agencyEnabled, setAgencyEnabled] = useState(false)
  const [askForOffersAgency, setAskForOffersAgency] = useState(false)
  const [agencyRates, setAgencyRates] = useState<RateEntry[]>([])
  const [agencyMinRating, setAgencyMinRating] = useState<number | null>(null)

  const [fanEnabled, setFanEnabled] = useState(false)
  const [askForOffersFans, setAskForOffersFans] = useState(false)
  const [fanRates, setFanRates] = useState<RateEntry[]>([])
  const [fanMinRating, setFanMinRating] = useState<number | null>(null)

  const [creatorEnabled, setCreatorEnabled] = useState(false)
  const [askForOffersCreators, setAskForOffersCreators] = useState(false)
  const [creatorRates, setCreatorRates] = useState<RateEntry[]>([])
  const [creatorMinRating, setCreatorMinRating] = useState<number | null>(null)

  const [ratesRosterOnly, setRatesRosterOnly] = useState(false)

  const [fetching, setFetching] = useState(true)
  const [savingAgency, setSavingAgency] = useState(false)
  const [savingFan, setSavingFan] = useState(false)
  const [savingCreator, setSavingCreator] = useState(false)
  const [toast, setToast] = useState('')

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (loading) return
    if (!user || !isCreator) router.push('/discover')
  }, [user, loading, isCreator, router])

  useEffect(() => {
    if (!user || !isCreator) return
    fetchData()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isCreator])

  const fetchData = async () => {
    setFetching(true)
    const { data } = await supabase
      .from('creator_listings')
      .select('agency_bookings_enabled, fan_meetup_bookings_enabled, creator_bookings_enabled, ask_for_offers_agency, ask_for_offers_fans, ask_for_offers_creators, agency_rates, fan_rates, creator_rates, agency_min_rating, fan_min_rating, creator_min_rating, rates_roster_only')
      .eq('profile_id', user!.id)
      .maybeSingle()

    if (data) {
      const d = data as any
      setAgencyEnabled(d.agency_bookings_enabled ?? false)
      setFanEnabled(d.fan_meetup_bookings_enabled ?? false)
      setCreatorEnabled(d.creator_bookings_enabled ?? false)
      setAskForOffersAgency(d.ask_for_offers_agency ?? false)
      setAskForOffersFans(d.ask_for_offers_fans ?? false)
      setAskForOffersCreators(d.ask_for_offers_creators ?? false)
      setAgencyRates(Array.isArray(d.agency_rates) ? d.agency_rates : [])
      setFanRates(Array.isArray(d.fan_rates) ? d.fan_rates : [])
      setCreatorRates(Array.isArray(d.creator_rates) ? d.creator_rates : [])
      setAgencyMinRating(d.agency_min_rating ?? null)
      setFanMinRating(d.fan_min_rating ?? null)
      setCreatorMinRating(d.creator_min_rating ?? null)
      setRatesRosterOnly(d.rates_roster_only ?? false)
    }
    setFetching(false)
  }

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2200)
  }

  const instantSave = (field: string, value: boolean) => {
    const p = supabase.from('creator_listings').update({ [field]: value } as any).eq('profile_id', user!.id)
    Promise.race([p, new Promise((_, r) => setTimeout(() => r('timeout'), 8000))]).catch(() => {})
  }

  const saveSection = async (
    ratesField: string,
    minRatingField: string,
    rates: RateEntry[],
    minRating: number | null,
    setSaving: (v: boolean) => void
  ) => {
    setSaving(true)
    const { error } = await supabase
      .from('creator_listings')
      .update({ [ratesField]: rates.filter(r => r.duration), [minRatingField]: minRating } as any)
      .eq('profile_id', user!.id)
    setSaving(false)
    showToast(error ? 'Something went wrong' : 'Saved')
  }

  if (loading || fetching) return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.8s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)' }}>
      {/* Fixed top bar */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
        <button onClick={() => router.back()} style={{ position: 'absolute', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>Manage Bookings</span>
      </div>

      <div style={{ maxWidth: '480px', margin: '0 auto', padding: 'calc(80px) 16px calc(var(--bottom-nav-h) + 20px)' }}>

        <BookingSection
          title="Agencies"
          enabledNote="agency"
          enabled={agencyEnabled}
          askForOffers={askForOffersAgency}
          rates={agencyRates}
          minRating={agencyMinRating}
          saving={savingAgency}
          onToggleEnabled={() => { const n = !agencyEnabled; setAgencyEnabled(n); instantSave('agency_bookings_enabled', n) }}
          onToggleAskOffers={() => { const n = !askForOffersAgency; setAskForOffersAgency(n); instantSave('ask_for_offers_agency', n) }}
          onRatesChange={setAgencyRates}
          onMinRatingChange={setAgencyMinRating}
          onSave={() => saveSection('agency_rates', 'agency_min_rating', agencyRates, agencyMinRating, setSavingAgency)}
        />

        <BookingSection
          title="Fan Meetups"
          enabledNote="fan meetup"
          enabled={fanEnabled}
          askForOffers={askForOffersFans}
          rates={fanRates}
          minRating={fanMinRating}
          saving={savingFan}
          onToggleEnabled={() => { const n = !fanEnabled; setFanEnabled(n); instantSave('fan_meetup_bookings_enabled', n) }}
          onToggleAskOffers={() => { const n = !askForOffersFans; setAskForOffersFans(n); instantSave('ask_for_offers_fans', n) }}
          onRatesChange={setFanRates}
          onMinRatingChange={setFanMinRating}
          onSave={() => saveSection('fan_rates', 'fan_min_rating', fanRates, fanMinRating, setSavingFan)}
        />

        <BookingSection
          title="Other Creators"
          enabledNote="creator"
          enabled={creatorEnabled}
          askForOffers={askForOffersCreators}
          rates={creatorRates}
          minRating={creatorMinRating}
          saving={savingCreator}
          onToggleEnabled={() => { const n = !creatorEnabled; setCreatorEnabled(n); instantSave('creator_bookings_enabled', n) }}
          onToggleAskOffers={() => { const n = !askForOffersCreators; setAskForOffersCreators(n); instantSave('ask_for_offers_creators', n) }}
          onRatesChange={setCreatorRates}
          onMinRatingChange={setCreatorMinRating}
          onSave={() => saveSection('creator_rates', 'creator_min_rating', creatorRates, creatorMinRating, setSavingCreator)}
        />

        {/* Global roster-only toggle */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Only show rates to my Roster</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '3px' }}>Rates are hidden from everyone else</div>
            </div>
            <Toggle
              on={ratesRosterOnly}
              onToggle={() => { const n = !ratesRosterOnly; setRatesRosterOnly(n); instantSave('rates_roster_only', n) }}
            />
          </div>
        </div>
      </div>

      {toast && (
        <div style={{ position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 20px)', left: '50%', transform: 'translateX(-50%)', background: 'rgba(34,197,94,0.9)', color: '#fff', padding: '10px 20px', borderRadius: '99px', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', zIndex: 999, whiteSpace: 'nowrap' }}>{toast}</div>
      )}
    </div>
  )
}
