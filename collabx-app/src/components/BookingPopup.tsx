'use client'

import { useState, useRef, useMemo } from 'react'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

export type RateEntry = { duration: string; amount: string }

export function normalizeRates(raw: unknown): RateEntry[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const result: RateEntry[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const d = (r as any).duration ?? (r as any).type
    const a = (r as any).amount
    if (d && a != null) result.push({ duration: String(d), amount: String(a) })
  }
  return result.length > 0 ? result : null
}

const ALL_DURATIONS = ['½hr', 'hr', 'day', 'night']

const ALL_TIME_ITEMS: string[] = []
const ALL_TIME_LABELS: string[] = []
for (let h = 0; h < 24; h++) {
  for (const m of [0, 30]) {
    const hh = String(h).padStart(2, '0')
    const mm = m === 0 ? '00' : '30'
    ALL_TIME_ITEMS.push(`${hh}:${mm}`)
    const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h
    const ampm = h < 12 ? 'AM' : 'PM'
    ALL_TIME_LABELS.push(`${h12}:${mm} ${ampm}`)
  }
}

function buildDateItems(): { items: string[]; labels: string[] } {
  const items: string[] = []
  const labels: string[] = []
  const now = new Date()
  for (let i = 0; i < 60; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    items.push(iso)
    if (i === 0) labels.push('Today')
    else if (i === 1) labels.push('Tomorrow')
    else labels.push(d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }))
  }
  return { items, labels }
}

function computeDefaultDateTime(): { date: string; time: string } {
  const now = new Date()
  const mins = now.getHours() * 60 + now.getMinutes()
  const target = Math.ceil((mins + 30) / 30) * 30
  if (target >= 1440) {
    const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    return {
      date: `${tom.getFullYear()}-${String(tom.getMonth() + 1).padStart(2, '0')}-${String(tom.getDate()).padStart(2, '0')}`,
      time: '09:00',
    }
  }
  const h = Math.floor(target / 60)
  const m = target % 60
  return {
    date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    time: `${String(h).padStart(2, '0')}:${m === 0 ? '00' : '30'}`,
  }
}

