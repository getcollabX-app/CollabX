'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

export default function BookingsPage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [bookings, setBookings] = useState<any[]>([])
  const [loadingBookings, setLoadingBookings] = useState(true)
  const [selectedBooking, setSelectedBooking] = useState<any>(null)
  const [view, setView] = useState<'list' | 'detail'>('list')
  const [disputeOpen, setDisputeOpen] = useState(false)
  const [disputeReason, setDisputeReason] = useState('')
  const [disputeDesc, setDisputeDesc] = useState('')
  const [confirmLoading, setConfirmLoading] = useState(false)
  const [acceptLoading, setAcceptLoading] = useState(false)
  const [cancelLoading, setCancelLoading] = useState(false)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (user) fetchBookings()
  }, [user])

  const fetchBookings = async () => {
    if (!user) return
    const { data } = await supabase
      .from('bookings')
      .select('*')
      .or(`booker_id.eq.${user.id},creator_id.eq.${user.id}`)
      .order('created_at', { ascending: false })

    if (data) {
      const enriched = await Promise.all(data.map(async (b) => {
        const otherId = b.booker_id === user.id ? b.creator_id : b.booker_id
        const { data: profile } = await supabase
          .from('profiles')
          .select('display_name')
          .eq('id', otherId)
          .single()
        return { ...b, otherName: profile?.display_name ?? 'Unknown', isCreator: b.creator_id === user.id }
      }))
      setBookings(enriched)
    }
    setLoadingBookings(false)
  }

  const acceptBooking = async () => {
    if (!selectedBooking || !user) return
    setAcceptLoading(true)
    const { data } = await supabase
      .from('bookings')
      .update({
        status: 'confirmed',
        released_amount: Math.round(selectedBooking.total_amount * 0.2),
      })
      .eq('id', selectedBooking.id)
      .select()
      .single()

    if (data) {
      setSelectedBooking({ ...data, isCreator: selectedBooking.isCreator, otherName: selectedBooking.otherName })
      fetchBookings()
    }
    setAcceptLoading(false)
  }

  const confirmShoot = async () => {
    if (!selectedBooking || !user) return
    setConfirmLoading(true)
    const isCreator = selectedBooking.creator_id === user.id
    const update = isCreator ? { creator_confirmed: true } : { booker_confirmed: true }

    const { data } = await supabase
      .from('bookings')
      .update(update)
      .eq('id', selectedBooking.id)
      .select()
      .single()

    if (data) {
      if (data.booker_confirmed && data.creator_confirmed) {
        await supabase.from('bookings').update({ status: 'completed' }).eq('id', data.id)
        setSelectedBooking({ ...data, status: 'completed', isCreator: selectedBooking.isCreator, otherName: selectedBooking.otherName })
      } else {
        setSelectedBooking({ ...data, isCreator: selectedBooking.isCreator, otherName: selectedBooking.otherName })
      }
      fetchBookings()
    }
    setConfirmLoading(false)
  }

  const cancelBooking = async () => {
    if (!selectedBooking || !user) return
    const ok = window.confirm(
      `Cancellation Policy:\n\n• 20% deposit ($${Math.round(selectedBooking.total_amount * 0.2)}) is non-refundable\n• Remaining 80% ($${Math.round(selectedBooking.total_amount * 0.8)}) will be returned\n\nConfirm cancellation?`
    )
    if (!ok) return
    setCancelLoading(true)
    await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', selectedBooking.id)
    setSelectedBooking({ ...selectedBooking, status: 'cancelled' })
    fetchBookings()
    setCancelLoading(false)
  }

  const statusColors: Record<string, string> = {
    pending: '#E8A838', confirmed: '#4D9E78', completed: 'rgba(255,255,255,0.65)', cancelled: 'rgba(242,237,230,0.65)', disputed: '#E05555',
  }
  const statusBg: Record<string, string> = {
    pending: 'rgba(232,168,56,0.12)', confirmed: 'rgba(77,158,120,0.12)', completed: 'rgba(184,137,90,0.12)', cancelled: 'rgba(133,125,115,0.12)', disputed: 'rgba(224,85,85,0.12)',
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', background: '#0A0908', paddingBottom: '80px' }}>
      <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '28px 20px' }}>
        <div className="skeleton" style={{ height: '30px', width: '140px', marginBottom: '24px', borderRadius: '8px' }} />
        {[...Array(5)].map((_,i) => (
          <div key={i} style={{ display: 'flex', gap: '16px', padding: '16px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
            <div className="skeleton" style={{ flex: 2, height: '14px', borderRadius: '4px' }} />
            <div className="skeleton" style={{ flex: 1, height: '14px', borderRadius: '4px' }} />
            <div className="skeleton" style={{ width: '60px', height: '22px', borderRadius: '20px' }} />
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908' }}>
      <div style={{ paddingBottom: '80px' }}>
        <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '24px 20px' }}>

          {/* Header */}
          <div style={{ marginBottom: '20px' }}>
            <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', marginBottom: '8px' }}>
              <span style={{ cursor: 'pointer', color: 'rgba(242,237,230,0.65)' }} onClick={() => router.push('/')}>Home</span>
              {' › '}
              {view === 'detail' && <span style={{ cursor: 'pointer', color: 'rgba(242,237,230,0.65)' }} onClick={() => setView('list')}>Bookings › </span>}
              <span style={{ color: 'rgba(242,237,230,0.7)', fontWeight: 500 }}>{view === 'list' ? 'Bookings' : 'Booking Detail'}</span>
            </div>
            {view === 'list' && (
              <h1 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', fontWeight: 600, color: '#F2EDE6' }}>Bookings</h1>
            )}
            {view === 'detail' && (
              <button onClick={() => setView('list')} style={{ color: 'rgba(242,237,230,0.65)', fontSize: '13px', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                ← Back to Bookings
              </button>
            )}
          </div>

          {/* LIST VIEW */}
          {view === 'list' && (
            <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '13px', overflow: 'hidden' }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,0.08)', fontSize: '14px', fontWeight: 600, color: '#F2EDE6' }}>
                All Bookings <span style={{ color: 'rgba(242,237,230,0.45)', fontWeight: 400, fontSize: '12px' }}>({bookings.length})</span>
              </div>
              {loadingBookings ? (
                <div style={{ padding: '40px', textAlign: 'center', color: 'rgba(242,237,230,0.45)' }}>Loading...</div>
              ) : bookings.length === 0 ? (
                <div style={{ padding: '60px', textAlign: 'center', color: 'rgba(242,237,230,0.45)' }}>
                  <div style={{ fontSize: '36px', marginBottom: '12px', opacity: 0.4 }}>📅</div>
                  <p style={{ fontSize: '14px', fontWeight: 600, color: 'rgba(242,237,230,0.65)', marginBottom: '4px' }}>No bookings yet</p>
                  <p style={{ fontSize: '12px' }}>Book a creator from their profile to get started</p>
                </div>
              ) : (
                <div style={{ overflowX: 'auto' as const }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' as const }}>
                    <thead>
                      <tr style={{ background: '#181717' }}>
                        {['With', 'Type', 'Date', 'Amount', 'Escrow', 'Status', ''].map(h => (
                          <th key={h} style={{ padding: '9px 15px', textAlign: 'left' as const, fontSize: '10px', fontWeight: 600, color: 'rgba(242,237,230,0.45)', textTransform: 'uppercase' as const, letterSpacing: '0.5px' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {bookings.map(b => (
                        <tr key={b.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                          <td style={{ padding: '12px 15px', fontSize: '13px', color: '#F2EDE6', fontWeight: 500 }}>{b.otherName}</td>
                          <td style={{ padding: '12px 15px', fontSize: '12px', color: 'rgba(242,237,230,0.7)' }}>{b.content_type}</td>
                          <td style={{ padding: '12px 15px', fontSize: '12px', color: 'rgba(242,237,230,0.7)' }}>{new Date(b.shoot_date).toLocaleDateString()}</td>
                          <td style={{ padding: '12px 15px', fontSize: '13px', fontWeight: 600, color: 'rgba(255,255,255,0.65)' }}>${b.total_amount}</td>
                          <td style={{ padding: '12px 15px', fontSize: '12px', color: b.status === 'confirmed' ? '#4D9E78' : 'rgba(242,237,230,0.45)' }}>
                            {b.status === 'confirmed' ? `$${b.escrow_held} held` : b.status === 'completed' ? 'Paid out ✓' : '—'}
                          </td>
                          <td style={{ padding: '12px 15px' }}>
                            <span style={{ padding: '3px 9px', borderRadius: '20px', fontSize: '11px', fontWeight: 600, background: statusBg[b.status] ?? '#181717', color: statusColors[b.status] ?? 'rgba(242,237,230,0.65)' }}>
                              {b.status.charAt(0).toUpperCase() + b.status.slice(1)}
                            </span>
                          </td>
                          <td style={{ padding: '12px 15px' }}>
                            <button
                              onClick={() => { setSelectedBooking(b); setView('detail'); setDisputeOpen(false) }}
                              style={{ padding: '5px 12px', borderRadius: '7px', border: '1px solid rgba(255,255,255,0.08)', background: 'transparent', color: 'rgba(242,237,230,0.65)', fontSize: '11px', cursor: 'pointer' }}
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* DETAIL VIEW */}
          {view === 'detail' && selectedBooking && (
            <div>
              <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '13px', padding: '20px', marginBottom: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', flexWrap: 'wrap' as const, gap: '12px', marginBottom: '18px' }}>
                  <div>
                    <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '22px', color: '#F2EDE6', marginBottom: '4px' }}>
                      Booking with {selectedBooking.otherName}
                    </h2>
                    <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.65)' }}>
                      {selectedBooking.content_type} · {new Date(selectedBooking.shoot_date).toLocaleDateString()}
                    </p>
                  </div>
                  <span style={{ padding: '4px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 600, background: statusBg[selectedBooking.status], color: statusColors[selectedBooking.status] }}>
                    {selectedBooking.status.charAt(0).toUpperCase() + selectedBooking.status.slice(1)}
                  </span>
                </div>

                {/* Progress bar */}
                <div style={{ display: 'flex', marginBottom: '20px' }}>
                  {['Requested', 'Accepted', 'Shoot', 'Completed'].map((s, i) => {
                    const stepMap: Record<string, number> = { pending: 0, confirmed: 1, shooting: 2, completed: 3 }
                    const cur = stepMap[selectedBooking.status] ?? 0
                    return (
                      <div key={s} style={{ flex: 1, textAlign: 'center' as const, fontSize: '10px', fontWeight: 600, padding: '8px 2px', position: 'relative' as const, color: i <= cur ? '#4D9E78' : 'rgba(242,237,230,0.45)' }}>
                        <div style={{ position: 'absolute' as const, top: 0, left: 0, right: 0, height: '3px', background: i <= cur ? '#4D9E78' : 'rgba(255,255,255,0.08)', borderRadius: '2px' }} />
                        {s}
                      </div>
                    )
                  })}
                </div>

                {/* Escrow breakdown */}
                <div style={{ background: 'rgba(77,158,120,0.06)', border: '1px solid rgba(77,158,120,0.18)', borderRadius: '10px', padding: '14px', marginBottom: '14px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#4D9E78', marginBottom: '10px' }}>💰 Escrow Breakdown</div>
                  {[
                    { label: 'Total Booking', val: `$${selectedBooking.total_amount}`, color: '#F2EDE6' },
                    { label: `Released at acceptance (20%)`, val: `$${Math.round(selectedBooking.total_amount * 0.2)}`, color: selectedBooking.status === 'confirmed' || selectedBooking.status === 'completed' ? '#4D9E78' : 'rgba(242,237,230,0.45)' },
                    { label: 'Held in Escrow (80%)', val: `$${Math.round(selectedBooking.total_amount * 0.8)}`, color: selectedBooking.status === 'confirmed' ? '#E8A838' : 'rgba(242,237,230,0.45)' },
                  ].map(({ label, val, color }) => (
                    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '5px' }}>
                      <span style={{ color: 'rgba(242,237,230,0.65)' }}>{label}</span>
                      <span style={{ fontWeight: 600, color }}>{val}</span>
                    </div>
                  ))}
                </div>

                {/* Accept — creator only, pending */}
                {selectedBooking.status === 'pending' && selectedBooking.isCreator && (
                  <div style={{ background: 'rgba(184,137,90,0.06)', border: '1px solid rgba(184,137,90,0.2)', borderRadius: '11px', padding: '18px', textAlign: 'center' as const, marginBottom: '12px' }}>
                    <h4 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '6px' }}>New Booking Request</h4>
                    <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.65)', marginBottom: '14px' }}>
                      Accept to confirm the shoot. ${Math.round(selectedBooking.total_amount * 0.2)} (20%) releases to you immediately.
                    </p>
                    <button
                      onClick={acceptBooking}
                      disabled={acceptLoading}
                      style={{ padding: '10px 24px', borderRadius: '9px', border: 'none', background: '#FFFFFF', color: '#0A0908', fontSize: '13px', fontWeight: 600, cursor: 'pointer', opacity: acceptLoading ? 0.7 : 1 }}
                    >
                      {acceptLoading ? 'Accepting...' : '✓ Accept Booking'}
                    </button>
                  </div>
                )}

                {/* Booker waiting */}
                {selectedBooking.status === 'pending' && !selectedBooking.isCreator && (
                  <div style={{ background: 'rgba(232,168,56,0.06)', border: '1px solid rgba(232,168,56,0.2)', borderRadius: '11px', padding: '14px', textAlign: 'center' as const, marginBottom: '12px', fontSize: '13px', color: '#E8A838' }}>
                    ⏳ Waiting for the creator to accept your booking request.
                  </div>
                )}

                {/* Confirm shoot — confirmed only */}
                {selectedBooking.status === 'confirmed' && new Date() >= new Date(selectedBooking.shoot_date) && (
                  <>
                    {(selectedBooking.isCreator ? !selectedBooking.creator_confirmed : !selectedBooking.booker_confirmed) ? (
                      <div style={{ background: 'rgba(77,158,120,0.06)', border: '1px solid rgba(77,158,120,0.2)', borderRadius: '11px', padding: '18px', textAlign: 'center' as const, marginBottom: '12px' }}>
                        <h4 style={{ fontSize: '14px', fontWeight: 600, color: '#F2EDE6', marginBottom: '6px' }}>Confirm Shoot Completed ✅</h4>
                        <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.65)', marginBottom: '14px' }}>
                          Both parties must confirm to release the remaining ${Math.round(selectedBooking.total_amount * 0.8)} (80%).
                        </p>
                        <button
                          onClick={confirmShoot}
                          disabled={confirmLoading}
                          style={{ padding: '10px 22px', borderRadius: '9px', border: 'none', background: '#4D9E78', color: '#fff', fontSize: '13px', fontWeight: 600, cursor: 'pointer', opacity: confirmLoading ? 0.7 : 1 }}
                        >
                          {confirmLoading ? 'Confirming...' : 'I confirm the shoot is done'}
                        </button>
                      </div>
                    ) : (
                      <div style={{ background: 'rgba(232,168,56,0.06)', border: '1px solid rgba(232,168,56,0.2)', borderRadius: '11px', padding: '14px', textAlign: 'center' as const, marginBottom: '12px', fontSize: '13px', color: '#E8A838' }}>
                        ⏳ You confirmed. Waiting for the other party to confirm.
                      </div>
                    )}
                  </>
                )}

                {selectedBooking.status === 'completed' && (
                  <div style={{ background: 'rgba(77,158,120,0.06)', border: '1px solid rgba(77,158,120,0.2)', borderRadius: '11px', padding: '14px', textAlign: 'center' as const, marginBottom: '12px', fontSize: '13px', color: '#4D9E78' }}>
                    ✅ Shoot completed! All funds have been released.
                  </div>
                )}

                {/* Actions */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' as const, marginTop: '4px' }}>
                  {(selectedBooking.status === 'pending' || selectedBooking.status === 'confirmed') && (
                    <button
                      onClick={cancelBooking}
                      disabled={cancelLoading}
                      style={{ padding: '9px 18px', borderRadius: '9px', border: '1px solid rgba(224,85,85,0.3)', background: 'rgba(224,85,85,0.08)', color: '#E05555', fontSize: '13px', cursor: 'pointer', opacity: cancelLoading ? 0.7 : 1 }}
                    >
                      Cancel Booking
                    </button>
                  )}
                  <button
                    onClick={() => router.push('/messages')}
                    style={{ padding: '9px 18px', borderRadius: '9px', border: '1px solid rgba(255,255,255,0.08)', background: 'transparent', color: 'rgba(242,237,230,0.65)', fontSize: '13px', cursor: 'pointer' }}
                  >
                    💬 Message
                  </button>
                </div>
              </div>

              {selectedBooking.notes && (
                <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '13px', padding: '18px', marginBottom: '14px' }}>
                  <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '8px' }}>Notes</h3>
                  <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.7)', lineHeight: 1.6 }}>{selectedBooking.notes}</p>
                </div>
              )}

              <div style={{ background: '#111010', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '13px', padding: '18px' }}>
                <button onClick={() => setDisputeOpen(p => !p)} style={{ fontSize: '12px', color: 'rgba(242,237,230,0.65)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                  ⚠️ File a Dispute
                </button>
                {disputeOpen && (
                  <div style={{ marginTop: '14px' }}>
                    <h4 style={{ fontSize: '13px', fontWeight: 600, color: '#F2EDE6', marginBottom: '12px' }}>File a Dispute</h4>
                    <div style={{ marginBottom: '12px' }}>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'rgba(242,237,230,0.65)', marginBottom: '5px', textTransform: 'uppercase' as const }}>Reason</label>
                      <select value={disputeReason} onChange={e => setDisputeReason(e.target.value)} style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', background: '#181717', border: '1.5px solid rgba(255,255,255,0.08)', color: '#F2EDE6', fontSize: '13px', outline: 'none' }}>
                        <option value="">Select a reason</option>
                        <option>Creator no-show</option>
                        <option>Content mismatch</option>
                        <option>Payment issue</option>
                        <option>Safety concern</option>
                        <option>Other</option>
                      </select>
                    </div>
                    <div style={{ marginBottom: '12px' }}>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'rgba(242,237,230,0.65)', marginBottom: '5px', textTransform: 'uppercase' as const }}>Description</label>
                      <textarea value={disputeDesc} onChange={e => setDisputeDesc(e.target.value)} rows={3} placeholder="Describe what happened..." style={{ width: '100%', padding: '9px 12px', borderRadius: '9px', background: '#181717', border: '1.5px solid rgba(255,255,255,0.08)', color: '#F2EDE6', fontSize: '13px', outline: 'none', resize: 'none' as const }} />
                    </div>
                    <button onClick={() => { alert('Dispute filed. CollabX team will review within 24 hours.'); setDisputeOpen(false) }} style={{ padding: '9px 18px', borderRadius: '9px', border: '1px solid rgba(224,85,85,0.3)', background: 'rgba(224,85,85,0.08)', color: '#E05555', fontSize: '13px', cursor: 'pointer' }}>
                      Submit Dispute
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}