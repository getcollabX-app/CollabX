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

// ── Time items (every 30 min, 12h format) ────────────────────────────────────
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
  for (let i = 1; i <= 90; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    items.push(iso)
    if (i === 1) labels.push('Tomorrow')
    else labels.push(d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }))
  }
  return { items, labels }
}

// ── DrumPicker ────────────────────────────────────────────────────────────────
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

// ── City search ───────────────────────────────────────────────────────────────
const TOP_CITIES = [
  'New York', 'Los Angeles', 'Chicago', 'Houston', 'Phoenix', 'Philadelphia',
  'San Antonio', 'San Diego', 'Dallas', 'San Jose', 'Austin', 'Jacksonville',
  'Fort Worth', 'Columbus', 'San Francisco', 'Charlotte', 'Indianapolis',
  'Seattle', 'Denver', 'Nashville', 'Oklahoma City', 'El Paso', 'Washington DC',
  'Boston', 'Las Vegas', 'Memphis', 'Louisville', 'Portland', 'Baltimore',
  'Milwaukee', 'Atlanta', 'Miami', 'Minneapolis', 'New Orleans', 'Cleveland',
  'Raleigh', 'Tampa', 'Pittsburgh', 'Salt Lake City', 'Sacramento',
  'London', 'Paris', 'Toronto', 'Sydney', 'Dubai', 'Tokyo', 'Berlin',
  'Amsterdam', 'Barcelona', 'Milan', 'Madrid', 'Rome', 'Lisbon',
]

function CitySearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const suggestions = value.length >= 1
    ? TOP_CITIES.filter(c => c.toLowerCase().includes(value.toLowerCase())).slice(0, 6)
    : []

  return (
    <div style={{ position: 'relative' }}>
      <input
        type="text"
        value={value}
        placeholder="City or location"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={e => { onChange(e.target.value); setOpen(true) }}
        style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif', boxSizing: 'border-box' }}
      />
      {open && suggestions.length > 0 && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '10px', marginTop: '4px', overflow: 'hidden', zIndex: 10 }}>
          {suggestions.map(city => (
            <button
              key={city}
              onMouseDown={() => { onChange(city); setOpen(false) }}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', fontSize: '14px', fontFamily: 'Space Grotesk, sans-serif', borderBottom: '1px solid var(--border)' }}
            >
              {city}
            </button>
          ))}
        </div>
      )}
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
  onClose,
  onSuccess,
}: BookingPopupProps) {
  const { user } = useAuth()

  const { items: dateItems, labels: dateLabels } = useMemo(() => buildDateItems(), [])

  const defaultStartTime = '10:00'
  const defaultEndTime = '14:00'

  const [selectedDate, setSelectedDate] = useState(dateItems[0])
  const [startTime, setStartTime] = useState(defaultStartTime)
  const [endTime, setEndTime] = useState(defaultEndTime)
  const [city, setCity] = useState('')
  const [concept, setConcept] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const startIdx = ALL_TIME_ITEMS.indexOf(startTime)
  const endTimeItems = startIdx >= 0 ? ALL_TIME_ITEMS.slice(startIdx + 1) : ALL_TIME_ITEMS
  const endTimeLabels = endTimeItems.map(t => ALL_TIME_LABELS[ALL_TIME_ITEMS.indexOf(t)])
  const effectiveEnd = endTimeItems.includes(endTime) ? endTime : endTimeItems[Math.min(7, endTimeItems.length - 1)] ?? endTimeItems[0]

  const canSubmit = !!selectedDate && !!startTime && !!city.trim() && !submitting

  const handleSubmit = async () => {
    if (!user || !canSubmit) return
    setSubmitting(true)
    setError(null)
    try {
      // Find or create conversation
      const { data: existing } = await supabase
        .from('conversations')
        .select('id')
        .or(`and(participant_1.eq.${user.id},participant_2.eq.${creatorId}),and(participant_1.eq.${creatorId},participant_2.eq.${user.id})`)
        .maybeSingle()

      let convId: string
      if (existing) {
        convId = (existing as any).id
      } else {
        const { data: created, error: convErr } = await supabase
          .from('conversations')
          .insert({ participant_1: user.id, participant_2: creatorId })
          .select('id')
          .single()
        if (convErr || !created) throw convErr ?? new Error('Could not create conversation')
        convId = (created as any).id
      }

      // Create booking request
      const { data: bkReq, error: bkErr } = await supabase
        .from('booking_requests')
        .insert({
          booker_id: user.id,
          creator_id: creatorId,
          conversation_id: convId,
          date: selectedDate,
          time: startTime,
          end_time: effectiveEnd || null,
          location: city.trim(),
          notes: concept.trim() || null,
          amount: 0,
        })
        .select()
        .single()

      if (bkErr || !bkReq) throw bkErr ?? new Error('Could not create booking request')

      // Append-only offer record
      await supabase.from('booking_offers').insert({
        booking_request_id: (bkReq as any).id,
        offered_by: user.id,
        amount: 0,
        date: selectedDate,
        time: startTime,
        end_time: effectiveEnd || null,
        location: city.trim(),
        notes: concept.trim() || null,
      })

      // Send message card
      const content = JSON.stringify({
        date: selectedDate,
        time: startTime,
        end_time: effectiveEnd || null,
        location: city.trim(),
        notes: concept.trim() || null,
        amount: 0,
      })
      await supabase.from('messages').insert({
        conversation_id: convId,
        sender_id: user.id,
        content,
        message_type: 'booking_request',
        booking_request_id: (bkReq as any).id,
        is_ghost: false,
      })

      fetch('/api/notify/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'created', creatorId, fanId: user.id, conversationId: convId }),
      }).catch(() => {})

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
      style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '480px', background: 'var(--card)', borderRadius: '20px 20px 0 0', padding: '24px 20px calc(env(safe-area-inset-bottom) + 24px)', maxHeight: '92dvh', overflowY: 'auto' }}
      >
        {/* Handle */}
        <div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto 20px' }} />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '19px', color: 'var(--text)', margin: 0 }}>
              Collab with {creatorName}
            </p>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: '4px 0 0' }}>
              Send a booking request — creator sets the fee
            </p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '24px', lineHeight: 1, padding: 0, flexShrink: 0, marginLeft: '10px' }}>×</button>
        </div>

        {/* Date */}
        <div style={{ marginBottom: '12px' }}>
          <p style={labelStyle}>Date</p>
          <DrumPicker items={dateItems} labels={dateLabels} value={selectedDate} onChange={setSelectedDate} />
        </div>

        {/* Start / End time side by side */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
          <div>
            <p style={labelStyle}>Start time</p>
            <DrumPicker items={ALL_TIME_ITEMS} labels={ALL_TIME_LABELS} value={startTime} onChange={v => { setStartTime(v) }} />
          </div>
          <div>
            <p style={labelStyle}>End time</p>
            <DrumPicker items={endTimeItems} labels={endTimeLabels} value={effectiveEnd} onChange={setEndTime} />
          </div>
        </div>

        {/* City */}
        <div style={{ marginBottom: '14px' }}>
          <p style={labelStyle}>City</p>
          <CitySearch value={city} onChange={setCity} />
        </div>

        {/* Concept */}
        <div style={{ marginBottom: '20px' }}>
          <p style={labelStyle}>Concept (optional)</p>
          <textarea
            value={concept}
            onChange={e => setConcept(e.target.value.slice(0, 300))}
            placeholder="Describe the collab idea…"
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
          style={{ width: '100%', padding: '15px', borderRadius: '12px', border: 'none', background: canSubmit ? '#9B6FE8' : 'var(--border)', color: canSubmit ? '#fff' : 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, fontSize: '15px', cursor: canSubmit ? 'pointer' : 'not-allowed', letterSpacing: '0.3px' }}
        >
          {submitting ? 'Sending…' : 'Send Collab Request'}
        </button>
      </div>
    </div>
  )
}