// ── DrumPicker (copied from creator/setup/page.tsx) ───────────────────────────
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
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: `${ITEM_H * 2}px`, background: 'linear-gradient(to bottom, var(--card), transparent)', zIndex: 2, pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${ITEM_H * 2}px`, background: 'linear-gradient(to top, var(--card), transparent)', zIndex: 2, pointerEvents: 'none' }} />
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

// ── BookingPopup ──────────────────────────────────────────────────────────────

interface BookingPopupProps {
  creatorId: string
  creatorName: string
  availableNow: boolean
  agencyRates: RateEntry[] | null
  fanRates: RateEntry[] | null
  creatorRates: RateEntry[] | null
  bookingAudience: string | null
  viewerUserType: string
  onClose: () => void
  onSuccess: () => void
}

export default function BookingPopup({
  creatorId,
  creatorName,
  availableNow,
  agencyRates,
  fanRates,
  creatorRates,
  viewerUserType,
  onClose,
  onSuccess,
}: BookingPopupProps) {
  const { user } = useAuth()

  const { items: dateItems, labels: dateLabels } = useMemo(() => buildDateItems(), [])
  const todayISO = dateItems[0]
  const defaultDT = useMemo(() => computeDefaultDateTime(), [])

  const [selectedDate, setSelectedDate] = useState(defaultDT.date)
  const [selectedTime, setSelectedTime] = useState(defaultDT.time)
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const applicableRates = (() => {
    if (viewerUserType === 'studio' || viewerUserType === 'brand') return agencyRates
    if (viewerUserType === 'creator' || viewerUserType === 'verified_creator') return creatorRates
    return fanRates
  })()

  const durationItems = (() => {
    if (!applicableRates || applicableRates.length === 0) return ALL_DURATIONS
    const filtered = applicableRates.map(r => r.duration).filter(d => ALL_DURATIONS.includes(d))
    return filtered.length > 0 ? filtered : ALL_DURATIONS
  })()

  const [selectedDuration, setSelectedDuration] = useState(durationItems[0])

  const activeTimeItems = useMemo(() => {
    if (selectedDate !== todayISO) return ALL_TIME_ITEMS
    const now = new Date()
    const nowMins = now.getHours() * 60 + now.getMinutes()
    const filtered = ALL_TIME_ITEMS.filter(t => {
      const [h, m] = t.split(':').map(Number)
      return h * 60 + m > nowMins
    })
    return filtered.length > 0 ? filtered : ALL_TIME_ITEMS
  }, [selectedDate, todayISO])

  const activeTimeLabels = useMemo(
    () => activeTimeItems.map(t => ALL_TIME_LABELS[ALL_TIME_ITEMS.indexOf(t)]),
    [activeTimeItems]
  )

  const effectiveTime = activeTimeItems.includes(selectedTime) ? selectedTime : activeTimeItems[0]

  const selectedFee = applicableRates?.find(r => r.duration === selectedDuration)?.amount ?? null

  const canSubmit = !!selectedDate && !!selectedDuration && !submitting

  const handleSubmit = async () => {
    if (!user || !canSubmit) return
    setSubmitting(true)
    setError(null)
    try {
      const { data: bp } = await supabase.from('profiles').select('city, phone').eq('id', user.id).maybeSingle()
      const feeAmount = selectedFee ? parseFloat(selectedFee) : 0

      const { error: bookErr } = await supabase.from('bookings').insert({
        booker_id: user.id,
        creator_id: creatorId,
        shoot_date: selectedDate,
        time_of_day: effectiveTime || null,
        content_type: selectedDuration,
        total_amount: feeAmount,
        bid_amount: feeAmount,
        escrow_held: Math.round(feeAmount * 0.8),
        released_amount: 0,
        status: 'pending',
        notes: notes.trim() || null,
        booker_phone: (bp as any)?.phone ?? null,
        booker_city: (bp as any)?.city ?? null,
      } as any)

      if (bookErr) throw bookErr

      fetch('/api/notify/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'created', creatorId, fanId: user.id }),
      }).catch(() => {})

      const { data: existingRoster } = await supabase
        .from('roster')
        .select('fan_id')
        .eq('fan_id', user.id)
        .eq('creator_id', creatorId)
        .maybeSingle()

      if (!existingRoster) {
        void supabase.from('roster').insert({
          fan_id: user.id,
          creator_id: creatorId,
          status: 'trial',
          trial_started_at: new Date().toISOString(),
        } as any).then(() => {}, () => {})
      }

      onSuccess()
    } catch (e: any) {
      setError(e.message ?? 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const labelStyle: React.CSSProperties = {
    fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)',
    fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase',
    letterSpacing: '0.8px', margin: '0 0 4px',
  }

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ width: 'calc(100vw - 40px)', maxWidth: '400px', background: 'var(--card)', borderRadius: '20px', padding: '24px', maxHeight: 'calc(100dvh - 80px)', overflowY: 'auto' }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {creatorName}
            </span>
            {availableNow && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#22c55e' }} />
                <span style={{ fontSize: '11px', color: '#22c55e', fontFamily: 'Space Grotesk, sans-serif' }}>Available</span>
              </div>
            )}
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '22px', lineHeight: 1, padding: 0, flexShrink: 0, marginLeft: '8px' }}>×</button>
        </div>

        {/* Date */}
        <div style={{ marginBottom: '12px' }}>
          <p style={labelStyle}>Date</p>
          <DrumPicker items={dateItems} labels={dateLabels} value={selectedDate} onChange={setSelectedDate} />
        </div>

        {/* Time */}
        <div style={{ marginBottom: '12px' }}>
          <p style={labelStyle}>Time</p>
          <DrumPicker items={activeTimeItems} labels={activeTimeLabels} value={effectiveTime} onChange={v => setSelectedTime(v)} />
        </div>

        {/* Duration */}
        <div style={{ marginBottom: '16px' }}>
          <p style={labelStyle}>Duration</p>
          <DrumPicker items={durationItems} value={selectedDuration} onChange={setSelectedDuration} />
        </div>

        {/* Fee */}
        <div style={{ textAlign: 'center', marginBottom: '16px', padding: '4px 0' }}>
          {selectedFee ? (
            <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '24px', color: 'var(--teal)' }}>
              ${parseFloat(selectedFee).toLocaleString()}
            </span>
          ) : (
            <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>Rate on request</span>
          )}
        </div>

        {/* Notes */}
        <div style={{ marginBottom: '16px' }}>
          <p style={labelStyle}>Notes (optional)</p>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value.slice(0, 200))}
            placeholder="What's the session about?"
            rows={3}
            style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif', resize: 'none', boxSizing: 'border-box' }}
          />
        </div>

        {error && (
          <p style={{ fontSize: '12px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '10px', textAlign: 'center' }}>{error}</p>
        )}

        <button
          onClick={handleSubmit}
          disabled={!canSubmit}
          style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: canSubmit ? 'var(--teal)' : 'var(--border)', color: canSubmit ? '#fff' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '15px', cursor: canSubmit ? 'pointer' : 'not-allowed', marginBottom: '10px' }}
        >
          {submitting ? 'Sending…' : 'Send Booking Request'}
        </button>

        <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
          We'll let you know when the creator accepts your booking.
        </p>
      </div>
    </div>
  )
}
