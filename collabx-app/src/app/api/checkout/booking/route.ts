import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const NOWPAYMENTS_API = 'https://api.nowpayments.io/v1/payment'
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://collabxapp.com'
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { data: authData } = await supabase.auth.getUser(token)
    if (!authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { bookingId } = await req.json()
    const { data: booking } = await supabase.from('bookings').select('booker_id,total_amount,content_type,shoot_date,payment_status').eq('id', bookingId).maybeSingle()
    if (!booking || booking.booker_id !== authData.user.id || booking.payment_status === 'paid') return NextResponse.json({ error: 'Booking is not payable' }, { status: 403 })
    const totalAmount = booking.total_amount
    const contentType = booking.content_type
    const shootDate = booking.shoot_date

    if (!bookingId || !totalAmount || Number(totalAmount) <= 0) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const apiKey = process.env.NOWPAYMENTS_API_KEY
    if (!apiKey) {
      return NextResponse.json({ error: 'Payment not configured' }, { status: 503 })
    }

    const res = await fetch(NOWPAYMENTS_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        price_amount: totalAmount,
        price_currency: 'usd',
        pay_currency: 'usdceth',
        order_id: `booking-${bookingId}`,
        order_description: `CollabX Booking — ${contentType} on ${shootDate}`,
        ipn_callback_url: `${APP_URL}/api/webhooks/nowpayments`,
      }),
    })

    if (!res.ok) {
      const err = await res.text()
      return NextResponse.json({ error: `NOWPayments error: ${err}` }, { status: 502 })
    }

    const data = await res.json()

    return NextResponse.json({
      paymentId: data.payment_id,
      payAddress: data.pay_address,
      payAmount: data.pay_amount,
      payCurrency: data.pay_currency,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
