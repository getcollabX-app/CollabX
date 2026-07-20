'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { qt, getTimeoutCount } from '@/lib/queryWithTimeout'

type RateEntry = { duration: string; amount: string }

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} style={{ width: '42px', height: '24px', borderRadius: '12px', padding: 0, border: 'none', cursor: 'pointer', flexShrink: 0, background: on ? 'var(--teal)' : 'var(--border)', transition: 'background .2s', position: 'relative' }}>
      <div style={{ width: '18px', height: '18px', borderRadius: '50%', background: '#fff', position: 'absolute', top: '3px', transition: 'left .2s', left: on ? '21px' : '3px' }} />
    </button>
  )
}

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

export default function ManageBookingsPage() {
  const router = useRouter()
  const { user, profile, loading } = useAuth()

  // ── Hidden segments (Agencies + Fan Meetups) — loaded and preserved but not rendered ──
  // Hiding these is a UI scope change only; all columns and data remain intact.
  const [agencyEnabled, setAgencyEnabled] = useState(false)
  const [askForOffersAgency, setAskForOffersAgency] = useState(false)
  const [agencyRates, setAgencyRates] = useState<RateEntry[]>([])
  const [agencyMinRating, setAgencyMinRating] = useState<number | null>(null)
  const [fanEnabled, setFanEnabled] = useState(false)
  const [askForOffersFans, setAskForOffersFans] = useState(false)
  const [fanRates, setFanRates] = useState<RateEntry[]>([])
  const [fanMinRating, setFanMinRating] = useState<number | null>(null)

  // ── Creator-to-creator (the only rendered segment) ────────────────────────────
  const [creatorEnabled, setCreatorEnabled] = useState(false)
  const [creatorFee, setCreatorFee] = useState('')          // persisted / locked display value
  const [creatorFeeDraft, setCreatorFeeDraft] = useState('')  // working value while editing
  const [creatorFeeEditing, setCreatorFeeEditing] = useState(false)
  const [creatorMinRating, setCreatorMinRating] = useState<number | null>(null)
  const [acceptOffersCreator, setAcceptOffersCreator] = useState(false)
  const [bookerNote, setBookerNote] = useState('')
  const [bookerNoteDraft, setBookerNoteDraft] = useState('')
  const [bookerNoteEditing, setBookerNoteEditing] = useState(false)
  const [savingNote, setSavingNote] = useState(false)

  const [ratesRosterOnly, setRatesRosterOnly] = useState(false)
  const [fetching, setFetching] = useState(true)
  const [savingCreator, setSavingCreator] = useState(false)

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

  useEffect(() => {
    if (!user || !isCreator) return
    const onReturn = async () => { const t = getTimeoutCount(); await fetchData(true); if (getTimeoutCount() > t) window.location.reload() }
    window.addEventListener('cx-return', onReturn)
    return () => window.removeEventListener('cx-return', onReturn)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isCreator])

  const fetchData = async (silent = false) => {
    if (!silent) setFetching(true)
    try {
    const { data } = await qt(supabase
      .from('creator_listings')
      .select('agency_bookings_enabled, fan_meetup_bookings_enabled, creator_bookings_enabled, ask_for_offers_agency, ask_for_offers_fans, ask_for_offers_creators, agency_rates, fan_rates, creator_rates, agency_min_rating, fan_min_rating, creator_min_rating, rates_roster_only, booker_note')
      .eq('profile_id', user!.id)
      .maybeSingle(), 6000, 'mbookings.listing')

    if (data) {
      const d = data as any
      // Hidden segment state — loaded so data round-trips intact on any future save
      setAgencyEnabled(d.agency_bookings_enabled ?? false)
      setFanEnabled(d.fan_meetup_bookings_enabled ?? false)
      setAskForOffersAgency(d.ask_for_offers_agency ?? false)
      setAskForOffersFans(d.ask_for_offers_fans ?? false)
      setAgencyRates(Array.isArray(d.agency_rates) ? d.agency_rates : [])
      setFanRates(Array.isArray(d.fan_rates) ? d.fan_rates : [])
      setAgencyMinRating(d.agency_min_rating ?? null)
      setFanMinRating(d.fan_min_rating ?? null)
      // Creator section
      setCreatorEnabled(d.creator_bookings_enabled ?? false)
      setCreatorMinRating(d.creator_min_rating ?? null)
      setAcceptOffersCreator(d.ask_for_offers_creators ?? false)
      const fee = Array.isArray(d.creator_rates) && d.creator_rates[0]?.amount
        ? String(d.creator_rates[0].amount)
        : ''
      setCreatorFee(fee)
      setCreatorFeeDraft(fee)
      setCreatorFeeEditing(fee === '')  // open for entry if no rate saved yet
      const note = d.booker_note ?? ''
      setBookerNote(note)
      setBookerNoteDraft(note)
      setBookerNoteEditing(note === '')
      setRatesRosterOnly(d.rates_roster_only ?? false)
    }
    } catch {} finally { setFetching(false) }
  }

  const instantSave = (field: string, value: boolean) => {
    const p = supabase.from('creator_listings').update({ [field]: value } as any).eq('profile_id', user!.id)
    Promise.race([p, new Promise((_, r) => setTimeout(() => r('timeout'), 8000))]).catch(() => {})
  }

  const saveCreatorFee = async () => {
    if (!(parseInt(creatorFeeDraft, 10) > 0)) return
    setSavingCreator(true)
    const { error } = await supabase
      .from('creator_listings')
      .update({ creator_rates: [{ duration: 'collab', amount: creatorFeeDraft }] } as any)
      .eq('profile_id', user!.id)
    setSavingCreator(false)
    if (!error) {
      setCreatorFee(creatorFeeDraft)
      setCreatorFeeEditing(false)
    }
  }

  const saveBookerNote = async () => {
    if (!bookerNoteDraft.trim()) return
    setSavingNote(true)
    const { error } = await supabase
      .from('creator_listings')
      .update({ booker_note: bookerNoteDraft.trim() } as any)
      .eq('profile_id', user!.id)
    setSavingNote(false)
    if (!error) {
      setBookerNote(bookerNoteDraft.trim())
      setBookerNoteEditing(false)
    }
  }

  const saveMinRating = (val: number | null) => {
    setCreatorMinRating(val)
    supabase.from('creator_listings').update({ creator_min_rating: val } as any).eq('profile_id', user!.id).then(() => {})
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

        {/* ── Creator Collabs ──────────────────────────────────────────────────── */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px', padding: '20px', marginBottom: '12px' }}>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '16px', color: 'var(--text)' }}>Creator Collabs</span>
            <Toggle
              on={creatorEnabled}
              onToggle={() => { const n = !creatorEnabled; setCreatorEnabled(n); instantSave('creator_bookings_enabled', n) }}
            />
          </div>

          {!creatorEnabled ? (
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
              Not accepting creator bookings
            </p>
          ) : (
            <>
              {/* Collab fee — text input prefixed with "$"; locks to read-only after save */}
              <div style={{ marginBottom: '20px' }}>
                <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 10px' }}>
                  Collab fee
                </p>

                {creatorFeeEditing ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'var(--bg)', border: '1px solid var(--teal)', borderRadius: '10px', padding: '10px 14px' }}>
                    <span style={{ fontSize: '18px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0 }}>$</span>
                    <input
                      type="number"
                      min="1"
                      max="5000"
                      inputMode="numeric"
                      value={creatorFeeDraft}
                      onChange={e => {
                        const raw = e.target.value.replace(/[^0-9]/g, '')
                        setCreatorFeeDraft(raw ? String(Math.min(5000, parseInt(raw, 10))) : '')
                      }}
                      placeholder="0"
                      autoFocus
                      style={{ flex: 1, border: 'none', background: 'none', outline: 'none', fontSize: '18px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', minWidth: 0 }}
                    />
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 14px' }}>
                    <span style={{ fontSize: '18px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
                      ${creatorFee}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setCreatorFeeDraft(creatorFee); setCreatorFeeEditing(true) }}
                      style={{ background: 'none', border: 'none', color: 'var(--teal)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, flexShrink: 0 }}
                    >
                      Edit
                    </button>
                  </div>
                )}
              </div>

              {/* Save — immediately below fee input; locking IS the confirmation */}
              {creatorFeeEditing && (
                <button
                  type="button"
                  onClick={saveCreatorFee}
                  disabled={savingCreator || !(parseInt(creatorFeeDraft, 10) > 0)}
                  style={{
                    width: '100%', padding: '13px', borderRadius: '10px', border: 'none',
                    background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500,
                    cursor: (savingCreator || !(parseInt(creatorFeeDraft, 10) > 0)) ? 'not-allowed' : 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif',
                    marginTop: '10px',
                    opacity: (savingCreator || !(parseInt(creatorFeeDraft, 10) > 0)) ? 0.5 : 1,
                  }}
                >
                  {savingCreator ? 'Saving…' : 'Save'}
                </button>
              )}

              {/* Minimum rating — instant save on change */}
              <div style={{ marginTop: '20px' }}>
                <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 10px' }}>
                  Minimum rating required
                </p>
                <StarRating value={creatorMinRating} onChange={saveMinRating} />
              </div>

              {/* Accept offers toggle — independent of fixed rate */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 0', borderTop: '1px solid var(--border)', marginTop: '16px' }}>
                <div>
                  <p style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 2px' }}>Accept offers</p>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>Bookers can name their price</p>
                </div>
                <Toggle
                  on={acceptOffersCreator}
                  onToggle={() => { const n = !acceptOffersCreator; setAcceptOffersCreator(n); instantSave('ask_for_offers_creators', n) }}
                />
              </div>

              {/* Message for bookers — same lock/edit/save pattern as rate */}
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '16px' }}>
                <p style={{ fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 0 10px' }}>
                  Message for bookers
                </p>
                {bookerNoteEditing ? (
                  <>
                    <textarea
                      value={bookerNoteDraft}
                      onChange={e => setBookerNoteDraft(e.target.value.slice(0, 280))}
                      placeholder="e.g. Send your concept before booking so we can make sure it's a good fit."
                      rows={3}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--teal)', background: 'var(--bg)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif', resize: 'none', outline: 'none', boxSizing: 'border-box' }}
                    />
                    <button
                      type="button"
                      onClick={saveBookerNote}
                      disabled={savingNote || !bookerNoteDraft.trim()}
                      style={{ width: '100%', padding: '13px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: (savingNote || !bookerNoteDraft.trim()) ? 'not-allowed' : 'pointer', fontFamily: 'Space Grotesk, sans-serif', marginTop: '10px', opacity: (savingNote || !bookerNoteDraft.trim()) ? 0.5 : 1 }}
                    >
                      {savingNote ? 'Saving…' : 'Save'}
                    </button>
                  </>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 14px' }}>
                    <p style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', margin: 0, flex: 1, lineHeight: 1.5 }}>{bookerNote}</p>
                    <button
                      type="button"
                      onClick={() => { setBookerNoteDraft(bookerNote); setBookerNoteEditing(true) }}
                      style={{ background: 'none', border: 'none', color: 'var(--teal)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, flexShrink: 0 }}
                    >Edit</button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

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
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
