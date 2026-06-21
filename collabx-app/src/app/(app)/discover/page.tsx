'use client'

/*
 * ROSTER SQL — run in Supabase Dashboard → SQL Editor
 *
 * CREATE TABLE IF NOT EXISTS roster (
 *   id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 *   fan_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 *   creator_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 *   status text NOT NULL DEFAULT 'trial'
 *     CHECK (status IN ('trial','subscribed','expired')),
 *   trial_started_at timestamptz DEFAULT now(),
 *   subscribed_at timestamptz,
 *   expires_at timestamptz DEFAULT now() + interval '3 days',
 *   created_at timestamptz DEFAULT now(),
 *   UNIQUE (fan_id, creator_id)
 * );
 * ALTER TABLE roster ENABLE ROW LEVEL SECURITY;
 * CREATE POLICY "Users manage own roster" ON roster
 *   FOR ALL USING (auth.uid() = fan_id);
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { startCheckout } from '@/lib/checkout'
import { getTier } from '@/lib/tiers'

type CreatorProfile = {
  id: string
  display_name: string | null
  city: string | null
  bio: string | null
  avatar_url: string | null
  base_rate: number | null
  rates: Array<{ amount: number; unit: string; label: string }> | null
  subscription_price: number | null
  available_now: boolean | null
  cx_verified: boolean | null
  discovery_card_urls: string[] | null
}

type Creator = {
  id: string
  profile_id: string
  content_type: string | null
  categories: string[] | null
  rating: number | null
  roster_price: number | null
  roster_perks: string | null
  profiles: CreatorProfile
}

// ─── Toast ────────────────────────────────────────────────────────────────────
function Toast({ message }: { message: string }) {
  return (
    <div style={{
      position: 'fixed', bottom: '80px', left: '50%', transform: 'translateX(-50%)',
      background: 'var(--teal)', color: '#fff',
      padding: '10px 20px', borderRadius: '24px',
      fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', fontWeight: 500,
      zIndex: 300, animation: 'fadeUp 0.3s ease',
      pointerEvents: 'none', whiteSpace: 'nowrap',
    }}>
      {message}
    </div>
  )
}

// ─── Photo layer (card background) ───────────────────────────────────────────
function PhotoLayer({ creator, photoUrl }: { creator: Creator; photoUrl?: string | null }) {
  const p = creator.profiles
  // photoUrl is passed for carousel; undefined falls back to avatar_url
  const url = photoUrl !== undefined ? photoUrl : p.avatar_url
  if (url) {
    return (
      <img
        src={url}
        alt=""
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        draggable={false}
      />
    )
  }
  return (
    <div style={{
      position: 'absolute', inset: 0,
      background: 'linear-gradient(160deg, color-mix(in srgb, var(--card) 100%, black 0%), color-mix(in srgb, var(--card) 80%, black 20%))',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <span style={{
        fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '80px', fontWeight: 400,
        color: 'rgba(0,0,0,0.08)', userSelect: 'none',
      }}>
        {p.display_name?.[0]?.toUpperCase() ?? '?'}
      </span>
    </div>
  )
}

// ─── Expand View (booking flow) ───────────────────────────────────────────────
function ExpandView({
  creator,
  user,
  isOnRoster,
  onClose,
  onAddToRoster,
  onSignupRequired,
}: {
  creator: Creator
  user: any
  isOnRoster: boolean
  onClose: () => void
  onAddToRoster: () => void
  onSignupRequired: (title: string) => void
}) {
  const router = useRouter()
  const p = creator.profiles

  const [showBooking, setShowBooking] = useState(false)
  const [bookDate, setBookDate] = useState('')
  const [bookTime, setBookTime] = useState('')
  const [bookCity, setBookCity] = useState('')
  const [bookPhone, setBookPhone] = useState('')
  const [bookRateId, setBookRateId] = useState('')
  const [bookNotes, setBookNotes] = useState('')
  const [bookLoading, setBookLoading] = useState(false)
  const [bookSuccess, setBookSuccess] = useState(false)
  const [msgTooltip, setMsgTooltip] = useState(false)

  const perks = creator.roster_perks
    ? creator.roster_perks.split('\n').filter(Boolean)
    : ['Exclusive content', 'Priority messaging', '3-day free trial']

  const handleMessage = () => {
    if (!user) { onSignupRequired(`Sign up to message ${p.display_name ?? 'this creator'}`); return }
    if (isOnRoster) {
      router.push(`/chat?creator=${p.id}`)
    } else {
      setMsgTooltip(true)
      setTimeout(() => setMsgTooltip(false), 2500)
    }
  }

  const handleUnlock = async () => {
    if (!user) { onSignupRequired(`Sign up to unlock ${p.display_name ?? 'this creator'}'s exclusive content`); return }
    try {
      await startCheckout({
        type: 'content_access',
        referenceId: p.id,
        amountCents: Math.round((p.subscription_price ?? 9.99) * 100),
        description: `Vault — ${p.display_name ?? 'Creator'}`,
        returnPath: '/discover',
        userId: user.id,
      })
    } catch (e: any) {
      alert(e.message ?? 'Failed to start checkout')
    }
  }

  const handleBook = async () => {
    if (!user) { onSignupRequired(`Sign up to book a session with ${p.display_name ?? 'this creator'}`); return }
    if (!bookDate) return
    setBookLoading(true)
    try {
      const selectedRate = bookRateId && p.rates
        ? p.rates.find(r => r.label === bookRateId) ?? null
        : null
      const rate = selectedRate?.amount ?? p.base_rate ?? 350
      const { data: booking, error } = await supabase.from('bookings').insert({
        creator_id: p.id,
        booker_id: user.id,
        shoot_date: bookDate,
        time_of_day: bookTime || null,
        content_type: creator.content_type ?? 'session',
        notes: bookNotes || null,
        total_amount: rate,
        bid_amount: rate,
        escrow_held: Math.round(rate * 0.8),
        released_amount: 0,
        status: 'pending',
        booker_phone: bookPhone || null,
        booker_city: bookCity || null,
        selected_rate_id: bookRateId || null,
      }).select().single()
      if (error || !booking) throw new Error(error?.message ?? 'Could not create booking')
      fetch('/api/notify/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'created', creatorId: p.id }),
      }).catch(() => {})
      setBookSuccess(true)
    } catch (e: any) {
      alert(e.message ?? 'Booking failed')
    } finally {
      setBookLoading(false)
    }
  }

  const todayStr = new Date().toISOString().split('T')[0]

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 200,
      background: 'var(--bg)',
      display: 'flex', flexDirection: 'column',
      animation: 'slideUpFull 0.3s cubic-bezier(0.34,1.56,0.64,1)',
    }}>
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '16px 16px 0' }}>
          <button onClick={onClose} style={{
            background: 'var(--card)', border: '1px solid var(--border)',
            borderRadius: '50%', width: '36px', height: '36px',
            cursor: 'pointer', color: 'var(--text)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '20px', fontWeight: 300, lineHeight: 1,
          }}>×</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '16px 16px 24px' }}>
          <div style={{
            width: '72px', height: '72px', borderRadius: '50%',
            background: 'var(--card)', border: '2px solid var(--border)',
            overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: '12px', flexShrink: 0,
          }}>
            {p.avatar_url ? (
              <img src={p.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '26px', fontWeight: 300, color: 'var(--text-muted)' }}>
                {p.display_name?.[0]?.toUpperCase() ?? '?'}
              </span>
            )}
          </div>
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', margin: '0 0 6px', textAlign: 'center' }}>
            {p.display_name ?? 'Creator'}
          </h2>
          {p.city && (
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>
              {p.city}
            </span>
          )}
        </div>

        <div style={{ margin: '0 16px 20px', padding: '16px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: perks.length ? '10px' : '14px' }}>
            <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', color: 'var(--text)' }}>Roster</span>
            <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', color: 'var(--teal)', fontWeight: 500 }}>
              {creator.roster_price != null ? `$${creator.roster_price}/mo` : 'Free'}
            </span>
          </div>
          {perks.length > 0 && (
            <ul style={{ margin: '0 0 14px', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {perks.map((perk, i) => (
                <li key={i} style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ color: 'var(--green)', fontSize: '11px' }}>✓</span>
                  {perk}
                </li>
              ))}
            </ul>
          )}
          {isOnRoster ? (
            <div style={{ padding: '10px', borderRadius: '10px', background: 'rgba(13,148,136,0.08)', border: '1px solid rgba(13,148,136,0.2)', textAlign: 'center', fontSize: '13px', color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
              ✓ On your roster
            </div>
          ) : (
            <>
              <button onClick={onAddToRoster} style={{
                width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
                background: 'var(--teal)', color: '#fff',
                fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
              }}>
                Add to Roster
              </button>
              <p style={{ textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '8px 0 0' }}>
                3-day free trial · cancel anytime
              </p>
            </>
          )}
        </div>

        {(p.base_rate || (p.rates && p.rates.length > 0)) && (
          <div style={{ margin: '0 16px 20px' }}>
            <div style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '10px' }}>
              Rates
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {p.base_rate && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--card)', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{creator.content_type ?? 'Session'}</span>
                  <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${p.base_rate.toLocaleString()}</span>
                </div>
              )}
              {p.rates?.map((rate, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--card)', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{rate.label ?? rate.unit}</span>
                  <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${rate.amount.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ margin: '0 16px 24px' }}>
          <div style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '10px' }}>
            Content
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {[...Array(6)].map((_, i) => (
              <div key={i} style={{ aspectRatio: '1', borderRadius: '12px', overflow: 'hidden', background: 'var(--card)', border: '1px solid var(--border)', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {p.avatar_url && (
                  <img src={p.avatar_url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(14px) brightness(0.55)', transform: 'scale(1.15)' }} />
                )}
                <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '18px' }}>🔒</span>
                  <button onClick={handleUnlock} style={{
                    padding: '4px 10px', borderRadius: '20px', border: 'none',
                    background: 'var(--teal)', color: '#fff',
                    fontSize: '10px', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, cursor: 'pointer',
                  }}>
                    Unlock
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ padding: '12px 16px', paddingBottom: 'calc(12px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--border)', background: 'var(--bg)', display: 'flex', gap: '10px' }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <button onClick={handleMessage} style={{
            width: '100%', padding: '13px', borderRadius: '12px',
            border: '1px solid var(--border)', background: 'var(--card)',
            color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif',
            fontWeight: 500, fontSize: '14px', cursor: 'pointer',
          }}>
            Message
          </button>
          {msgTooltip && (
            <div style={{
              position: 'absolute', bottom: 'calc(100% + 6px)', left: '50%', transform: 'translateX(-50%)',
              background: 'var(--text)', color: 'var(--bg)',
              padding: '6px 12px', borderRadius: '8px',
              fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}>
              Add to Roster to message
            </div>
          )}
        </div>
        <button onClick={() => setShowBooking(true)} style={{
          flex: 1, padding: '13px', borderRadius: '12px', border: 'none',
          background: 'var(--teal)', color: '#fff',
          fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
        }}>
          Book
        </button>
      </div>

      {showBooking && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 10, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button onClick={() => { setShowBooking(false); setBookSuccess(false) }} style={{ background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', fontSize: '20px', padding: 0, lineHeight: 1 }}>←</button>
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>
              Book {p.display_name}
            </span>
          </div>

          {bookSuccess ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 24px', textAlign: 'center' }}>
              <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(34,197,94,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
                <span style={{ fontSize: '24px' }}>✓</span>
              </div>
              <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Request sent!</p>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.5, marginBottom: '24px' }}>
                {p.display_name ?? 'The creator'} will review your request and respond shortly.
              </p>
              <button onClick={() => { setShowBooking(false); setBookSuccess(false) }} style={{ padding: '12px 28px', borderRadius: '12px', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}>
                Done
              </button>
            </div>
          ) : (
            <>
              <div style={{ flex: 1, overflowY: 'auto', padding: '20px 16px' }}>
                {/* Rate selection */}
                {(p.base_rate || (p.rates && p.rates.length > 0)) && (
                  <div style={{ marginBottom: '18px' }}>
                    <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '8px' }}>Rate / Package</label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {p.base_rate && (
                        <button onClick={() => setBookRateId('')} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: '10px', border: `1px solid ${!bookRateId ? 'var(--teal)' : 'var(--border)'}`, background: !bookRateId ? 'rgba(13,148,136,0.06)' : 'var(--card)', cursor: 'pointer', width: '100%' }}>
                          <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{creator.content_type ?? 'Session'}</span>
                          <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${p.base_rate.toLocaleString()}</span>
                        </button>
                      )}
                      {p.rates?.map((rate, i) => (
                        <button key={i} onClick={() => setBookRateId(rate.label)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: '10px', border: `1px solid ${bookRateId === rate.label ? 'var(--teal)' : 'var(--border)'}`, background: bookRateId === rate.label ? 'rgba(13,148,136,0.06)' : 'var(--card)', cursor: 'pointer', width: '100%' }}>
                          <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>{rate.label}</span>
                          <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>${rate.amount.toLocaleString()}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Date + Time row */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '6px' }}>Date *</label>
                    <input type="date" value={bookDate} onChange={e => setBookDate(e.target.value)} min={todayStr} style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '6px' }}>Time</label>
                    <input type="time" value={bookTime} onChange={e => setBookTime(e.target.value)} style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif' }} />
                  </div>
                </div>

                {/* City + Phone row */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '6px' }}>City</label>
                    <input type="text" value={bookCity} onChange={e => setBookCity(e.target.value)} placeholder="City" style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif' }} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '6px' }}>Phone</label>
                    <input type="tel" value={bookPhone} onChange={e => setBookPhone(e.target.value)} placeholder="+1 555 0100" style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif' }} />
                  </div>
                </div>

                <div style={{ marginBottom: '8px' }}>
                  <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '6px' }}>Notes (optional)</label>
                  <textarea value={bookNotes} onChange={e => setBookNotes(e.target.value)} placeholder="What's the shoot about?" rows={3} style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif', resize: 'none' }} />
                </div>
              </div>
              <div style={{ padding: '12px 16px', paddingBottom: 'calc(12px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--border)' }}>
                <button onClick={handleBook} disabled={!bookDate || bookLoading} style={{
                  width: '100%', padding: '14px', borderRadius: '12px', border: 'none',
                  background: !bookDate || bookLoading ? 'var(--border)' : 'var(--teal)',
                  color: !bookDate || bookLoading ? 'var(--text-muted)' : '#fff',
                  fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '15px',
                  cursor: !bookDate || bookLoading ? 'not-allowed' : 'pointer',
                }}>
                  {bookLoading ? 'Sending…' : 'Send Booking Request'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <style>{`
        @keyframes slideUpFull {
          from { transform: translateY(100%); }
          to   { transform: translateY(0); }
        }
      `}</style>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function DiscoverPage() {
  const { user, profile: fanProfile } = useAuth()
  const router = useRouter()

  const [creators, setCreators] = useState<Creator[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [fetching, setFetching] = useState(true)
  const [fetchError, setFetchError] = useState(false)
  const [setupComplete, setSetupComplete] = useState<boolean | null>(null)
  const [setupBannerDismissed, setSetupBannerDismissed] = useState(false)
  const [expanded, setExpanded] = useState<Creator | null>(null)
  const [rosterIds, setRosterIds] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<string | null>(null)
  const [msgTooltip, setMsgTooltip] = useState(false)
  const [isRevealed, setIsRevealed] = useState(false)
  const [signupModal, setSignupModal] = useState<string | null>(null) // creator display_name

  // Per-card image carousel
  const [photoIndex, setPhotoIndex] = useState(0)
  const photoIndexRef = useRef(0)
  const cardRectRef = useRef<DOMRect | null>(null)

  // Card stack gesture state
  const [dragStartX, setDragStartX] = useState(0)
  const [dragStartY, setDragStartY] = useState(0)
  const [currentDragX, setCurrentDragX] = useState(0)
  const [currentDragY, setCurrentDragY] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [isExiting, setIsExiting] = useState(false)
  const [exitDirection, setExitDirection] = useState(0)

  /*
   * get_weighted_creators() — run in Supabase SQL Editor:
   *
   * CREATE OR REPLACE FUNCTION get_weighted_creators()
   * RETURNS TABLE (
   *   listing_id uuid, profile_id uuid, categories text[], roster_price numeric,
   *   roster_perks text, display_name text, bio text, city text, base_rate numeric,
   *   avatar_url text, rates jsonb, available_now boolean, is_boosted boolean,
   *   discovery_card_urls jsonb
   * ) LANGUAGE sql STABLE AS $$
   *   SELECT cl.id, cl.profile_id, cl.categories, cl.roster_price, cl.roster_perks,
   *          p.display_name, p.bio, p.city, p.base_rate, p.avatar_url, p.rates,
   *          p.available_now, cl.is_boosted, p.discovery_card_urls
   *   FROM creator_listings cl
   *   JOIN profiles p ON p.id = cl.profile_id
   *   WHERE cl.visible = true
   *   ORDER BY
   *     cl.is_boosted DESC,
   *     (CASE WHEN cl.boost_expires_at > now() THEN 1 ELSE 0 END) DESC,
   *     RANDOM()
   * $$;
   */
  const doFetch = async () => {
    setFetching(true)
    setFetchError(false)

    const { data: rpcData, error: rpcErr } = await supabase.rpc('get_weighted_creators')

    if (!rpcErr && rpcData) {
      const mapped = (rpcData as any[]).map(row => ({
        id: row.listing_id,
        profile_id: row.profile_id,
        content_type: null,
        categories: row.categories,
        rating: null,
        roster_price: row.roster_price,
        roster_perks: row.roster_perks,
        profiles: {
          id: row.profile_id,
          display_name: row.display_name,
          city: row.city,
          bio: row.bio,
          avatar_url: row.avatar_url,
          base_rate: row.base_rate,
          rates: row.rates,
          subscription_price: null,
          available_now: row.available_now,
          cx_verified: null,
          discovery_card_urls: Array.isArray(row.discovery_card_urls) ? row.discovery_card_urls : null,
        },
      })) as Creator[]
      setCreators(user ? mapped.filter(c => c.profile_id !== user.id) : mapped)
      setFetching(false)
      return
    }

    // Fallback to basic query if RPC unavailable — explicit columns to avoid jsonb issues
    const { data: fallbackData, error: fallbackErr } = await supabase
      .from('creator_listings')
      .select('id, profile_id, categories, roster_price, roster_perks, is_boosted, boost_expires_at, created_at, profiles!inner(id, display_name, avatar_url, bio, city, base_rate, rates, subscription_price, available_now, discovery_card_urls, cx_verified)')
      .eq('visible', true)
      .order('is_boosted', { ascending: false })
      .order('created_at', { ascending: false })
    if (fallbackErr) {
      console.error('[Discover] fallback query error:', fallbackErr)
      setFetchError(true)
      setFetching(false)
      return
    }
    const fallbackFiltered = (fallbackData ?? []).filter((c: any) => c.profile_id !== user?.id)
    console.log('[Discover] fallback returned', fallbackData?.length, 'rows (visible=true), after user-filter:', fallbackFiltered.length)
    if (fallbackFiltered.length === 0) {
      // Diagnostic: check if any listings exist at all
      const { data: anyData, error: anyErr } = await supabase
        .from('creator_listings')
        .select('id, profile_id, visible')
        .limit(10)
      console.log('[Discover] diagnostic (no visible filter):', anyData?.length, 'rows, error:', anyErr)
      if (anyData) console.log('[Discover] sample rows:', JSON.stringify(anyData.slice(0, 3)))
    }
    setCreators(fallbackFiltered as unknown as Creator[])
    setFetching(false)
  }

  useEffect(() => { doFetch() }, [])

  useEffect(() => {
    if (!user) return
    supabase.from('roster').select('creator_id').eq('fan_id', user.id).then(({ data }) => {
      if (data) setRosterIds(new Set(data.map((r: any) => r.creator_id)))
    })
  }, [user])

  // Reset photo carousel whenever a new card becomes the top
  useEffect(() => {
    setPhotoIndex(0)
    photoIndexRef.current = 0
  }, [currentIndex])

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  useEffect(() => {
    if (!user || !fanProfile) return
    const isCreatorUser = fanProfile.user_type === 'creator' || fanProfile.user_type === 'verified_creator'
    if (!isCreatorUser) { setSetupComplete(true); return }
    supabase.from('creator_listings')
      .select('setup_complete')
      .eq('profile_id', user.id)
      .single()
      .then(({ data }) => {
        setSetupComplete(data?.setup_complete ?? false)
      })
  }, [user, fanProfile])

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2000)
  }

  const insertRoster = useCallback(async (creatorProfileId: string) => {
    if (!user) { router.push('/signup'); return }
    const trialDays: Record<string, number> = { Member: 3, Gold: 7, Platinum: 14, Black: 30 }
    const fanTier = getTier((fanProfile as any)?.lifetime_spend ?? 0)
    const days = fanTier === 'Obsidian' ? 36500 : (trialDays[fanTier] ?? 3)
    const expires_at = new Date(Date.now() + days * 86400000).toISOString()
    const { error } = await supabase.from('roster').upsert({
      fan_id: user.id,
      creator_id: creatorProfileId,
      status: 'trial',
      trial_started_at: new Date().toISOString(),
      expires_at,
    }, { onConflict: 'fan_id,creator_id' })
    if (error) {
      console.error('roster upsert error:', error)
    } else {
      setRosterIds(prev => new Set([...prev, creatorProfileId]))
      showToast('Added to your Roster')
    }
  }, [user, router, fanProfile])

  const commitSwipe = useCallback((direction: 'left' | 'right') => {
    if (isExiting) return
    const creator = creators[currentIndex]
    if (!creator) return

    // Intercept right swipe for logged-out users
    if (direction === 'right' && !user) {
      setSignupModal(`Add ${creator.profiles.display_name ?? 'this creator'} to your Roster`)
      return
    }

    const dir = direction === 'right' ? 1 : -1
    setExitDirection(dir)
    setIsExiting(true)
    setIsDragging(false)
    setIsRevealed(false)
    setCurrentDragX(0)
    setCurrentDragY(0)

    if (direction === 'right') insertRoster(creator.profiles.id)

    setTimeout(() => {
      setCurrentIndex(prev => prev + 1)
      setIsExiting(false)
      setExitDirection(0)
    }, 300)
  }, [isExiting, creators, currentIndex, insertRoster, user])

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (expanded) { if (e.key === 'Escape') setExpanded(null); return }
      if (e.key === 'ArrowRight') commitSwipe('right')
      else if (e.key === 'ArrowLeft') commitSwipe('left')
      else if (e.key === 'ArrowUp') { e.preventDefault(); setIsRevealed(true) }
      else if (e.key === 'ArrowDown') setIsRevealed(false)
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [commitSwipe, expanded])

  const onPointerDown = (e: React.PointerEvent) => {
    if (isExiting || !creators[currentIndex]) return
    cardRectRef.current = e.currentTarget.getBoundingClientRect()
    setIsDragging(true)
    setDragStartX(e.clientX)
    setDragStartY(e.clientY)
    setCurrentDragX(0)
    setCurrentDragY(0)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return
    setCurrentDragX(e.clientX - dragStartX)
    setCurrentDragY(e.clientY - dragStartY)
  }

  const onPointerUp = () => {
    if (!isDragging) return
    setIsDragging(false)

    if (isRevealed) {
      if (currentDragY > 60) setIsRevealed(false)
      setCurrentDragX(0)
      setCurrentDragY(0)
      return
    }

    const totalMove = Math.sqrt(currentDragX * currentDragX + currentDragY * currentDragY)
    if (totalMove < 10) {
      // Tap — cycle images on left/right third; middle third does nothing
      const images = creators[currentIndex]?.profiles.discovery_card_urls
      const count = images?.length ?? 0
      if (count > 1 && cardRectRef.current) {
        const third = cardRectRef.current.width / 3
        const relX = dragStartX - cardRectRef.current.left
        if (relX < third) {
          const next = Math.max(0, photoIndexRef.current - 1)
          photoIndexRef.current = next
          setPhotoIndex(next)
        } else if (relX > third * 2) {
          // Stop at last image — don't advance to next card on final photo tap
          const next = Math.min(count - 1, photoIndexRef.current + 1)
          photoIndexRef.current = next
          setPhotoIndex(next)
        }
      }
      setCurrentDragX(0)
      setCurrentDragY(0)
      return
    }

    if (currentDragY < -80 && Math.abs(currentDragY) > Math.abs(currentDragX)) {
      setIsRevealed(true)
      setCurrentDragX(0)
      setCurrentDragY(0)
    } else if (Math.abs(currentDragX) > 100) {
      if (currentDragX > 0) commitSwipe('right')
      else commitSwipe('left')
    } else {
      setCurrentDragX(0)
      setCurrentDragY(0)
    }
  }

  if (fetching) return <AuthLoadingScreen />

  if (fetchError) return (
    <div style={{ background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
      <img src="/fox-logo.png" width="60" height="60" style={{ objectFit: 'contain', marginBottom: '20px', opacity: 0.5 }} alt="" />
      <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>Check your connection and try again</p>
      <button onClick={doFetch} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Retry</button>
    </div>
  )

  const current = creators[currentIndex]
  const isEnd = currentIndex >= creators.length

  // ── Top card transform ───────────────────────────────────────────────────
  let topTransform = 'none'
  let topTransition = 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'
  let topOpacity = 1

  if (isExiting) {
    topTransform = `translateX(${exitDirection * 150}%) rotate(${exitDirection * 20}deg)`
    topTransition = 'transform 0.3s ease, opacity 0.3s ease'
    topOpacity = 0
  } else if (isRevealed) {
    const closeY = isDragging && currentDragY > 0 ? currentDragY : 0
    topTransform = `translateY(calc(-75% + ${closeY}px))`
    topTransition = isDragging ? 'none' : 'transform 0.4s cubic-bezier(0.34,1.56,0.64,1)'
  } else if (isDragging) {
    topTransform = `translateX(${currentDragX}px) translateY(${currentDragY}px) rotate(${currentDragX / 20}deg)`
    topTransition = 'none'
  }

  const overlayOpacity = !isRevealed && isDragging ? Math.min(Math.abs(currentDragX) / 80, 1) : 0
  const showRight = !isRevealed && currentDragX > 10
  const showLeft = !isRevealed && currentDragX < -10

  const handleMessage = () => {
    if (!current) return
    if (!user) { setSignupModal(`Sign up to message ${current.profiles.display_name ?? 'this creator'}`); return }
    if (rosterIds.has(current.profiles.id)) {
      router.push(`/chat?creator=${current.profiles.id}`)
    } else {
      setMsgTooltip(true)
      setTimeout(() => setMsgTooltip(false), 2500)
    }
  }

  return (
    <div style={{
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      background: 'var(--bg)',
      userSelect: 'none',
    }}>

      {/* ── Logged-out top bar ────────────────────────────────────────────── */}
      {!user && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
          height: '56px', background: 'var(--bg)', borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0 20px', flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <img src="/fox-logo.png" width="32" height="32" style={{ objectFit: 'contain' }} alt="" />
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'var(--text)', marginLeft: '8px' }}>
              Collab<span style={{ color: 'var(--teal)' }}>X</span>
            </span>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => router.push('/signin')}
              style={{ border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', borderRadius: '99px', padding: '6px 16px', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >Sign In</button>
            <button
              onClick={() => router.push('/signup')}
              style={{ border: 'none', background: 'var(--teal)', color: '#fff', borderRadius: '99px', padding: '6px 16px', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >Join Free</button>
          </div>
        </div>
      )}

      {/* ── Nav pills (logged-in only) ─────────────────────────────────────── */}
      {user && (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 16px 0', flexShrink: 0 }}>
        <div style={{
          display: 'flex', gap: '2px',
          background: 'rgba(0,0,0,0.06)',
          borderRadius: '99px', padding: '3px',
        }}>
          {['Discover', 'Bookings', 'Roster'].map(item => (
            <button
              key={item}
              onClick={() => item !== 'Discover' && router.push('/' + item.toLowerCase())}
              style={{
                fontSize: '11px', padding: '5px 14px',
                borderRadius: '99px', border: 'none', cursor: 'pointer',
                background: item === 'Discover' ? 'var(--card)' : 'transparent',
                color: item === 'Discover' ? 'var(--teal)' : 'var(--text-muted)',
                fontWeight: item === 'Discover' ? 500 : 400,
                boxShadow: item === 'Discover' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                fontFamily: 'Space Grotesk, sans-serif',
                transition: 'all 0.15s',
              }}
            >{item}</button>
          ))}
        </div>
      </div>
      )}

      {/* ── Incomplete-setup banner (creators only) ───────────────────────── */}
      {user && setupComplete === false && !setupBannerDismissed && (
        <div style={{
          margin: '8px 12px 0', padding: '10px 14px', flexShrink: 0,
          background: 'rgba(13,148,136,0.06)', borderLeft: '3px solid var(--teal)',
          borderRadius: '0 8px 8px 0',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
        }}>
          <span style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>
            Your profile isn&apos;t live yet.{' '}
            <button onClick={() => router.push('/creator/setup')} style={{
              background: 'none', border: 'none', color: 'var(--teal)', cursor: 'pointer',
              fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif', padding: 0, fontWeight: 500,
            }}>
              Complete your setup to appear in Discover →
            </button>
          </span>
          <button onClick={() => setSetupBannerDismissed(true)} style={{
            background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer',
            fontSize: '18px', padding: 0, lineHeight: 1, flexShrink: 0,
          }}>×</button>
        </div>
      )}

      {creators.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center' }}>
          <img src="/fox-logo.png" width="60" height="60" style={{ objectFit: 'contain', marginBottom: '20px', opacity: 0.4 }} alt="" />
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '24px', color: 'var(--text)', margin: '0 0 8px' }}>
            No creators found
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', maxWidth: '220px', margin: 0 }}>
            Check back soon — creators are joining every day.
          </p>
        </div>
      ) : isEnd ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '26px', color: 'var(--text)', margin: '0 0 8px' }}>
            You&apos;ve seen everyone
          </h2>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', maxWidth: '240px', margin: '0 0 20px' }}>
            Check back soon for new creators joining CollabX.
          </p>
          <button
            onClick={() => {
              setCurrentIndex(0)
              setIsRevealed(false)
              setCurrentDragX(0)
              setCurrentDragY(0)
              setIsExiting(false)
              setExitDirection(0)
            }}
            style={{ padding: '12px 28px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}
          >
            Start over
          </button>
        </div>
      ) : (
        /* ── Card area ──────────────────────────────────────────────────── */
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden', margin: user ? '8px 8px 0' : '64px 8px 0' }}>

          {/* LAYER 1 — Profile content (revealed beneath card stack) */}
          <div style={{
            position: 'absolute', inset: 0,
            overflowY: isRevealed ? 'auto' : 'hidden',
            overflowX: 'hidden',
            WebkitOverflowScrolling: 'touch' as any,
          }}>
            {current && (
              <div style={{ padding: '0 16px 40px', paddingTop: '25%' }}>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: '16px', marginBottom: '16px' }}>
                  <div style={{
                    width: '80px', height: '80px', borderRadius: '50%',
                    background: 'var(--card)', border: '2px solid var(--border)',
                    overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    marginBottom: '10px', flexShrink: 0,
                  }}>
                    {current.profiles.avatar_url ? (
                      <img src={current.profiles.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '32px', fontWeight: 300, color: 'var(--text-muted)' }}>
                        {current.profiles.display_name?.[0]?.toUpperCase() ?? '?'}
                      </span>
                    )}
                  </div>
                  <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '24px', color: 'var(--text)', margin: '0 0 4px', textAlign: 'center' }}>
                    {current.profiles.display_name ?? 'Creator'}
                  </h2>
                  {current.profiles.city && (
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                      {current.profiles.city}
                    </span>
                  )}
                </div>

                {(current.profiles.base_rate || (current.profiles.rates && current.profiles.rates.length > 0)) && (
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ fontSize: '8px', letterSpacing: '0.12em', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, textTransform: 'uppercase', marginBottom: '8px' }}>
                      Rates
                    </div>
                    {current.profiles.base_rate && (
                      <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '4px' }}>
                        ${current.profiles.base_rate.toLocaleString()} / session
                      </div>
                    )}
                    {current.profiles.rates?.map((rate, i) => (
                      <div key={i} style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                        {rate.label ?? rate.unit}: ${rate.amount.toLocaleString()}
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginBottom: '20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>Roster</span>
                    <span style={{ fontSize: '13px', color: 'var(--teal)', fontWeight: 500, fontFamily: 'Space Grotesk, sans-serif' }}>
                      {current.roster_price != null ? `$${current.roster_price}/mo` : 'Free'}
                    </span>
                  </div>
                  {current.roster_perks && (
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '0 0 10px' }}>
                      {current.roster_perks}
                    </p>
                  )}
                  {rosterIds.has(current.profiles.id) ? (
                    <div style={{ padding: '10px', borderRadius: '10px', background: 'rgba(13,148,136,0.08)', border: '1px solid rgba(13,148,136,0.2)', textAlign: 'center', fontSize: '13px', color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
                      ✓ On your roster
                    </div>
                  ) : (
                    <>
                      <button
                        onClick={() => {
                          if (!user) { setSignupModal(`Sign up to add ${current.profiles.display_name ?? 'this creator'} to your Roster`); return }
                          insertRoster(current.profiles.id)
                        }}
                        style={{
                          width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
                          background: 'var(--teal)', color: '#fff',
                          fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
                          marginBottom: '6px',
                        }}
                      >
                        Add to Roster
                      </button>
                      <p style={{ textAlign: 'center', fontSize: '9px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
                        3-day free trial · cancel anytime
                      </p>
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '10px', position: 'relative' }}>
                  <button onClick={handleMessage} style={{
                    flex: 1, padding: '14px', borderRadius: '12px',
                    border: '1px solid var(--border)', background: 'var(--card)',
                    color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif',
                    fontSize: '13px', cursor: 'pointer',
                  }}>
                    Message
                  </button>
                  {msgTooltip && (
                    <div style={{
                      position: 'absolute', bottom: 'calc(100% + 6px)', left: 0,
                      background: 'var(--text)', color: 'var(--bg)',
                      padding: '6px 12px', borderRadius: '8px',
                      fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap',
                      pointerEvents: 'none',
                    }}>
                      Add to Roster to message
                    </div>
                  )}
                  <button
                    onClick={() => {
                      if (!user) { setSignupModal(`Sign up to book a session with ${current.profiles.display_name ?? 'this creator'}`); return }
                      setExpanded(current)
                    }}
                    style={{
                      flex: 2, padding: '14px', borderRadius: '12px', border: 'none',
                      background: 'var(--teal)', color: '#fff',
                      fontFamily: 'Space Grotesk, sans-serif', fontSize: '13px', cursor: 'pointer',
                    }}
                  >
                    Book Now
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* LAYER 2 — Card stack (rendered bottom-to-top: offset 2, 1, 0) */}
          {([2, 1, 0] as const).map(offset => {
            const idx = currentIndex + offset
            const c = creators[idx]
            if (!c) return null
            // Hide background cards when top card is revealed so profile panel shows through
            if (isRevealed && offset !== 0) return null
            const isTop = offset === 0

            // Carousel image url — only active on the top card when ≥2 images exist
            const topImages = isTop ? (c.profiles.discovery_card_urls ?? []) : []
            const carouselActive = topImages.length > 1
            const cardPhotoUrl = carouselActive ? topImages[photoIndex] : undefined

            return (
              <div
                key={c.id}
                onPointerDown={isTop ? onPointerDown : undefined}
                onPointerMove={isTop ? onPointerMove : undefined}
                onPointerUp={isTop ? onPointerUp : undefined}
                onPointerCancel={isTop ? onPointerUp : undefined}
                style={{
                  position: 'absolute', inset: 0,
                  borderRadius: '20px', overflow: 'hidden',
                  transform: isTop
                    ? topTransform
                    : offset === 1
                    ? 'scale(0.96) translateY(8px)'
                    : 'scale(0.92) translateY(16px)',
                  transition: isTop ? topTransition : 'none',
                  opacity: isTop ? topOpacity : offset === 1 ? 0.8 : 0.6,
                  cursor: isTop ? (isDragging ? 'grabbing' : 'grab') : 'default',
                  touchAction: isTop ? 'none' : 'auto',
                  pointerEvents: isTop ? 'auto' : 'none',
                  zIndex: isTop ? 30 : offset === 1 ? 20 : 10,
                  boxShadow: '0 -4px 32px rgba(0,0,0,0.14)',
                }}
              >
                <PhotoLayer creator={c} photoUrl={cardPhotoUrl} />

                {/* Gradient overlay — all cards */}
                <div style={{
                  position: 'absolute', bottom: 0, left: 0, right: 0, height: '40%', zIndex: 1,
                  background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, transparent 100%)',
                  pointerEvents: 'none',
                }} />

                {/* Background card name */}
                {!isTop && (
                  <div style={{
                    position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 2,
                    padding: '12px 16px 14px',
                  }}>
                    <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: '#fff', margin: 0, lineHeight: 1.2 }}>
                      {c.profiles.display_name ?? 'Creator'}
                    </h2>
                  </div>
                )}

                {/* Top-card-only overlays */}
                {isTop && (
                  <>
                    {/* Progress bar — image carousel segments when ≥2 images, deck progress otherwise */}
                    {carouselActive ? (
                      <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 2, display: 'flex', gap: '3px' }}>
                        {topImages.map((_, i) => (
                          <div key={i} style={{
                            flex: 1, height: '2.5px', borderRadius: '1.5px',
                            background: i === photoIndex ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.28)',
                            transition: 'background 0.2s',
                          }} />
                        ))}
                      </div>
                    ) : (
                      <div style={{ position: 'absolute', top: 10, left: 10, right: 10, zIndex: 2, display: 'flex', gap: '2px' }}>
                        {creators.map((_, i) => (
                          <div key={i} style={{
                            flex: 1, height: '2.5px', borderRadius: '1.5px',
                            background: i <= currentIndex ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.2)',
                            transition: 'background 0.3s',
                          }} />
                        ))}
                      </div>
                    )}

                    {/* Availability dot */}
                    {c.profiles.available_now && (
                      <div style={{
                        position: 'absolute', top: 12, right: 12, zIndex: 2,
                        width: '8px', height: '8px', borderRadius: '50%',
                        background: '#22c55e', boxShadow: '0 0 6px rgba(34,197,94,0.7)',
                      }} />
                    )}

                    {/* Action buttons + name/city/pills */}
                    <div style={{
                      position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 20,
                      display: 'flex', flexDirection: 'column', alignItems: 'center',
                      padding: '0 16px 14px',
                      opacity: isRevealed ? 0 : 1,
                      pointerEvents: isRevealed ? 'none' : 'auto',
                      transition: 'opacity 0.25s',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '20px', marginBottom: '12px' }}>
                        <button
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => { e.stopPropagation(); commitSwipe('left') }}
                          style={{
                            width: '44px', height: '44px', borderRadius: '50%', cursor: 'pointer',
                            background: showLeft ? 'rgba(239,68,68,0.25)' : 'rgba(255,255,255,0.12)',
                            border: `1px solid ${showLeft ? 'rgba(239,68,68,0.7)' : 'rgba(255,255,255,0.2)'}`,
                            backdropFilter: 'blur(8px)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            transition: 'background 0.15s, border-color 0.15s',
                          }}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round">
                            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                          </svg>
                        </button>
                        <button
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => { e.stopPropagation(); setExpanded(c) }}
                          style={{
                            width: '52px', height: '52px', borderRadius: '50%', cursor: 'pointer',
                            background: 'rgba(255,255,255,0.12)',
                            border: '1px solid rgba(255,255,255,0.2)',
                            backdropFilter: 'blur(8px)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}
                        >
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
                          </svg>
                        </button>
                        <button
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => { e.stopPropagation(); commitSwipe('right') }}
                          style={{
                            width: '44px', height: '44px', borderRadius: '50%', cursor: 'pointer',
                            background: showRight ? 'rgba(34,197,94,0.25)' : 'rgba(255,255,255,0.12)',
                            border: `1px solid ${showRight ? 'rgba(34,197,94,0.7)' : 'rgba(255,255,255,0.2)'}`,
                            backdropFilter: 'blur(8px)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            transition: 'background 0.15s, border-color 0.15s',
                          }}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12"/>
                          </svg>
                        </button>
                      </div>
                      <div style={{ width: '100%' }}>
                        <h2 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: '#fff', margin: '0 0 4px', lineHeight: 1.2 }}>
                          {c.profiles.display_name ?? 'Creator'}
                        </h2>
                        {c.profiles.city && (
                          <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', fontFamily: 'Space Grotesk, sans-serif', display: 'block', marginBottom: '6px' }}>
                            {c.profiles.city}
                          </span>
                        )}
                        {(c.categories ?? []).length > 0 && (
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {(c.categories ?? []).slice(0, 3).map((cat: string) => (
                              <span key={cat} style={{ padding: '2px 8px', borderRadius: '20px', fontSize: '10px', background: 'rgba(255,255,255,0.15)', color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>
                                {cat}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* JOIN overlay */}
                    <div style={{
                      position: 'absolute', inset: 0, zIndex: 3, borderRadius: '20px',
                      background: 'linear-gradient(135deg, rgba(34,197,94,0.22), transparent)',
                      opacity: showRight ? overlayOpacity : 0, pointerEvents: 'none',
                      display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start', padding: '24px',
                    }}>
                      <div style={{ border: '2px solid #22c55e', borderRadius: '8px', padding: '5px 12px', color: '#22c55e', fontSize: '18px', fontWeight: 400, fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '2px', transform: 'rotate(-12deg)' }}>
                        JOIN
                      </div>
                    </div>

                    {/* PASS overlay */}
                    <div style={{
                      position: 'absolute', inset: 0, zIndex: 3, borderRadius: '20px',
                      background: 'linear-gradient(225deg, rgba(239,68,68,0.22), transparent)',
                      opacity: showLeft ? overlayOpacity : 0, pointerEvents: 'none',
                      display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end', padding: '24px',
                    }}>
                      <div style={{ border: '2px solid #ef4444', borderRadius: '8px', padding: '5px 12px', color: '#ef4444', fontSize: '18px', fontWeight: 400, fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '2px', transform: 'rotate(12deg)' }}>
                        PASS
                      </div>
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}

      {expanded && (
        <ExpandView
          creator={expanded}
          user={user}
          isOnRoster={rosterIds.has(expanded.profiles.id)}
          onClose={() => setExpanded(null)}
          onAddToRoster={() => insertRoster(expanded.profiles.id)}
          onSignupRequired={setSignupModal}
        />
      )}

      {toast && <Toast message={toast} />}

      {/* ── Signup intercept modal ────────────────────────────────────────── */}
      {signupModal && (
        <div
          onClick={() => setSignupModal(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 200,
            background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'flex-end',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', background: 'var(--bg)',
              borderRadius: '20px 20px 0 0',
              padding: '24px 20px 40px',
              animation: 'slideUp 0.3s ease',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '4px' }}>
              <img src="/fox-logo.png" width="32" height="32" style={{ objectFit: 'contain' }} alt="" />
            </div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '22px', color: 'var(--text)', textAlign: 'center', margin: '12px 0 6px' }}>
              {signupModal}
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif' }}>
              Connect, chat and meet your favourite creators
            </p>
            <button
              onClick={() => router.push('/signup')}
              style={{ width: '100%', background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '12px', padding: '14px', fontSize: '14px', fontWeight: 500, cursor: 'pointer', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Join Free
            </button>
            <button
              onClick={() => router.push('/signin')}
              style={{ width: '100%', background: 'transparent', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '12px', padding: '14px', fontSize: '14px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
            >
              Sign In
            </button>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center', marginTop: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>
              Free to join · No credit card required
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
