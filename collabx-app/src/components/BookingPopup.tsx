'use client'

import { useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { DateField } from '@/components/CalendarPicker'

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

  const [date, setDate]         = useState('')
  const [fromTime, setFromTime] = useState('')
  const [toTime, setToTime]     = useState('')
  const [location, setLocation] = useState('')
  const [idea, setIdea]         = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError]       = useState<string | null>(null)

  const canSubmit = !!date && !!fromTime && !submitting

  const handleSubmit = async () => {
    if (!user || !canSubmit) return
    setSubmitting(true)
    setError(null)
    try {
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
          .select('id').single()
        if (convErr || !created) throw convErr ?? new Error('Could not create conversation')
        convId = (created as any).id
      }

      const { data: bkReq, error: bkErr } = await supabase
        .from('booking_requests')
        .insert({
          booker_id: user.id,
          creator_id: creatorId,
          conversation_id: convId,
          date,
          time: fromTime,
          notes: idea.trim() || null,
          amount: 0,
        })
        .select().single()

      if (bkErr || !bkReq) throw bkErr ?? new Error('Could not create booking request')

      await supabase.from('booking_offers').insert({
        booking_request_id: (bkReq as any).id,
        offered_by: user.id,
        amount: 0,
        date,
        time: fromTime,
        notes: idea.trim() || null,
      })

      const content = JSON.stringify({
        date,
        time: fromTime,
        end_time: toTime || null,
        location: location.trim() || null,
        notes: idea.trim() || null,
        amount: 0,
      })
      await supabase.from('messages').insert({
        conversation_id: convId,
        sender_id: user.id,
        content,
        message_type: 'booking_request',
        booking_request_id: (bkReq as any).id,
        is_ghost: false,
      }).select().single().then(({ error: msgErr }) => {
        if (msgErr) {
          supabase.from('messages').insert({
            conversation_id: convId, sender_id: user.id, content, is_ghost: false,
          }).then(() => {})
        }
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

  const label: React.CSSProperties = {
    fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)',
    fontFamily: 'Nunito Sans, sans-serif', textTransform: 'uppercase',
    letterSpacing: '0.8px', margin: '0 0 6px', display: 'block',
  }
  const timeInput: React.CSSProperties = {
    width: '100%', padding: '11px 14px', borderRadius: '10px',
    background: 'var(--bg)', border: '1px solid var(--border)',
    color: 'var(--text)', fontSize: '14px', fontFamily: 'Nunito Sans, sans-serif',
    boxSizing: 'border-box',
  }

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 'var(--bottom-nav-h)' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: '480px', background: 'var(--card)', borderRadius: '20px 20px 0 0', padding: '20px 20px 24px', maxHeight: 'calc(var(--vh, 1dvh) * 100 - var(--bottom-nav-h))', overflowY: 'auto' }}
      >
        <div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto 18px' }} />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '22px' }}>
          <div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '19px', color: 'var(--text)', margin: 0 }}>
              Book a Collab
            </p>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', margin: '3px 0 0' }}>
              with {creatorName}
            </p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '24px', lineHeight: 1, padding: 0, flexShrink: 0, marginLeft: '10px' }}>×</button>
        </div>

        {/* Date */}
        <div style={{ marginBottom: '14px' }}>
          <span style={label}>Date</span>
          <DateField value={date} onChange={setDate} />
        </div>

        {/* From / To times */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
          <div>
            <span style={label}>Collab from</span>
            <input type="time" value={fromTime} onChange={e => setFromTime(e.target.value)} style={timeInput} />
          </div>
          <div>
            <span style={label}>To</span>
            <input type="time" value={toTime} onChange={e => setToTime(e.target.value)} style={timeInput} />
          </div>
        </div>

        {/* Location */}
        <div style={{ marginBottom: '14px' }}>
          <span style={label}>Location / City</span>
          <input
            type="text"
            value={location}
            onChange={e => setLocation(e.target.value)}
            placeholder="e.g. Los Angeles, CA"
            style={timeInput}
          />
        </div>

        {/* Collab idea */}
        <div style={{ marginBottom: '22px' }}>
          <span style={label}>Collab idea</span>
          <textarea
            value={idea}
            onChange={e => setIdea(e.target.value.slice(0, 300))}
            placeholder="Describe your idea…"
            rows={3}
            style={{ ...timeInput, resize: 'none' }}
          />
        </div>

        {error && (
          <p style={{ fontSize: '12px', color: 'var(--red)', fontFamily: 'Nunito Sans, sans-serif', marginBottom: '10px', textAlign: 'center' }}>{error}</p>
        )}

        <button
          onClick={handleSubmit}
          disabled={!canSubmit}
          style={{
            width: '100%', padding: '15px', borderRadius: '12px', border: 'none',
            background: canSubmit ? '#9B6FE8' : 'var(--border)',
            color: canSubmit ? '#fff' : 'var(--text-muted)',
            fontFamily: 'Nunito Sans, sans-serif', fontWeight: 600, fontSize: '15px',
            cursor: canSubmit ? 'pointer' : 'not-allowed', letterSpacing: '0.3px',
          }}
        >
          {submitting ? 'Sending…' : 'Send'}
        </button>
      </div>
    </div>
  )
}
