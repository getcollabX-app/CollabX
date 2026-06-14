'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { QRCodeSVG } from 'qrcode.react'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

const COINBASE_APP_ID = process.env.NEXT_PUBLIC_COINBASE_APP_ID ?? 'YOUR_APP_ID'

function CoinbaseLogo() {
  return (
    <svg width="22" height="22" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill="rgba(255,255,255,0.18)" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M16 27C22.075 27 27 22.075 27 16C27 9.925 22.075 5 16 5C9.925 5 5 9.925 5 16C5 22.075 9.925 27 16 27ZM16 22C18.7614 22 21 19.7614 21 17V15C21 12.2386 18.7614 10 16 10C13.2386 10 11 12.2386 11 15H13.5C13.5 13.6193 14.6193 12.5 16 12.5C17.3807 12.5 18.5 13.6193 18.5 15V17C18.5 18.3807 17.3807 19.5 16 19.5C14.6193 19.5 13.5 18.3807 13.5 17H11C11 19.7614 13.2386 22 16 22Z"
        fill="white"
      />
    </svg>
  )
}

export default function PaymentPage() {
  const { bookingId } = useParams() as { bookingId: string }
  const { user, loading } = useAuth()
  const router = useRouter()

  const [booking, setBooking] = useState<any>(null)
  const [payAddress, setPayAddress] = useState<string | null>(null)
  const [payAmount, setPayAmount] = useState<number | null>(null)
  const [loadingPayment, setLoadingPayment] = useState(true)
  const [paymentError, setPaymentError] = useState('')
  const [showOtherMethods, setShowOtherMethods] = useState(false)
  const [cbClicked, setCbClicked] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (user && bookingId) fetchBookingAndPayment()
  }, [user, bookingId])

  const fetchBookingAndPayment = async () => {
    // 1. Fetch booking + creator name
    const { data: b, error: bErr } = await supabase
      .from('bookings')
      .select('*, creator:profiles!creator_id(display_name)')
      .eq('id', bookingId)
      .single()

    if (bErr || !b) {
      setPaymentError('Booking not found.')
      setLoadingPayment(false)
      return
    }
    setBooking(b)

    // 2. Get NOWPayments USDC address
    const res = await fetch('/api/checkout/booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId: b.id,
        creatorId: b.creator_id,
        bookerId: b.booker_id,
        totalAmount: b.total_amount,
        contentType: b.content_type,
        shootDate: b.shoot_date,
      }),
    })

    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: 'Payment service unavailable' }))
      setPaymentError(error)
      setLoadingPayment(false)
      return
    }

    const { payAddress: addr, payAmount: amt } = await res.json()
    setPayAddress(addr)
    setPayAmount(amt)
    setLoadingPayment(false)
  }

  const buildCoinbasePayUrl = () => {
    if (!payAddress || !booking) return '#'
    const params = new URLSearchParams({
      addresses: JSON.stringify({ [payAddress]: ['usdc'] }),
      amounts: JSON.stringify({ usdc: Number(booking.total_amount).toFixed(2) }),
      appId: COINBASE_APP_ID,
    })
    return `https://go.cb-pay.com/v1/request?${params.toString()}`
  }

  const handleCoinbasePay = () => {
    window.open(buildCoinbasePayUrl(), '_blank', 'noopener')
    setCbClicked(true)
  }

  const handleConfirmSent = async () => {
    if (!booking || confirming) return
    setConfirming(true)
    await supabase
      .from('bookings')
      .update({ status: 'pending' })
      .eq('id', booking.id)
    router.push('/bookings?paid=true')
  }

  const copyAddress = async () => {
    if (!payAddress) return
    await navigator.clipboard.writeText(payAddress)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const deposit = booking ? Math.round(booking.total_amount * 0.2) : 0
  const escrow = booking ? Math.round(booking.total_amount * 0.8) : 0

  if (loading) return <AuthLoadingScreen />

  // ─── Loading ────────────────────────────────────────────────────────────────
  if (loadingPayment) {
    return (
      <div style={{
        minHeight: '100vh', background: '#0A0908',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        gap: '14px',
      }}>
        <div style={{
          width: '36px', height: '36px', borderRadius: '50%',
          border: '2px solid rgba(255,255,255,0.1)',
          borderTopColor: '#FFFFFF',
          animation: 'spin 0.8s linear infinite',
        }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif' }}>
          Preparing payment…
        </p>
      </div>
    )
  }

  // ─── Error ──────────────────────────────────────────────────────────────────
  if (paymentError) {
    return (
      <div style={{
        minHeight: '100vh', background: '#0A0908',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: '20px', textAlign: 'center',
      }}>
        <p style={{ fontSize: '14px', color: '#F87171', marginBottom: '20px', fontFamily: 'Space Grotesk, sans-serif' }}>
          {paymentError}
        </p>
        <button onClick={() => router.push('/discover')} style={{
          padding: '10px 22px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.1)',
          background: 'transparent', color: 'rgba(242,237,230,0.6)', cursor: 'pointer',
          fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif',
        }}>
          Back to Discover
        </button>
      </div>
    )
  }

  // ─── Payment receipt ─────────────────────────────────────────────────────────
  return (
    <div style={{
      minHeight: '100vh', background: '#0A0908',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'flex-start', padding: '0 0 100px',
    }}>

      {/* Header */}
      <div style={{
        width: '100%', padding: '20px 24px 0',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        maxWidth: '480px',
      }}>
        <Link href="/discover" style={{ fontSize: '20px', color: 'rgba(242,237,230,0.65)', textDecoration: 'none', lineHeight: 1 }}>←</Link>
        <span style={{ fontFamily: 'Cormorant Garamond, serif', fontWeight: 600, fontSize: '18px', color: '#F2EDE6' }}>
          Collab<span style={{ color: '#FFFFFF' }}>X</span>
        </span>
        <div style={{ width: '20px' }} />
      </div>

      {/* Receipt card */}
      <div style={{
        width: '100%', maxWidth: '480px', padding: '0 16px',
        marginTop: '28px',
      }}>

        {/* Amount hero */}
        <div style={{ textAlign: 'center', marginBottom: '32px' }}>
          <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.3)', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>
            Total Due
          </div>
          <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '64px', fontWeight: 600, color: '#FFFFFF', lineHeight: 1 }}>
            ${booking.total_amount.toLocaleString()}
          </div>
          <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.3)', marginTop: '6px', fontFamily: 'Space Grotesk, sans-serif' }}>
            USD ≈ {payAmount ? payAmount.toFixed(2) : booking.total_amount.toFixed(2)} USDC
          </div>
        </div>

        {/* Booking summary */}
        <div style={{
          background: '#111010', borderRadius: '16px',
          border: '1px solid rgba(255,255,255,0.07)',
          overflow: 'hidden', marginBottom: '12px',
        }}>
          {[
            { label: 'Creator', value: booking.creator?.display_name ?? '—' },
            { label: 'Session', value: booking.content_type },
            { label: 'Date', value: new Date(booking.shoot_date).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) },
          ].map(({ label, value }, i, arr) => (
            <div key={label} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '14px 18px',
              borderBottom: i < arr.length - 1 ? '1px solid rgba(255,255,255,0.05)' : 'none',
            }}>
              <span style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif' }}>{label}</span>
              <span style={{ fontSize: '13px', fontWeight: 500, color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'right', maxWidth: '240px' }}>{value}</span>
            </div>
          ))}
        </div>

        {/* Escrow breakdown */}
        <div style={{
          background: '#111010', borderRadius: '16px',
          border: '1px solid rgba(255,255,255,0.07)',
          overflow: 'hidden', marginBottom: '28px',
        }}>
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,0.05)',
          }}>
            <span style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif' }}>Secures booking now (20%)</span>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#4ADE80', fontFamily: 'Space Grotesk, sans-serif' }}>${deposit}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px' }}>
            <span style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', fontFamily: 'Space Grotesk, sans-serif' }}>Held until shoot confirmed (80%)</span>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'rgba(242,237,230,0.6)', fontFamily: 'Space Grotesk, sans-serif' }}>${escrow}</span>
          </div>
        </div>

        {/* Coinbase Pay CTA */}
        <button
          onClick={handleCoinbasePay}
          style={{
            width: '100%', padding: '17px 20px',
            borderRadius: '14px', border: 'none',
            background: '#0052FF', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
            fontSize: '16px', fontWeight: 700, color: '#FFFFFF',
            fontFamily: 'Space Grotesk, sans-serif',
            transition: 'background .15s',
            boxShadow: '0 4px 24px rgba(0,82,255,0.4)',
            marginBottom: '12px',
          }}
          onMouseEnter={e => (e.currentTarget as HTMLButtonElement).style.background = '#0043CC'}
          onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.background = '#0052FF'}
        >
          <CoinbaseLogo />
          Pay with Coinbase
        </button>

        {/* "I've sent payment" — shown after Coinbase Pay clicked */}
        {cbClicked && (
          <button
            onClick={handleConfirmSent}
            disabled={confirming}
            style={{
              width: '100%', padding: '15px 20px',
              borderRadius: '14px', border: '1px solid rgba(74,222,128,0.3)',
              background: 'rgba(74,222,128,0.07)', cursor: confirming ? 'not-allowed' : 'pointer',
              fontSize: '15px', fontWeight: 600, color: '#4ADE80',
              fontFamily: 'Space Grotesk, sans-serif',
              transition: 'all .15s',
              marginBottom: '12px',
              opacity: confirming ? 0.6 : 1,
            }}
          >
            {confirming ? 'Confirming…' : "I've sent payment ✓"}
          </button>
        )}

        {/* Other payment methods expander */}
        <button
          onClick={() => setShowOtherMethods(p => !p)}
          style={{
            width: '100%', padding: '12px',
            background: 'transparent', border: 'none', cursor: 'pointer',
            fontSize: '12px', color: 'rgba(242,237,230,0.5)',
            fontFamily: 'Space Grotesk, sans-serif',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
          }}
        >
          {showOtherMethods ? '↑ Hide' : 'Other payment methods'}
        </button>

        {showOtherMethods && payAddress && (
          <div style={{
            background: '#111010', borderRadius: '16px',
            border: '1px solid rgba(255,255,255,0.07)',
            padding: '20px', marginTop: '8px',
          }}>
            <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.65)', marginBottom: '18px', textAlign: 'center', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.65 }}>
              Send exactly <strong style={{ color: '#F2EDE6' }}>{payAmount ? payAmount.toFixed(2) : booking.total_amount.toFixed(2)} USDC</strong> on the Ethereum network to this address:
            </p>

            {/* QR Code */}
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '18px' }}>
              <div style={{ background: '#FFFFFF', padding: '14px', borderRadius: '12px' }}>
                <QRCodeSVG
                  value={payAddress}
                  size={180}
                  bgColor="#FFFFFF"
                  fgColor="#0A0908"
                  level="M"
                />
              </div>
            </div>

            {/* Address + copy */}
            <div
              onClick={copyAddress}
              style={{
                background: '#181717', borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.08)',
                padding: '12px 14px', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px',
              }}
            >
              <span style={{
                fontSize: '11px', color: 'rgba(242,237,230,0.6)', fontFamily: 'monospace',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {payAddress}
              </span>
              <span style={{ fontSize: '11px', color: copied ? '#4ADE80' : 'rgba(255,255,255,0.4)', fontFamily: 'Space Grotesk, sans-serif', flexShrink: 0, fontWeight: 600 }}>
                {copied ? 'Copied!' : 'Copy'}
              </span>
            </div>

            <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', marginTop: '12px', textAlign: 'center', fontFamily: 'Space Grotesk, sans-serif' }}>
              USDC on Ethereum only · wrong network = lost funds
            </p>

            {/* Confirm sent after manual payment too */}
            <button
              onClick={handleConfirmSent}
              disabled={confirming}
              style={{
                width: '100%', padding: '13px',
                borderRadius: '10px', border: '1px solid rgba(255,255,255,0.1)',
                background: 'transparent', cursor: confirming ? 'not-allowed' : 'pointer',
                fontSize: '13px', fontWeight: 600, color: 'rgba(242,237,230,0.6)',
                fontFamily: 'Space Grotesk, sans-serif', marginTop: '14px',
                opacity: confirming ? 0.6 : 1,
              }}
            >
              {confirming ? 'Confirming…' : "I've sent payment"}
            </button>
          </div>
        )}

        <p style={{
          fontSize: '11px', color: 'rgba(242,237,230,0.2)', textAlign: 'center',
          marginTop: '20px', lineHeight: 1.7, fontFamily: 'Space Grotesk, sans-serif',
        }}>
          Payment held safely by CollabX until shoot is confirmed by both parties.
          <br />Questions? <Link href="/messages" style={{ color: 'rgba(242,237,230,0.55)' }}>Contact support</Link>
        </p>
      </div>
    </div>
  )
}
