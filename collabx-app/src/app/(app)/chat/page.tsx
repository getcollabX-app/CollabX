'use client'

import { useEffect, useState, useRef, useCallback, Suspense, useMemo, Fragment } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import ChatSkeleton from '@/components/ChatSkeleton'
import { supabase, createManagedChannel, type ChannelHandle } from '@/lib/supabase'
import { qt } from '@/lib/queryWithTimeout'
import { usePageData, notReady } from '@/lib/pageData'
import { useResumeRefresh } from '@/hooks/useResumeRefresh'
import { useBookingCheckoutReturn } from '@/hooks/useBookingCheckoutReturn'
import { useReadiness } from '@/context/ReadinessContext'
import { getTier, getTierColor, getTierTextColor } from '@/lib/tiers'
import StoryViewer from '@/components/StoryViewer'
import type { Story } from '@/components/StoryViewer'
import PushNudge from '@/components/PushNudge'
import { getOrCreateConversation, sendChatMessage } from '@/lib/chatSecurity'
import { authenticatedPost } from '@/lib/authenticatedApi'
import { useSheetDrag } from '@/hooks/useSheetDrag'

type StoryState = 'unviewed' | 'viewed' | 'none'

const PLATFORM_FEE_RATE = 0.06

function isBookingContent(content: unknown): boolean {
  try {
    const p = typeof content === 'string' ? JSON.parse(content) : content
    return p != null && typeof p === 'object' && 'date' in (p as object) && 'time' in (p as object)
  } catch { return false }
}

// Conversation-list preview: booking messages store a JSON body in `content`
// (inserted by the transition_booking_request/settle_stripe_purchase RPCs) —
// show a human summary instead of that raw JSON.
function humanizeMessagePreview(msg: { content?: string | null; message_type?: string | null } | null | undefined): string {
  if (!msg) return ''
  const mt = msg.message_type && msg.message_type !== 'text' ? msg.message_type : (isBookingContent(msg.content) ? 'booking_request' : null)
  switch (mt) {
    case 'booking_request': return 'Sent a booking request'
    case 'booking_counter': return 'Sent a counter offer'
    case 'collab_fee': return 'Booking accepted — payment due'
    case 'booking_confirmed': return 'Booking confirmed'
    case 'booking_declined': return 'Booking declined'
    default: return msg.content ?? ''
  }
}

function normalizeMsg(msg: any): any {
  if (msg.message_type && msg.message_type !== 'text') return msg
  if (isBookingContent(msg.content) && (!msg.message_type || msg.message_type === 'text')) {
    return { ...msg, message_type: 'booking_request' }
  }
  return msg
}

function BookingCard({ msg, req, siblingIds, userId, onOpen, onAccept, onDecline, onSetFee }: {
  msg: any; req: any | null; siblingIds: string[]; userId: string; onOpen: () => void
  onAccept: (id: string) => void; onDecline: (id: string) => void
  onSetFee: (id: string, amount: number) => Promise<boolean>
}) {
  let cardData: any = {}
  try { cardData = typeof msg.content === 'string' ? JSON.parse(msg.content) : (msg.content ?? {}) } catch {}
  const mt = msg.message_type
  const isCounter = mt === 'booking_counter'
  const isLatest = req ? siblingIds[siblingIds.length - 1] === msg.id : false
  const isMine = msg.sender_id === userId
  const status: string = req?.status ?? ''
  const STATUS_LABEL: Record<string, string> = { pending: 'Pending', countered: 'Counter', declined: 'Declined', accepted: 'Accepted', paid: 'Paid', confirmed: 'Confirmed' }
  const STATUS_COLOR: Record<string, string> = { pending: '#a78bfa', countered: '#f59e0b', declined: '#ef4444', accepted: '#34d399', paid: '#34d399', confirmed: '#34d399' }
  let dateDisplay = ''
  if (cardData.date) {
    try { const d = new Date(cardData.date + 'T00:00:00'); dateDisplay = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) } catch { dateDisplay = cardData.date }
  }
  const ctrAmt = isCounter && cardData.amount && parseFloat(cardData.amount) > 0 ? `$${parseFloat(cardData.amount).toFixed(0)}` : null
  const city = cardData.location || req?.location || null
  const br = isMine ? '18px 4px 18px 18px' : '4px 18px 18px 18px'

  // Recipient can act directly on this card — no tap-through required. Buttons
  // and the rate input stop propagation so they don't also trigger onOpen.
  const actionable = req && isLatest && (status === 'pending' || status === 'countered') && !isMine
  const hasFee = parseFloat(String(req?.amount ?? 0)) > 0
  const [feeInput, setFeeInput] = useState('')
  const [submittingFee, setSubmittingFee] = useState(false)
  const [acting, setActing] = useState(false)

  const submitFee = async (e: React.MouseEvent) => {
    e.stopPropagation()
    const amt = parseFloat(feeInput)
    if (!feeInput || isNaN(amt) || amt <= 0 || submittingFee) return
    setSubmittingFee(true)
    const ok = await onSetFee(msg.booking_request_id, amt)
    setSubmittingFee(false)
    if (ok) setFeeInput('')
  }

  return (
    <div onClick={onOpen} style={{ width: '248px', cursor: 'pointer', background: 'linear-gradient(150deg, #1d1530 0%, #100c1e 55%, #08060f 100%)', borderRadius: br, overflow: 'hidden', boxShadow: '0 8px 32px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.06)', border: '1px solid rgba(139,92,246,0.2)' }}>
      <div style={{ padding: '12px 14px 4px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '9px', color: 'rgba(255,255,255,0.25)', fontFamily: 'Inter, sans-serif', letterSpacing: '1.2px', textTransform: 'uppercase' }}>
          {isCounter ? 'Counter Offer' : 'Booking Request'}
        </span>
        {req && status && (
          <span style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', fontFamily: 'Inter, sans-serif', color: isLatest ? (STATUS_COLOR[status] ?? '#a78bfa') : 'rgba(255,255,255,0.18)' }}>
            {isLatest ? (STATUS_LABEL[status] ?? status) : 'Old'}
          </span>
        )}
      </div>
      <div style={{ margin: '8px 14px', height: '1px', background: 'rgba(255,255,255,0.06)' }} />
      <div style={{ padding: '0 14px 12px' }}>
        {ctrAmt && <div style={{ fontSize: '34px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, color: '#fff', lineHeight: 1, marginBottom: '6px' }}>{ctrAmt}</div>}
        {dateDisplay ? (
          <div style={{ fontSize: ctrAmt ? '15px' : '26px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, color: '#fff', lineHeight: 1.15, marginBottom: '6px' }}>{dateDisplay}</div>
        ) : !req ? (
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.2)', fontFamily: 'Inter, sans-serif', marginBottom: '6px' }}>Loading…</div>
        ) : null}
        {cardData.time && (
          <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.38)', fontFamily: 'Inter, sans-serif', letterSpacing: '0.2px', marginBottom: city ? '8px' : 0 }}>
            {cardData.time}{cardData.end_time ? ` – ${cardData.end_time}` : ''}
          </div>
        )}
        {city && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: 'rgba(155,111,232,0.7)', fontFamily: 'Inter, sans-serif', background: 'rgba(155,111,232,0.1)', padding: '3px 8px', borderRadius: '99px', border: '1px solid rgba(155,111,232,0.2)' }}>
            📍 {city}
          </div>
        )}
      </div>
      {actionable ? (
        <div onClick={e => e.stopPropagation()} style={{ borderTop: '1px solid rgba(255,255,255,0.07)', padding: '10px 14px 12px' }}>
          {hasFee ? (
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={() => { if (!acting) { setActing(true); onAccept(msg.booking_request_id) } }}
                disabled={acting}
                style={{ flex: 1, padding: '10px', borderRadius: '10px', border: 'none', background: '#fff', color: '#08060f', fontSize: '13px', fontWeight: 700, fontFamily: 'Inter, sans-serif', cursor: acting ? 'default' : 'pointer', opacity: acting ? 0.6 : 1 }}
              >
                Accept
              </button>
              <button
                onClick={() => { if (!acting) { setActing(true); onDecline(msg.booking_request_id) } }}
                disabled={acting}
                style={{ flex: 1, padding: '10px', borderRadius: '10px', border: '1px solid rgba(239,68,68,0.35)', background: 'none', color: '#ef4444', fontSize: '13px', fontWeight: 600, fontFamily: 'Inter, sans-serif', cursor: acting ? 'default' : 'pointer', opacity: acting ? 0.6 : 1 }}
              >
                Decline
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
              <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.35)', fontFamily: 'Inter, sans-serif' }}>Set your rate to respond</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  value={feeInput}
                  onChange={e => setFeeInput(e.target.value)}
                  onClick={e => e.stopPropagation()}
                  placeholder="$ Rate"
                  style={{ flex: 1, minWidth: 0, padding: '9px 10px', borderRadius: '9px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '13px', fontFamily: 'Inter, sans-serif', outline: 'none' }}
                />
                <button
                  onClick={submitFee}
                  disabled={!feeInput || parseFloat(feeInput) <= 0 || submittingFee}
                  style={{ padding: '9px 14px', borderRadius: '9px', border: 'none', background: (!feeInput || parseFloat(feeInput) <= 0) ? 'rgba(255,255,255,0.1)' : '#9B6FE8', color: '#fff', fontSize: '13px', fontWeight: 600, fontFamily: 'Inter, sans-serif', cursor: 'pointer', flexShrink: 0 }}
                >
                  {submittingFee ? '…' : 'Send'}
                </button>
              </div>
              <button
                onClick={() => { if (!acting) { setActing(true); onDecline(msg.booking_request_id) } }}
                disabled={acting}
                style={{ alignSelf: 'flex-end', background: 'none', border: 'none', color: 'rgba(255,255,255,0.3)', fontSize: '11px', fontFamily: 'Inter, sans-serif', cursor: acting ? 'default' : 'pointer', padding: '2px 0' }}
              >
                Decline instead
              </button>
            </div>
          )}
        </div>
      ) : (
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', padding: '8px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.18)', fontFamily: 'Inter, sans-serif', fontStyle: 'italic' }}>
            {isMine && isLatest && (status === 'pending' || status === 'countered') ? 'Awaiting response…' : 'Tap for details'}
          </span>
          <span style={{ fontSize: '14px', color: 'rgba(255,255,255,0.14)' }}>›</span>
        </div>
      )}
    </div>
  )
}

function BookingDetailModal({ msgId, messages, bookingRequests, userId, onClose, onAccept, onDecline, onCounter }: {
  msgId: string; messages: any[]; bookingRequests: Record<string, any>; userId: string
  onClose: () => void; onAccept: (id: string) => void; onDecline: (id: string) => void; onCounter: (id: string) => void
}) {
  const msg = messages.find((m: any) => m.id === msgId)
  if (!msg) return null
  let data: any = {}
  try { data = typeof msg.content === 'string' ? JSON.parse(msg.content) : (msg.content ?? {}) } catch {}
  const req = msg.booking_request_id ? bookingRequests[msg.booking_request_id] : null
  const sibIds = msg.booking_request_id ? messages.filter((m: any) => m.booking_request_id === msg.booking_request_id).map((m: any) => m.id) : []
  const isLatest = req ? sibIds[sibIds.length - 1] === msgId : false
  const isMine = msg.sender_id === userId
  const status: string = req?.status ?? ''
  const actionable = req && isLatest && (status === 'pending' || status === 'countered') && !isMine
  const mt = msg.message_type
  const isCounter = mt === 'booking_counter'
  const ctrAmt = isCounter && data.amount && parseFloat(data.amount) > 0 ? `$${parseFloat(data.amount).toFixed(0)}` : null
  const city = data.location || req?.location || null
  const notes = data.notes || null
  let dateDisplay = ''
  if (data.date) {
    try { const d = new Date(data.date + 'T00:00:00'); dateDisplay = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) } catch { dateDisplay = data.date }
  }
  const STATUS_LABEL: Record<string, string> = { pending: 'Pending', countered: 'Counter', declined: 'Declined', accepted: 'Accepted', paid: 'Paid', confirmed: 'Confirmed' }
  const STATUS_COLOR: Record<string, string> = { pending: '#a78bfa', countered: '#f59e0b', declined: '#ef4444', accepted: '#34d399', paid: '#34d399', confirmed: '#34d399' }
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 650, background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '320px', background: 'linear-gradient(150deg, #1d1530 0%, #100c1e 55%, #08060f 100%)', borderRadius: '24px', overflow: 'hidden', boxShadow: '0 24px 64px rgba(0,0,0,0.85)', border: '1px solid rgba(139,92,246,0.22)' }}>
        <div style={{ padding: '18px 18px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '9px', color: 'rgba(255,255,255,0.25)', fontFamily: 'Inter, sans-serif', letterSpacing: '1.2px', textTransform: 'uppercase' }}>
            {isCounter ? 'Counter Offer' : 'Booking Request'}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {req && status && (
              <span style={{ fontSize: '9px', fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', fontFamily: 'Inter, sans-serif', color: isLatest ? (STATUS_COLOR[status] ?? '#a78bfa') : 'rgba(255,255,255,0.18)' }}>
                {isLatest ? (STATUS_LABEL[status] ?? status) : 'Old'}
              </span>
            )}
            <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.06)', border: 'none', borderRadius: '50%', width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.4)', fontSize: '18px', cursor: 'pointer', lineHeight: 1, padding: 0, flexShrink: 0 }}>×</button>
          </div>
        </div>
        <div style={{ margin: '12px 18px 0', height: '1px', background: 'rgba(255,255,255,0.06)' }} />
        <div style={{ padding: '14px 18px 18px' }}>
          {ctrAmt && <div style={{ fontSize: '42px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, color: '#fff', lineHeight: 1, marginBottom: '10px' }}>{ctrAmt}</div>}
          {dateDisplay && <div style={{ fontSize: '22px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, color: '#fff', lineHeight: 1.25, marginBottom: '8px' }}>{dateDisplay}</div>}
          {data.time && (
            <div style={{ fontSize: '15px', color: 'rgba(255,255,255,0.45)', fontFamily: 'Inter, sans-serif', marginBottom: '12px' }}>
              {data.time}{data.end_time ? ` – ${data.end_time}` : ''}
            </div>
          )}
          {city && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
              <span style={{ fontSize: '14px' }}>📍</span>
              <span style={{ fontSize: '14px', color: 'rgba(255,255,255,0.55)', fontFamily: 'Inter, sans-serif' }}>{city}</span>
            </div>
          )}
          {notes && (
            <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)', padding: '12px 14px' }}>
              <div style={{ fontSize: '9px', letterSpacing: '0.8px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.18)', fontFamily: 'Inter, sans-serif', marginBottom: '6px' }}>Notes</div>
              <div style={{ fontSize: '14px', color: 'rgba(255,255,255,0.5)', fontFamily: 'Inter, sans-serif', fontStyle: 'italic', lineHeight: 1.55 }}>{notes}</div>
            </div>
          )}
          {isMine && isLatest && (status === 'pending' || status === 'countered') && (
            <div style={{ marginTop: '14px', fontSize: '12px', color: 'rgba(255,255,255,0.16)', fontFamily: 'Inter, sans-serif', fontStyle: 'italic', textAlign: 'center' }}>Awaiting response…</div>
          )}
        </div>
        {actionable && (() => {
          const hasFee = parseFloat(String(req?.amount ?? 0)) > 0
          return (
            <>
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)', padding: '12px 16px 4px' }}>
                <button
                  onClick={() => { if (hasFee) { onAccept(msg.booking_request_id); onClose() } }}
                  disabled={!hasFee}
                  style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: hasFee ? '#fff' : 'rgba(255,255,255,0.12)', color: hasFee ? '#08060f' : 'rgba(255,255,255,0.3)', fontSize: '15px', fontWeight: 700, fontFamily: 'Inter, sans-serif', cursor: hasFee ? 'pointer' : 'not-allowed', letterSpacing: '0.1px' }}
                >
                  Accept
                </button>
                {!hasFee && (
                  <p style={{ margin: '8px 2px 0', fontSize: '11px', color: 'rgba(255,255,255,0.3)', fontFamily: 'Inter, sans-serif', textAlign: 'center' }}>
                    No fee has been set yet — set one below before accepting.
                  </p>
                )}
              </div>
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex' }}>
                <button onClick={() => { onDecline(msg.booking_request_id); onClose() }} style={{ flex: 1, padding: '14px 8px', background: 'none', border: 'none', borderRight: '1px solid rgba(255,255,255,0.05)', color: '#ef4444', fontSize: '13px', fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}>Decline</button>
                <button onClick={() => { onCounter(msg.booking_request_id); onClose() }} style={{ flex: 1, padding: '14px 8px', background: 'none', border: 'none', color: hasFee ? 'rgba(255,255,255,0.35)' : '#9B6FE8', fontSize: '13px', fontWeight: hasFee ? 400 : 600, fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}>{hasFee ? 'Counter Offer' : 'Set Collab Fee'}</button>
              </div>
            </>
          )
        })()}
      </div>
    </div>
  )
}

function CollabFeeCard({ msg, req, userId, paying, onPay }: { msg: any; req: any | null; userId: string; paying: boolean; onPay: () => void }) {
  // req resolves from a separate query fired after the message list loads — show a
  // placeholder instead of nothing while it's in flight, so this card is never blank.
  if (!req) return (
    <div style={{ maxWidth: '320px', margin: '4px auto', background: 'var(--card)', border: '1px solid rgba(155,111,232,0.3)', borderRadius: '16px', padding: '16px', textAlign: 'center' }}>
      <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>Loading collab fee…</span>
    </div>
  )
  const status: string = req.status
  const subtotal = parseFloat(String(req.amount))
  const fee = Math.round(subtotal * PLATFORM_FEE_RATE * 100) / 100
  const total = subtotal + fee
  const canPay = userId === req.booker_id && status === 'accepted'
  return (
    <div style={{ maxWidth: '320px', margin: '4px auto', background: 'var(--card)', border: '1px solid rgba(155,111,232,0.3)', borderRadius: '16px', overflow: 'hidden' }}>
      <div style={{ background: 'rgba(155,111,232,0.1)', borderBottom: '1px solid rgba(155,111,232,0.18)', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: 'var(--text)' }}>Collab Fee</span>
        {(status === 'paid' || status === 'confirmed') && <span style={{ fontSize: '10px', fontWeight: 500, fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.6px', color: '#0d9488', background: 'rgba(13,148,136,0.1)', padding: '2px 7px', borderRadius: '99px' }}>Paid</span>}
      </div>
      <div style={{ padding: '12px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '7px' }}><span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>Subtotal</span><span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>${subtotal.toFixed(2)}</span></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '10px', marginBottom: '10px', borderBottom: '1px solid var(--border)' }}><span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>Platform fee</span><span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>${fee.toFixed(2)}</span></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: canPay ? '12px' : '0' }}><span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>Total</span><span style={{ fontSize: '20px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, color: 'var(--text)' }}>${total.toFixed(2)}</span></div>
        {canPay && <button onClick={onPay} disabled={paying} style={{ width: '100%', padding: '11px', borderRadius: '10px', border: 'none', background: paying ? 'var(--border)' : '#7C3AED', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: paying ? 'not-allowed' : 'pointer', fontFamily: 'Inter, sans-serif', opacity: paying ? 0.6 : 1 }}>{paying ? 'Redirecting…' : `Pay $${total.toFixed(2)}`}</button>}
      </div>
    </div>
  )
}

function ConfirmedCard({ req }: { req: any | null }) {
  return (
    <div style={{ maxWidth: '320px', margin: '4px auto', background: 'var(--card)', border: '1px solid rgba(13,148,136,0.3)', borderRadius: '16px', overflow: 'hidden' }}>
      <div style={{ background: 'rgba(13,148,136,0.1)', borderBottom: '1px solid rgba(13,148,136,0.15)', padding: '10px 14px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: 'var(--text)' }}>Booking Confirmed</span>
      </div>
      <div style={{ padding: '12px 14px' }}>
        <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.5 }}>Payment received.{req?.date ? ` See you on ${req.date}.` : ' The booking is confirmed.'}</div>
      </div>
    </div>
  )
}

function DeclinedCard() {
  return (
    <div style={{ maxWidth: '320px', margin: '4px auto', background: 'var(--card)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '16px', overflow: 'hidden' }}>
      <div style={{ background: 'rgba(239,68,68,0.07)', borderBottom: '1px solid rgba(239,68,68,0.15)', padding: '10px 14px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '15px', color: 'var(--text)' }}>Booking Declined</span>
      </div>
      <div style={{ padding: '12px 14px' }}>
        <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>This booking request was declined.</span>
      </div>
    </div>
  )
}

interface RosterCreator {
  creator_id: string
  display_name: string | null
  avatar_url: string | null
  storyState: StoryState
}

function formatMsgTime(iso: string): string {
  const d = new Date(iso)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diffDays = Math.round((todayDay.getTime() - msgDay.getTime()) / 86400000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return d.toLocaleDateString('en-US', { weekday: 'long' })
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const STORY_ORDER: Record<StoryState, number> = { unviewed: 0, none: 1, viewed: 2 }
const GHOST = '#9B6FE8'
const THREE_WEEKS_MS = 21 * 24 * 60 * 60 * 1000

function MessagesPage() {
  const { user, profile, loading } = useAuth()
  const { status: readinessStatus } = useReadiness()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [conversations, setConversations] = useState<any[]>([])
  const [selectedConv, setSelectedConv] = useState<any>(null)
  // On a cold return from Stripe, checkout-return settlement can finish before
  // selectedConv is set (it depends only on the user resolving, while selectedConv
  // waits on the conversation list to load) — the realtime channel for the
  // conversation isn't subscribed yet either at that point, and realtime never
  // backfills events it missed. Both the settlement callback and the conversation
  // selection can therefore each fire "too early" relative to the other, and
  // neither alone guarantees a refetch after settlement actually lands. This flag
  // makes whichever one finishes last trigger the final refresh.
  const pendingSettlementRefreshRef = useRef(false)
  const [messages, setMessages] = useState<any[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [ghostMode, setGhostMode] = useState(false)
  const [ghostChannel, setGhostChannel] = useState<ChannelHandle | null>(null)
  const ghostHandleRef = useRef<ChannelHandle | null>(null)
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list')
  const [showTyping, setShowTyping] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const [readConvIds, setReadConvIds] = useState<Set<string>>(new Set())
  const [showArchive, setShowArchive] = useState(false)

  const [rosterCreators, setRosterCreators] = useState<RosterCreator[]>([])
  const rosterCreatorIdsRef = useRef(new Set<string>())
  const [loadingStories, setLoadingStories] = useState(true)
  const [viewedInSession, setViewedInSession] = useState<Set<string>>(new Set())
  const [creatorStories, setCreatorStories] = useState<Record<string, Story[]>>({})
  const [storyViewerData, setStoryViewerData] = useState<{ stories: Story[]; name: string; avatar: string | null; creatorId: string } | null>(null)

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  const [toast, setToast] = useState<string | null>(null)

  const [swipedConvId, setSwipedConvId] = useState<string | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const touchStartXRef = useRef<number>(0)
  const touchSwipingIdRef = useRef<string | null>(null)

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  const [bookingRequests, setBookingRequests] = useState<Record<string, any>>({})
  const [bookingDetailId, setBookingDetailId] = useState<string | null>(null)
  const [showCounterModal, setShowCounterModal] = useState<string | null>(null)
  const counterSheetDrag = useSheetDrag(() => setShowCounterModal(null))
  const [counterAmount, setCounterAmount] = useState('')
  const [counterDate, setCounterDate] = useState('')
  const [counterTime, setCounterTime] = useState('')
  const [submittingCounter, setSubmittingCounter] = useState(false)
  const [payingRequestId, setPayingRequestId] = useState<string | null>(null)

  const showToastMsg = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2500)
  }

  const handleDeleteConversation = async (convId: string) => {
    setDeleteConfirmId(null)
    setSwipedConvId(null)
    await supabase.from('messages').delete().eq('conversation_id', convId)
    await supabase.from('conversations').delete().eq('id', convId)
    setConversations(prev => prev.filter((c: any) => c.id !== convId))
    try {
      const raw = localStorage.getItem('cx_chat_cache')
      if (raw) {
        const cache = JSON.parse(raw)
        if (Array.isArray(cache.conversations)) {
          cache.conversations = cache.conversations.filter((c: any) => c.id !== convId)
          localStorage.setItem('cx_chat_cache', JSON.stringify(cache))
        }
      }
    } catch {}
    if (selectedConv?.id === convId) { setSelectedConv(null); setMobileView('list') }
  }

  const chatConvsKey = user?.id ? `cx_chat_convs_${user.id}` : 'cx_chat_convs_anon'
  const { data: convsCache, status: convsStatus, reload: reloadConvs } = usePageData<any[]>(chatConvsKey, async () => {
    if (!user) notReady()
    const { data: convData, error: convErr } = await qt(supabase
      .from('conversations')
      .select('*')
      .or(`participant_1.eq.${user.id},participant_2.eq.${user.id}`)
      .order('created_at', { ascending: false }), 'chat.convs')
    if (convErr || !convData) throw new Error(convErr?.message ?? 'fetch-failed')
    // A conversation with participant_1 === participant_2 (a legacy bad row, now
    // blocked at insert time) would otherwise resolve "the other person" as yourself.
    const validConvs = convData.filter((conv: any) => conv.participant_1 !== conv.participant_2)
    const enriched = await Promise.all(validConvs.map(async (conv) => {
      const otherId = conv.participant_1 === user.id ? conv.participant_2 : conv.participant_1
      const { data: p } = await qt(supabase
        .from('profiles').select('id, display_name, user_type, avatar_url').eq('id', otherId).single(), 'chat.profile')
      return { ...conv, otherProfile: p }
    }))
    // Batch-fetch last message per conversation in one query
    const convIds = enriched.map((c: any) => c.id)
    const { data: lastMsgsRaw } = convIds.length > 0
      ? await supabase.from('messages').select('conversation_id, sender_id, content, message_type, created_at')
          .in('conversation_id', convIds).order('created_at', { ascending: false })
      : { data: [] }
    const lastMsgMap = new Map<string, any>()
    for (const msg of lastMsgsRaw ?? []) {
      if (!lastMsgMap.has((msg as any).conversation_id)) lastMsgMap.set((msg as any).conversation_id, msg)
    }
    return enriched
      .map((c: any) => ({ ...c, lastMsg: lastMsgMap.get(c.id) ?? null }))
      .sort((a: any, b: any) => {
        const ta = new Date(a.lastMsg?.created_at ?? a.created_at).getTime()
        const tb = new Date(b.lastMsg?.created_at ?? b.created_at).getTime()
        return tb - ta
      })
  }, [user?.id])

  useEffect(() => {
    if (convsCache) {
      setConversations(convsCache)
      const convId = searchParams.get('conv')
      if (convId) { const match = convsCache.find((c: any) => c.id === convId); if (match) openConversation(match) }
    }
  }, [convsCache])

  const loadingConvs = convsStatus === 'loading' && conversations.length === 0

  const chatRosterKey = user?.id ? `cx_chat_roster_${user.id}` : 'cx_chat_roster_anon'
  const { data: rosterCache, reload: reloadRoster } = usePageData<RosterCreator[]>(chatRosterKey, async () => {
    if (!user) notReady()
    return fetchRosterStoriesData()
  }, [user?.id])

  useEffect(() => {
    if (rosterCache) { setRosterCreators(rosterCache); setLoadingStories(false) }
  }, [rosterCache])

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    const handlePopState = () => { if (!document.referrer) router.replace('/discover') }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [router])

  useEffect(() => {
    if (!user) return
    const handle = createManagedChannel('new-conversations', (ch) => {
      ch.on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'conversations',
        filter: `participant_1=eq.${user.id}`,
      }, () => { reloadConvs() })
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'conversations',
        filter: `participant_2=eq.${user.id}`,
      }, () => { reloadConvs() })
      .subscribe()
    })
    return () => handle.unregister()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!selectedConv || ghostMode) return
    fetchMessages(selectedConv.id)
    if (pendingSettlementRefreshRef.current) {
      pendingSettlementRefreshRef.current = false
      // The fetch above may have raced a still-in-flight settlement — one more
      // pass a beat later catches the case where it landed in between.
      setTimeout(() => fetchMessages(selectedConv.id), 1500)
    }
    const handle = createManagedChannel(`messages:${selectedConv.id}`, (ch) => {
      ch.on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'messages',
        filter: `conversation_id=eq.${selectedConv.id}`,
      }, (payload: any) => {
        const incoming = normalizeMsg(payload.new)
        setMessages(prev => {
          const idx = prev.findIndex((m: any) => m.id === incoming.id)
          if (idx === -1) return [...prev, incoming]
          const existing = prev[idx]
          if (!existing.booking_request_id && incoming.booking_request_id) {
            const next = [...prev]; next[idx] = incoming; return next
          }
          return prev
        })
        if (incoming.booking_request_id) loadBookingRequests([incoming])
      }).subscribe()
    })
    return () => handle.unregister()
  }, [selectedConv, ghostMode])

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 100)
    } else {
      setSearchQuery('')
    }
  }, [searchOpen])

  useEffect(() => {
    rosterCreatorIdsRef.current = new Set(rosterCreators.map(rc => rc.creator_id))
  }, [rosterCreators])

  useEffect(() => {
    if (!user) return
    const handle = createManagedChannel('roster-stories', (ch) => {
      ch.on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'stories',
      }, (payload: any) => {
        const newStory = payload.new as any
        if (rosterCreatorIdsRef.current.has(newStory.creator_id)) {
          setCreatorStories(prev => ({
            ...prev,
            [newStory.creator_id]: [...(prev[newStory.creator_id] ?? []), newStory],
          }))
        }
      }).subscribe()
    })
    return () => handle.unregister()
  }, [user?.id])

  const fetchRosterStoriesData = async (): Promise<RosterCreator[] | null> => {
    if (!user) return null
    try {
      const { data: rosterRaw } = await qt(supabase
        .from('roster')
        .select('creator_id, creator:profiles!creator_id(id, display_name, avatar_url)')
        .eq('fan_id', user.id)
        .in('status', ['trial', 'subscribed']), 'chat.roster')
      const rosterData = rosterRaw as any[] | null
      if (!rosterData || rosterData.length === 0) return []
      const creatorIds = rosterData.map((r: any) => r.creator_id)
      const now = new Date().toISOString()
      const { data: storiesRaw } = await qt((supabase as any)
        .from('stories')
        .select('id, creator_id, media_url, media_type, caption, created_at, expires_at')
        .in('creator_id', creatorIds)
        .gt('expires_at', now)
        .eq('is_archived', false), 'chat.stories') as any
      type StoryRow = Story & { creator_id: string }
      const storiesData = storiesRaw as StoryRow[] | null
      const storyIds = storiesData?.map((s: StoryRow) => s.id) ?? []
      let viewedStoryIds = new Set<string>()
      if (storyIds.length > 0) {
        const { data: viewsRaw } = await qt((supabase as any)
          .from('story_views').select('story_id').eq('viewer_id', user.id).in('story_id', storyIds), 'chat.story-views') as any
        viewedStoryIds = new Set((viewsRaw as { story_id: string }[] | null)?.map(v => v.story_id) ?? [])
      }
      const creatorStoriesMap: Record<string, Story[]> = {}
      for (const s of storiesData ?? []) {
        const { creator_id: cid, ...storyFields } = s
        if (!creatorStoriesMap[cid]) creatorStoriesMap[cid] = []
        creatorStoriesMap[cid].push(storyFields as Story)
      }
      setCreatorStories(creatorStoriesMap)
      const creators: RosterCreator[] = rosterData.map((r: any) => {
        const cProf = r.creator as any
        const myStoryIds: string[] = (creatorStoriesMap[r.creator_id] ?? []).map((s: Story) => s.id)
        let storyState: StoryState = 'none'
        if (myStoryIds.length > 0) storyState = myStoryIds.every(id => viewedStoryIds.has(id)) ? 'viewed' : 'unviewed'
        return { creator_id: r.creator_id, display_name: cProf?.display_name ?? null, avatar_url: cProf?.avatar_url ?? null, storyState }
      })
      creators.sort((a, b) => STORY_ORDER[a.storyState] - STORY_ORDER[b.storyState])
      return creators
    } catch { return null }
  }

  const getEffectiveState = (rc: RosterCreator): StoryState => {
    if (rc.storyState === 'unviewed' && viewedInSession.has(rc.creator_id)) return 'viewed'
    return rc.storyState
  }

  const openConversation = (conv: any) => {
    setSelectedConv(conv)
    setMobileView('chat')
  }

  const findOrCreateConversation = async (creatorId: string, allConvs: any[]) => {
    if (!user) return
    const existing = allConvs.find(c => c.participant_1 === creatorId || c.participant_2 === creatorId)
    if (existing) { openConversation(existing); return }
    // DB pre-check with both orderings before inserting — prevents duplicate rows
    // when allConvs was stale or the other user created the conversation first
    const { data: newConv } = await getOrCreateConversation(creatorId)
    if (newConv) {
      const { data: otherProfile } = await supabase
        .from('profiles').select('id, display_name, user_type, avatar_url').eq('id', creatorId).single()
      const enriched = { ...newConv, otherProfile }
      setConversations(prev => [enriched, ...prev])
      openConversation(enriched)
    }
  }

  const loadBookingRequests = async (msgs: any[]) => {
    const ids = [...new Set(msgs.filter((m: any) => m.booking_request_id).map((m: any) => m.booking_request_id))] as string[]
    if (!ids.length) return
    const { data } = await supabase.from('booking_requests').select('*').in('id', ids)
    if (data) {
      const map: Record<string, any> = {}
      data.forEach((r: any) => { map[r.id] = r })
      setBookingRequests(prev => ({ ...prev, ...map }))
    }
  }

  const fetchMessages = async (convId: string) => {
    try {
      const { data, error } = await qt(supabase
        .from('messages').select('*').eq('conversation_id', convId).order('created_at', { ascending: true }), 5000, 'chat.messages')
      if (error) { showToastMsg('Messages could not refresh'); return }
      if (data) {
        const normalized = data.map(normalizeMsg)
        setMessages(normalized)
        loadBookingRequests(normalized)
      }
    } catch { showToastMsg('Messages could not refresh') }
  }

  useResumeRefresh(async () => {
    reloadConvs()
    reloadRoster()
    if (selectedConv && !ghostMode) await fetchMessages(selectedConv.id)
  })

  useBookingCheckoutReturn(
    user?.id,
    () => {
      if (selectedConv) fetchMessages(selectedConv.id)
      else pendingSettlementRefreshRef.current = true
    },
    showToastMsg,
  )

  useEffect(() => {
    const creatorId = searchParams.get('creator')
    if (creatorId && conversations.length > 0) {
      findOrCreateConversation(creatorId, conversations)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations.length > 0 ? searchParams.get('creator') : null])

  const displayConversations = useMemo(() => {
    if (!searchQuery) return conversations
    const q = searchQuery.toLowerCase()
    return conversations.filter((c: any) => c.otherProfile?.display_name?.toLowerCase().includes(q))
  }, [conversations, searchQuery])

  const isUnread = (conv: any) =>
    conv.lastMsg?.sender_id &&
    conv.lastMsg.sender_id !== user?.id &&
    !readConvIds.has(conv.id)

  const activeConvs = displayConversations.filter((c: any) => {
    const lastAt = new Date(c.lastMsg?.created_at ?? c.created_at).getTime()
    return Date.now() - lastAt < THREE_WEEKS_MS
  })
  const archivedConvs = displayConversations.filter((c: any) => {
    const lastAt = new Date(c.lastMsg?.created_at ?? c.created_at).getTime()
    return Date.now() - lastAt >= THREE_WEEKS_MS
  })

  const startGhostSession = useCallback(() => {
    if (!selectedConv || !user) return
    setMessages([])
    setGhostMode(true)
    const handle = createManagedChannel(`ghost:${selectedConv.id}`,
      (ch) => {
        ch.on('broadcast', { event: 'ghost_message' }, ({ payload }: any) => {
          setMessages(prev => [...prev, { id: payload.id, sender_id: payload.sender_id, content: payload.content, is_ghost: true, created_at: payload.created_at }])
        })
        ch.on('broadcast', { event: 'ghost_end' }, () => {
          setMessages([]); setGhostMode(false)
          ghostHandleRef.current?.unregister()
          ghostHandleRef.current = null
          setGhostChannel(null)
        })
        ch.subscribe()
      },
      { config: { broadcast: { self: false } } },
    )
    ghostHandleRef.current = handle
    setGhostChannel(handle)
  }, [selectedConv, user])

  const endGhostSession = useCallback(async () => {
    if (!ghostChannel) return
    await ghostChannel.send({ type: 'broadcast', event: 'ghost_end', payload: {} })
    ghostChannel.unregister()
    ghostHandleRef.current = null
    setGhostChannel(null); setGhostMode(false); setMessages([])
  }, [ghostChannel])

  const sendMessage = async () => {
    if (!newMessage.trim() || !selectedConv || !user) return
    const content = newMessage.trim()

    if (ghostMode && ghostChannel) {
      setNewMessage('')
      const payload = { id: `ghost-${Date.now()}`, sender_id: user.id, content, created_at: new Date().toISOString() }
      setMessages(prev => [...prev, { ...payload, is_ghost: true }])
      await ghostChannel.send({ type: 'broadcast', event: 'ghost_message', payload })
      return
    }

    // No phantom bubble — append only on confirmed DB insert
    let data: any = null
    let sendErr: any = null
    try {
      const result = await qt(sendChatMessage(selectedConv.id, content), 10000, 'chat.send')
      data = result.data
      sendErr = result.error
    } catch (error) { sendErr = error }
    if (data) {
      setNewMessage('')
      setMessages(prev => [...prev, data])
      authenticatedPost('/api/notify/message', { messageId: data.id }).catch(() => {})
    } else if (sendErr) {
      // Text stays in input so the user can retry without retyping
      showToastMsg('Message failed to send — tap to retry')
    }
  }

  const handleAccept = async (requestId: string) => {
    if (!user || !selectedConv) return
    const req = bookingRequests[requestId]
    if (!req) return
    const { data, error } = await (supabase as any).rpc('transition_booking_request', { p_request_id: requestId, p_action: 'accept' })
    if (error) return
    setBookingRequests(prev => ({ ...prev, [requestId]: data }))
    authenticatedPost('/api/notify/booking', { type: 'accepted', bookingId: requestId }).catch(() => {})
  }

  const handleDecline = async (requestId: string) => {
    if (!user || !selectedConv) return
    const req = bookingRequests[requestId]
    if (!req) return
    const { data, error } = await (supabase as any).rpc('transition_booking_request', { p_request_id: requestId, p_action: 'decline' })
    if (error) return
    setBookingRequests(prev => ({ ...prev, [requestId]: data }))
    authenticatedPost('/api/notify/booking', { type: 'declined', bookingId: requestId }).catch(() => {})
  }

  // Rate input now lives directly on BookingCard (no sheet, no extra tap) — this
  // is a standalone handler so it doesn't share state with the sheet-based
  // handleCounter below (kept for the modal's date/time-changing counter flow).
  const handleSetFeeInline = async (requestId: string, amount: number): Promise<boolean> => {
    if (!user || !selectedConv) return false
    const req = bookingRequests[requestId]
    if (!req) return false
    const { data, error } = await (supabase as any).rpc('transition_booking_request', { p_request_id: requestId, p_action: 'counter', p_amount: amount })
    if (error) return false
    setBookingRequests(prev => ({ ...prev, [requestId]: data }))
    authenticatedPost('/api/notify/booking', { type: 'countered', bookingId: requestId }).catch(() => {})
    return true
  }

  const handleCounter = async (requestId: string) => {
    if (!user || !selectedConv || !counterAmount || parseFloat(counterAmount) <= 0 || submittingCounter) return
    const req = bookingRequests[requestId]
    if (!req) return
    setSubmittingCounter(true)
    const newAmount = parseFloat(counterAmount)
    const { data, error } = await (supabase as any).rpc('transition_booking_request', { p_request_id: requestId, p_action: 'counter', p_amount: newAmount, p_date: counterDate || null, p_time: counterTime || null })
    if (error) { setSubmittingCounter(false); return }
    setBookingRequests(prev => ({ ...prev, [requestId]: data }))
    authenticatedPost('/api/notify/booking', { type: 'countered', bookingId: requestId }).catch(() => {})
    setSubmittingCounter(false); setShowCounterModal(null); setCounterAmount(''); setCounterDate(''); setCounterTime('')
  }

  const handlePayBooking = async (requestId: string) => {
    if (!user || payingRequestId) return
    const req = bookingRequests[requestId]
    if (!req) return
    setPayingRequestId(requestId)
    try {
      const { startCheckout } = await import('@/lib/checkout')
      const subtotal = parseFloat(String(req.amount))
      const fee = Math.round(subtotal * PLATFORM_FEE_RATE * 100) / 100
      const total = subtotal + fee
      await startCheckout({ type: 'booking', referenceId: requestId, amountCents: Math.round(total * 100), description: `Collab booking — $${subtotal.toFixed(2)}`, returnPath: `/chat?conv=${selectedConv?.id}`, userId: user.id })
    } catch { setPayingRequestId(null) }
  }

  const retryMessage = async (msg: any) => {
    if (!selectedConv || !user) return
    setMessages(prev => prev.map((m: any) => m.id === msg.id ? { ...m, failed: false } : m))
    const { data, error: sendErr } = await sendChatMessage(selectedConv.id, msg.content)
    if (data) setMessages(prev => prev.map((m: any) => m.id === msg.id ? data : m))
    else if (sendErr) setMessages(prev => prev.map((m: any) => m.id === msg.id ? { ...m, failed: true } : m))
  }

  const handleStoryReplyTap = async (msg: any) => {
    const storyId = msg.payload?.story_id
    const reelId = msg.payload?.reel_id
    const creatorId = selectedConv?.participant_1 === user?.id
      ? selectedConv?.participant_2
      : selectedConv?.participant_1
    if (reelId) { router.push('/feed'); return }
    if (!storyId || !creatorId) { if (creatorId) router.push(`/profile/${creatorId}`); return }
    const { data: story } = await supabase
      .from('stories')
      .select('id, media_url, media_type, caption, created_at, expires_at')
      .eq('id', storyId)
      .maybeSingle()
    if (story && new Date((story as any).expires_at) > new Date()) {
      setStoryViewerData({
        stories: [story as Story],
        name: selectedConv?.otherProfile?.display_name ?? '?',
        avatar: selectedConv?.otherProfile?.avatar_url ?? null,
        creatorId,
      })
    } else {
      router.push(`/profile/${creatorId}`)
    }
  }

  const selectConversation = (conv: any) => {
    if (ghostMode) endGhostSession()
    setSelectedConv(conv)
    setMessages([])
    setGhostMode(false)
    setMobileView('chat')
    setShowTyping(true)
    setTimeout(() => setShowTyping(false), 2200)
    setReadConvIds(prev => new Set([...prev, conv.id]))
  }

  const backToList = () => {
    if (ghostMode) endGhostSession()
    setMobileView('list')
  }

  if (loading) return <ChatSkeleton />

  const searchBarHeight = 53
  const topBarH = 48
  const storyRowH = 100
  const fixedH = topBarH + storyRowH
  const contentPaddingTop = searchOpen ? fixedH + searchBarHeight : fixedH

  return (
    <div style={{ minHeight: '100%', background: 'var(--bg)', position: 'relative' }}>

      {/* Fixed top bar */}
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50,
        height: `${topBarH}px`, background: 'var(--bg)', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', paddingLeft: '20px',
      }}>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>
          Chat
        </span>
      </div>

      {/* Fixed story circles row */}
      <div
        className="story-row"
        style={{
          position: 'fixed', top: `${topBarH}px`, left: 0, right: 0, zIndex: 49,
          height: `${storyRowH}px`, background: 'var(--bg)', borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center',
          overflowX: 'auto', overflowY: 'hidden',
          paddingLeft: '8px', paddingRight: '8px',
        }}
      >
        {loadingStories ? (
          [...Array(4)].map((_, i) => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', padding: '0 8px', flexShrink: 0 }}>
              <div className="skeleton" style={{ width: '70px', height: '70px', borderRadius: '50%' }} />
              <div className="skeleton" style={{ width: '46px', height: '10px', borderRadius: '4px' }} />
            </div>
          ))
        ) : rosterCreators.length === 0 ? (
          <div style={{ paddingLeft: '8px', display: 'flex', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
              Add creators to your roster to see stories
            </span>
          </div>
        ) : (
          rosterCreators.map(rc => {
            const effectiveState = getEffectiveState(rc)
            const hasStories = rc.storyState !== 'none'
            const isViewed = effectiveState === 'viewed'
            return (
              <button
                key={rc.creator_id}
                onClick={() => {
                  if (hasStories) {
                    const stories = creatorStories[rc.creator_id] ?? []
                    if (stories.length > 0) {
                      setStoryViewerData({ stories, name: rc.display_name ?? '?', avatar: rc.avatar_url, creatorId: rc.creator_id })
                    }
                  } else {
                    router.push(`/profile/${rc.creator_id}`)
                  }
                }}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px',
                  background: 'none', border: 'none', cursor: 'pointer', padding: '0 8px',
                  opacity: isViewed ? 0.45 : 1, flexShrink: 0,
                }}
              >
                <div style={{
                  width: '70px', height: '70px', borderRadius: '50%',
                  padding: hasStories ? '3px' : '0',
                  background: hasStories
                    ? (isViewed ? '#9CA3AF' : 'linear-gradient(135deg, #9B5CF6, #C084FC)')
                    : 'transparent',
                  border: !hasStories ? '1px solid var(--border)' : 'none',
                  boxSizing: 'border-box', flexShrink: 0,
                }}>
                  <div style={{
                    width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden',
                    background: 'var(--card)',
                    border: hasStories ? '2px solid var(--bg)' : 'none',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxSizing: 'border-box',
                  }}>
                    {rc.avatar_url ? (
                      <img src={rc.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '22px', fontWeight: 300, color: 'var(--text-muted)' }}>
                        {rc.display_name?.[0]?.toUpperCase() ?? '?'}
                      </span>
                    )}
                  </div>
                </div>
                <span style={{
                  fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif',
                  maxWidth: '70px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {rc.display_name ?? '?'}
                </span>
              </button>
            )
          })
        )}
      </div>

      {/* Fixed search bar */}
      {searchOpen && (
        <div style={{
          position: 'fixed', top: `${fixedH}px`, left: 0, right: 0, zIndex: 48,
          background: 'var(--bg)', borderBottom: '1px solid var(--border)',
          padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '8px',
        }}>
          <div style={{
            flex: 1, display: 'flex', alignItems: 'center', gap: '8px',
            background: 'var(--card)', border: '1px solid var(--border)',
            borderRadius: '10px', padding: '8px 12px',
          }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: 'var(--text)', fontSize: '14px', fontFamily: 'Inter, sans-serif' }}
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 0, display: 'flex', alignItems: 'center' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
              </button>
            )}
          </div>
          <button
            onClick={() => setSearchOpen(false)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Inter, sans-serif', padding: '4px', flexShrink: 0 }}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Scrollable content */}
      <div style={{ paddingTop: `${contentPaddingTop}px`, paddingBottom: 'calc(var(--bottom-nav-h, 80px) + 20px)' }}>


        {user && <PushNudge userId={user.id} copy="Never miss a message — turn on notifications" />}

        {/* Conversations list */}
        {loadingConvs || (readinessStatus !== 'ready' && conversations.length === 0) ? (
          <div style={{ padding: '8px 0' }}>
            {[...Array(5)].map((_, i) => (
              <div key={i} style={{ display: 'flex', gap: '14px', alignItems: 'center', padding: '12px 20px', borderBottom: '1px solid var(--border)' }}>
                <div className="skeleton" style={{ width: '48px', height: '48px', borderRadius: '50%', flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div className="skeleton" style={{ height: '13px', width: '55%', marginBottom: '7px', borderRadius: '4px' }} />
                  <div className="skeleton" style={{ height: '11px', width: '35%', borderRadius: '4px' }} />
                </div>
              </div>
            ))}
          </div>
        ) : convsStatus === 'error' && conversations.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 24px' }}>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Something went wrong</p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginBottom: '24px' }}>Check your connection and try again</p>
            <button onClick={reloadConvs} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', fontFamily: 'Inter, sans-serif', fontWeight: 500, cursor: 'pointer' }}>Retry</button>
          </div>
        ) : displayConversations.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 24px' }}>
            {searchQuery ? (
              <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>
                No results for &ldquo;{searchQuery}&rdquo;
              </p>
            ) : conversations.length === 0 ? (
              <>
                <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>No messages yet</p>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginBottom: '24px' }}>
                  {isCreator ? 'Conversations appear here once fans message you' : 'Add creators to your Roster to start chatting'}
                </p>
                {!isCreator && (
                  <button onClick={() => router.push('/discover')} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '10px', padding: '12px 24px', fontSize: '13px', fontFamily: 'Inter, sans-serif', fontWeight: 500, cursor: 'pointer' }}>
                    Discover Creators
                  </button>
                )}
              </>
            ) : (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
                No conversations match your search
              </p>
            )}
          </div>
        ) : (
          <>
            {activeConvs.map(conv => {
              const other = conv.otherProfile
              const unread = isUnread(conv)
              const isSwiped = swipedConvId === conv.id
              const lastContent = humanizeMessagePreview(conv.lastMsg)
              return (
                <div key={conv.id} style={{ position: 'relative', overflow: 'hidden' }}>
                  {/* Delete button revealed on swipe */}
                  <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '80px', background: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 0 }}>
                    <button
                      onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(conv.id) }}
                      style={{ background: 'none', border: 'none', color: '#fff', fontSize: '11px', fontFamily: 'Inter, sans-serif', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                      </svg>
                      Delete
                    </button>
                  </div>
                  {/* Row content */}
                  <div
                    style={{
                      display: 'flex', alignItems: 'center', gap: '14px',
                      padding: '14px 20px', cursor: 'pointer',
                      borderBottom: '1px solid var(--border)', background: unread ? 'var(--card)' : 'var(--bg)',
                      transform: isSwiped ? 'translateX(-80px)' : 'translateX(0)',
                      transition: 'transform 0.2s',
                      position: 'relative', zIndex: 1,
                    }}
                    onClick={() => {
                      if (swipedConvId) { setSwipedConvId(null); return }
                      selectConversation(conv)
                    }}
                    onTouchStart={(e) => {
                      touchStartXRef.current = e.touches[0].clientX
                      touchSwipingIdRef.current = conv.id
                      if (swipedConvId && swipedConvId !== conv.id) setSwipedConvId(null)
                    }}
                    onTouchMove={(e) => {
                      if (touchSwipingIdRef.current !== conv.id) return
                      const dx = e.touches[0].clientX - touchStartXRef.current
                      const base = isSwiped ? -80 : 0
                      const clamped = Math.max(-80, Math.min(0, base + dx))
                      const el = e.currentTarget as HTMLDivElement
                      el.style.transform = `translateX(${clamped}px)`
                      el.style.transition = 'none'
                    }}
                    onTouchEnd={(e) => {
                      if (touchSwipingIdRef.current !== conv.id) return
                      const dx = e.changedTouches[0].clientX - touchStartXRef.current
                      const el = e.currentTarget as HTMLDivElement
                      el.style.transition = 'transform 0.2s'
                      if (dx < -40) {
                        setSwipedConvId(conv.id)
                        el.style.transform = 'translateX(-80px)'
                      } else if (dx > 20 && isSwiped) {
                        setSwipedConvId(null)
                        el.style.transform = 'translateX(0)'
                      } else if (isSwiped) {
                        el.style.transform = 'translateX(-80px)'
                      } else {
                        el.style.transform = 'translateX(0)'
                      }
                      touchSwipingIdRef.current = null
                    }}
                    onTouchCancel={(e) => {
                      const el = e.currentTarget as HTMLDivElement
                      el.style.transition = 'transform 0.2s'
                      el.style.transform = isSwiped ? 'translateX(-80px)' : 'translateX(0)'
                      touchSwipingIdRef.current = null
                    }}
                  >
                    <div style={{ position: 'relative', flexShrink: 0 }}>
                      <div style={{
                        width: '48px', height: '48px', borderRadius: '50%',
                        background: other?.avatar_url ? 'transparent' : 'var(--card)',
                        border: other?.avatar_url ? 'none' : '1px solid var(--border)',
                        overflow: 'hidden',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', fontWeight: 300,
                        color: 'var(--text-muted)',
                      }}>
                        {other?.avatar_url ? (
                          <img src={other.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          other?.display_name?.[0]?.toUpperCase() ?? '?'
                        )}
                      </div>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ marginBottom: '3px' }}>
                        <span style={{ fontSize: '15px', fontWeight: unread ? 600 : 400, color: 'var(--text)', fontFamily: 'Georgia, serif', fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block', maxWidth: '200px' }}>
                          {other?.display_name ?? 'Unknown'}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: unread ? 'var(--text)' : 'var(--text-muted)', fontFamily: 'Inter, sans-serif', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '220px', fontWeight: unread ? 500 : 400 }}>
                        {lastContent || 'Tap to open'}
                      </div>
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                      <polyline points="9 18 15 12 9 6"/>
                    </svg>
                  </div>
                </div>
              )
            })}
            {archivedConvs.length > 0 && (
              <div>
                <button
                  onClick={() => setShowArchive(v => !v)}
                  style={{ width: '100%', padding: '10px 20px', background: 'none', border: 'none', borderBottom: '1px solid var(--border)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', fontSize: '11px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.6px' }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: showArchive ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                    <polyline points="6 9 12 15 18 9"/>
                  </svg>
                  Archive ({archivedConvs.length})
                </button>
                {showArchive && archivedConvs.map(conv => {
                  const other = conv.otherProfile
                  const isSwiped = swipedConvId === conv.id
                  const lastContent = humanizeMessagePreview(conv.lastMsg)
                  return (
                    <div key={conv.id} style={{ position: 'relative', overflow: 'hidden', opacity: 0.55 }}>
                      <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '80px', background: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 0 }}>
                        <button
                          onClick={(e) => { e.stopPropagation(); setDeleteConfirmId(conv.id) }}
                          style={{ background: 'none', border: 'none', color: '#fff', fontSize: '11px', fontFamily: 'Inter, sans-serif', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
                          </svg>
                          Delete
                        </button>
                      </div>
                      <div
                        style={{
                          display: 'flex', alignItems: 'center', gap: '14px',
                          padding: '14px 20px', cursor: 'pointer',
                          borderBottom: '1px solid var(--border)', background: 'var(--bg)',
                          transform: isSwiped ? 'translateX(-80px)' : 'translateX(0)',
                          transition: 'transform 0.2s',
                          position: 'relative', zIndex: 1,
                        }}
                        onClick={() => {
                          if (swipedConvId) { setSwipedConvId(null); return }
                          selectConversation(conv)
                        }}
                        onTouchStart={(e) => {
                          touchStartXRef.current = e.touches[0].clientX
                          touchSwipingIdRef.current = conv.id
                          if (swipedConvId && swipedConvId !== conv.id) setSwipedConvId(null)
                        }}
                        onTouchMove={(e) => {
                          if (touchSwipingIdRef.current !== conv.id) return
                          const dx = e.touches[0].clientX - touchStartXRef.current
                          const base = isSwiped ? -80 : 0
                          const clamped = Math.max(-80, Math.min(0, base + dx))
                          const el = e.currentTarget as HTMLDivElement
                          el.style.transform = `translateX(${clamped}px)`
                          el.style.transition = 'none'
                        }}
                        onTouchEnd={(e) => {
                          if (touchSwipingIdRef.current !== conv.id) return
                          const dx = e.changedTouches[0].clientX - touchStartXRef.current
                          const el = e.currentTarget as HTMLDivElement
                          el.style.transition = 'transform 0.2s'
                          if (dx < -40) {
                            setSwipedConvId(conv.id)
                            el.style.transform = 'translateX(-80px)'
                          } else if (dx > 20 && isSwiped) {
                            setSwipedConvId(null)
                            el.style.transform = 'translateX(0)'
                          } else if (isSwiped) {
                            el.style.transform = 'translateX(-80px)'
                          } else {
                            el.style.transform = 'translateX(0)'
                          }
                          touchSwipingIdRef.current = null
                        }}
                        onTouchCancel={(e) => {
                          const el = e.currentTarget as HTMLDivElement
                          el.style.transition = 'transform 0.2s'
                          el.style.transform = isSwiped ? 'translateX(-80px)' : 'translateX(0)'
                          touchSwipingIdRef.current = null
                        }}
                      >
                        <div style={{
                          width: '48px', height: '48px', borderRadius: '50%', flexShrink: 0,
                          background: other?.avatar_url ? 'transparent' : 'var(--card)',
                          border: other?.avatar_url ? 'none' : '1px solid var(--border)',
                          overflow: 'hidden',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', fontWeight: 300,
                          color: 'var(--text-muted)',
                        }}>
                          {other?.avatar_url ? (
                            <img src={other.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            other?.display_name?.[0]?.toUpperCase() ?? '?'
                          )}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ marginBottom: '3px' }}>
                            <span style={{ fontSize: '15px', fontWeight: 400, color: 'var(--text)', fontFamily: 'Georgia, serif', fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block', maxWidth: '200px' }}>
                              {other?.display_name ?? 'Unknown'}
                            </span>
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '220px' }}>
                            {lastContent || 'Tap to open'}
                          </div>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                          <polyline points="9 18 15 12 9 6"/>
                        </svg>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Floating search FAB */}
      {!searchOpen && (
        <button
          onClick={() => setSearchOpen(true)}
          style={{
            position: 'fixed',
            bottom: 'calc(var(--bottom-nav-h) + 20px)',
            right: '20px',
            width: '48px', height: '48px', borderRadius: '50%',
            background: 'var(--card)', border: '1px solid var(--border)',
            boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
            cursor: 'pointer', zIndex: 45,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
          </svg>
        </button>
      )}

      {/* Chat pane overlay */}
      {mobileView === 'chat' && selectedConv && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--bg)', display: 'flex', flexDirection: 'column', paddingBottom: 'var(--bottom-nav-h)' }}>
          {/* Header */}
          <div
            onClick={() => router.push(`/profile/${selectedConv.otherProfile?.id}`)}
            style={{
              padding: '12px 16px 10px',
              paddingTop: 'calc(12px + env(safe-area-inset-top))',
              borderBottom: '1px solid var(--border)',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0, background: 'var(--card)', cursor: 'pointer', position: 'relative',
            }}
          >
            <button
              onClick={e => { e.stopPropagation(); backToList() }}
              style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '20px', lineHeight: 1, padding: 0 }}
            >
              ←
            </button>
            <div onClick={e => e.stopPropagation()} style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)' }}>
              {!ghostMode ? (
                <button onClick={startGhostSession} style={{ padding: '5px 10px', borderRadius: '8px', cursor: 'pointer', border: '1px solid rgba(155,111,232,0.25)', background: 'rgba(155,111,232,0.06)', color: 'rgba(155,111,232,0.8)', fontSize: '11px', fontWeight: 500, fontFamily: 'Inter, sans-serif' }}>👻</button>
              ) : (
                <button onClick={endGhostSession} style={{ padding: '5px 10px', borderRadius: '8px', cursor: 'pointer', border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.06)', color: 'var(--red)', fontSize: '11px', fontWeight: 500, fontFamily: 'Inter, sans-serif' }}>End</button>
              )}
            </div>
            <div style={{ width: '40px', height: '40px', borderRadius: '50%', flexShrink: 0, background: selectedConv.otherProfile?.avatar_url ? 'transparent' : 'var(--teal)', border: ghostMode ? '2px solid rgba(155,111,232,0.4)' : 'none', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {selectedConv.otherProfile?.avatar_url ? (
                <img src={selectedConv.otherProfile.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <span style={{ fontFamily: 'Inter, sans-serif', fontSize: '16px', fontWeight: 500, color: '#fff' }}>
                  {selectedConv.otherProfile?.display_name?.[0]?.toUpperCase() ?? '?'}
                </span>
              )}
            </div>
            <div style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, color: 'var(--text)', marginTop: '4px' }}>
              {selectedConv.otherProfile?.display_name ?? 'Unknown'}
            </div>
            {ghostMode && (
              <div style={{ fontSize: '10px', color: GHOST, fontFamily: 'Inter, sans-serif', letterSpacing: '0.5px', marginTop: '2px' }}>GHOST SESSION ACTIVE</div>
            )}
          </div>

          {ghostMode && (
            <div style={{ background: 'rgba(155,111,232,0.07)', borderBottom: '1px solid rgba(155,111,232,0.15)', padding: '8px 18px', fontSize: '11px', color: GHOST, display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'Inter, sans-serif', flexShrink: 0 }}>
              👻 Messages are not saved. Both sides clear when session ends.
            </div>
          )}


          <div style={{ flex: 1, overflowY: 'auto', padding: '18px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {messages.length === 0 && (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', padding: '30px', fontFamily: 'Inter, sans-serif' }}>
                {ghostMode ? '👻 Ghost session active. Messages vanish when ended.' : 'Say hello.'}
              </div>
            )}
            {showTyping && (
              <div style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: '5px', padding: '10px 14px', background: 'var(--card)', borderRadius: '14px 14px 14px 3px', border: '1px solid var(--border)' }}>
                <span className="typing-dot" />
                <span className="typing-dot" />
                <span className="typing-dot" />
              </div>
            )}
            {messages.map((msg: any, i: number) => {
              const isMine = msg.sender_id === user?.id
              const prevMsg = messages[i - 1]
              const differentSender = i > 0 && (prevMsg as any)?.sender_id !== msg.sender_id
              const isStoryReply = msg.payload?.type === 'story_reply'
              const msgDateStr = msg.created_at ? new Date(msg.created_at).toDateString() : null
              const prevDateStr = prevMsg?.created_at ? new Date(prevMsg.created_at).toDateString() : null
              const showDateDivider = msgDateStr && msgDateStr !== prevDateStr

              // ── Booking card types ──────────────────────────────────────────
              const mt = msg.message_type
              const isBooking = (mt && mt !== 'text') || msg.booking_request_id || isBookingContent(msg.content)
              if (isBooking) {
                const req = msg.booking_request_id ? bookingRequests[msg.booking_request_id] : null
                const sibIds = msg.booking_request_id
                  ? messages.filter((m: any) => m.booking_request_id === msg.booking_request_id).map((m: any) => m.id)
                  : []
                return (
                  <Fragment key={msg.id}>
                    {showDateDivider && <div style={{ textAlign: 'center', margin: '16px 0', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>{formatDayLabel(msg.created_at)}</div>}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: isMine ? 'flex-end' : 'flex-start', marginTop: '10px', marginBottom: '4px' }}>
                      {(!mt || mt === 'booking_request' || mt === 'booking_counter' || (msg.booking_request_id && mt !== 'collab_fee' && mt !== 'booking_declined' && mt !== 'booking_confirmed') || isBookingContent(msg.content)) && (
                        <BookingCard msg={msg} req={req} siblingIds={sibIds} userId={user?.id ?? ''}
                          onOpen={() => setBookingDetailId(msg.id)}
                          onAccept={handleAccept}
                          onDecline={handleDecline}
                          onSetFee={handleSetFeeInline}
                        />
                      )}
                      {mt === 'collab_fee' && <CollabFeeCard msg={msg} req={req} userId={user?.id ?? ''} paying={payingRequestId === msg.booking_request_id} onPay={() => handlePayBooking(msg.booking_request_id)} />}
                      {mt === 'booking_declined' && <DeclinedCard />}
                      {mt === 'booking_confirmed' && <ConfirmedCard req={req} />}
                      {msg.created_at && <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '3px' }}>{formatMsgTime(msg.created_at)}</span>}
                    </div>
                  </Fragment>
                )
              }

              // ── Regular message ─────────────────────────────────────────────
              return (
                <Fragment key={msg.id}>
                  {showDateDivider && (
                    <div style={{ textAlign: 'center', margin: '16px 0', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
                      {formatDayLabel(msg.created_at)}
                    </div>
                  )}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: isMine ? 'flex-end' : 'flex-start', marginTop: differentSender ? '8px' : '0' }}>
                  {isStoryReply ? (
                    <div style={{ maxWidth: '75%', display: 'flex', flexDirection: 'column', alignItems: isMine ? 'flex-end' : 'flex-start', gap: '6px' }}>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', paddingLeft: isMine ? 0 : '4px', paddingRight: isMine ? '4px' : 0 }}>Replied to your story</span>
                      {msg.payload?.story_thumbnail_url && (
                        <div onClick={() => handleStoryReplyTap(msg)} style={{ width: '120px', flexShrink: 0, aspectRatio: '9/16', borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--border)', cursor: 'pointer' }}>
                          {msg.payload.story_thumbnail_url.match(/\.(mp4|mov|webm)/i)
                            ? <video src={msg.payload.story_thumbnail_url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} muted playsInline />
                            : <img src={msg.payload.story_thumbnail_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          }
                        </div>
                      )}
                      {msg.content ? (
                        <div className="cx-msg" style={{ padding: '10px 14px', fontSize: '14px', lineHeight: 1.55, background: isMine ? (ghostMode ? 'rgba(155,111,232,0.6)' : 'var(--teal)') : (ghostMode ? 'rgba(155,111,232,0.12)' : 'var(--card)'), color: isMine ? '#fff' : 'var(--text)', borderRadius: isMine ? '18px 18px 4px 18px' : '18px 18px 18px 4px', border: !isMine && !ghostMode ? '1px solid var(--border)' : 'none', fontFamily: 'Inter, sans-serif' }}>
                          {msg.content}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="cx-msg" style={{ maxWidth: '75%', padding: '10px 14px', fontSize: '14px', lineHeight: 1.55, background: msg.failed ? 'rgba(239,68,68,0.08)' : isMine ? (ghostMode ? 'rgba(155,111,232,0.6)' : 'var(--teal)') : (ghostMode ? 'rgba(155,111,232,0.12)' : 'var(--card)'), color: msg.failed ? '#ef4444' : (isMine ? '#fff' : 'var(--text)'), borderRadius: isMine ? '18px 18px 4px 18px' : '18px 18px 18px 4px', border: msg.failed ? '1px solid rgba(239,68,68,0.2)' : (!isMine && !ghostMode ? '1px solid var(--border)' : 'none'), fontFamily: 'Inter, sans-serif' }}>
                      {msg.content ? <span>{msg.content}</span> : msg.payload?.type === 'story_reply' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {msg.payload.story_thumbnail_url && <img src={msg.payload.story_thumbnail_url} alt="" style={{ width: '60px', height: '80px', objectFit: 'cover', borderRadius: '6px' }} />}
                          <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', fontFamily: 'Inter, sans-serif' }}>Replied to your story</span>
                        </div>
                      ) : null}
                    </div>
                  )}
                  {msg.failed ? (
                    <button onClick={() => retryMessage(msg)} style={{ marginTop: '3px', background: 'none', border: 'none', color: '#ef4444', fontSize: '10px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', padding: 0 }}>Failed · Tap to retry</button>
                  ) : msg.created_at ? (
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '3px' }}>{formatMsgTime(msg.created_at)}</span>
                  ) : null}
                </div>
                </Fragment>
              )
            })}
            <div ref={messagesEndRef} />
          </div>

          <div style={{ padding: '10px 14px', paddingBottom: 'calc(10px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--border)', background: 'var(--bg)', flexShrink: 0, display: 'flex', alignItems: 'center' }}>
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', background: 'var(--card)', border: `1px solid ${ghostMode ? 'rgba(155,111,232,0.3)' : 'var(--border)'}`, borderRadius: '99px', padding: '2px 2px 2px 16px' }}>
              <input
                type="text"
                value={newMessage}
                onChange={e => setNewMessage(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && sendMessage()}
                placeholder={ghostMode ? '👻 Not saved…' : 'Message…'}
                style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: 'var(--text)', fontSize: '14px', padding: '8px 0', fontFamily: 'Inter, sans-serif' }}
              />
              <button
                onClick={sendMessage}
                style={{ width: '36px', height: '36px', borderRadius: '50%', border: 'none', background: ghostMode ? GHOST : 'var(--teal)', color: '#fff', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'background .2s' }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Booking detail modal */}
      {bookingDetailId && (
        <BookingDetailModal
          msgId={bookingDetailId}
          messages={messages}
          bookingRequests={bookingRequests}
          userId={user?.id ?? ''}
          onClose={() => setBookingDetailId(null)}
          onAccept={handleAccept}
          onDecline={handleDecline}
          onCounter={(id) => { setShowCounterModal(id); setCounterAmount('') }}
        />
      )}

      {/* Counter offer modal */}
      {showCounterModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 600, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 'var(--bottom-nav-h)' }} onClick={() => setShowCounterModal(null)}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '480px', background: 'var(--card)', borderRadius: '20px 20px 0 0', padding: '8px 20px 32px', maxHeight: 'calc(var(--vh, 1dvh) * 100 - var(--bottom-nav-h))', overflowY: 'auto', ...counterSheetDrag.sheetStyle }}>
            <div {...counterSheetDrag.handleProps} style={{ touchAction: 'none', padding: '4px 0 16px', cursor: 'grab' }}><div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto' }} /></div>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)', marginBottom: '18px' }}>Suggest Adjustment</p>
            <label style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', display: 'block', marginBottom: '6px' }}>Counter Amount ($)</label>
            <input type="number" value={counterAmount} onChange={e => setCounterAmount(e.target.value)} placeholder="0.00" style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '16px', fontFamily: 'Inter, sans-serif', boxSizing: 'border-box', marginBottom: '12px' }} />
            <label style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', display: 'block', marginBottom: '6px' }}>Suggested Date (optional)</label>
            <input type="date" value={counterDate} onChange={e => setCounterDate(e.target.value)} style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Inter, sans-serif', boxSizing: 'border-box', marginBottom: '12px' }} />
            <label style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', display: 'block', marginBottom: '6px' }}>Suggested Time (optional)</label>
            <input type="time" value={counterTime} onChange={e => setCounterTime(e.target.value)} style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: '14px', fontFamily: 'Inter, sans-serif', boxSizing: 'border-box', marginBottom: '20px' }} />
            <button onClick={() => handleCounter(showCounterModal)} disabled={!counterAmount || parseFloat(counterAmount) <= 0 || submittingCounter} style={{ width: '100%', padding: '14px', borderRadius: '12px', border: 'none', background: (!counterAmount || parseFloat(counterAmount) <= 0) ? 'var(--border)' : '#9B6FE8', color: '#fff', fontSize: '15px', fontWeight: 600, fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}>
              {submittingCounter ? 'Sending…' : 'Send Counter'}
            </button>
          </div>
        </div>
      )}

      {/* Delete conversation confirm */}
      {deleteConfirmId && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
          onClick={() => setDeleteConfirmId(null)}
        >
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--card)', borderRadius: '16px', padding: '28px 24px', width: '100%', maxWidth: '320px', border: '1px solid var(--border)' }}>
            <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '10px' }}>Delete conversation?</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.6, marginBottom: '24px' }}>All messages will be permanently deleted. This cannot be undone.</p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => setDeleteConfirmId(null)} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '14px', fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}>Cancel</button>
              <button onClick={() => handleDeleteConversation(deleteConfirmId)} style={{ flex: 1, padding: '12px', borderRadius: '10px', border: 'none', background: '#ef4444', color: '#fff', fontSize: '14px', fontFamily: 'Inter, sans-serif', fontWeight: 500, cursor: 'pointer' }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 20px)', left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(30,30,30,0.92)', color: '#fff',
          padding: '10px 18px', borderRadius: '20px',
          fontSize: '13px', fontFamily: 'Inter, sans-serif',
          zIndex: 300, whiteSpace: 'nowrap', pointerEvents: 'none',
        }}>
          {toast}
        </div>
      )}

      {storyViewerData && (
        <StoryViewer
          stories={storyViewerData.stories}
          creatorName={storyViewerData.name}
          creatorAvatar={storyViewerData.avatar}
          creatorId={storyViewerData.creatorId}
          isOwnStory={false}
          onClose={() => setStoryViewerData(null)}
          onAllViewed={() => {
            setViewedInSession(prev => new Set([...prev, storyViewerData.creatorId]))
            setStoryViewerData(null)
          }}
        />
      )}

      <style>{`
        .story-row { scrollbar-width: none; }
        .story-row::-webkit-scrollbar { display: none; }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}

export default function ChatPageWrapper() {
  return (
    <Suspense>
      <MessagesPage />
    </Suspense>
  )
}
