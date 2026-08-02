import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createHmac } from 'crypto'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

function sortObjectDeep(obj: Record<string, any>): Record<string, any> {
  return Object.keys(obj).sort().reduce<Record<string, any>>((acc, key) => {
    acc[key] = obj[key]
    return acc
  }, {})
}

function verifyIpnSignature(body: Record<string, any>, signature: string, secret: string): boolean {
  const sorted = sortObjectDeep(body)
  const hmac = createHmac('sha512', secret)
  hmac.update(JSON.stringify(sorted))
  return hmac.digest('hex') === signature
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text()
  const signature = req.headers.get('x-nowpayments-sig') ?? ''
  const secret = process.env.NOWPAYMENTS_IPN_SECRET ?? ''

  if (!secret) return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 503 })

  let payload: Record<string, any>
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (!verifyIpnSignature(payload, signature, secret)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  const { payment_status, order_id, payment_id } = payload

  const isSuccess = payment_status === 'finished' || payment_status === 'confirmed'
  const isFailed = payment_status === 'failed' || payment_status === 'expired'

  if (!order_id || (!isSuccess && !isFailed)) {
    return NextResponse.json({ received: true })
  }
  const knownOrder = order_id.startsWith('booking-') || order_id.startsWith('subscription:')
  if (!knownOrder) return NextResponse.json({ error: 'Unknown order' }, { status: 400 })

  if (isSuccess) {
    if (!payment_id) return NextResponse.json({ error: 'Missing payment id' }, { status: 400 })
    const { error: eventError } = await supabase.from('payment_events').insert({ provider: 'nowpayments', event_id: String(payment_id), provider_payment_id: String(payment_id) })
    if (eventError?.code === '23505') return NextResponse.json({ received: true, duplicate: true })
    if (eventError) return NextResponse.json({ error: 'Failed to claim payment event' }, { status: 500 })
  }

  if (order_id.startsWith('booking-')) {
    const bookingId = order_id.replace('booking-', '')

    if (isSuccess) {
      const { error } = await supabase
        .from('bookings')
        .update({ payment_status: 'paid' })
        .eq('id', bookingId)
      if (error) {
        await supabase.from('payment_events').delete().eq('provider', 'nowpayments').eq('event_id', String(payment_id))
        return NextResponse.json({ error: 'Booking settlement failed' }, { status: 500 })
      }
    } else if (isFailed) {
      await supabase
        .from('bookings')
        .update({ status: 'cancelled' })
        .eq('id', bookingId)
    }
  }

  if (order_id.startsWith('subscription:')) {
    const [, creatorId, subscriberId] = order_id.split(':')

    if (isSuccess) {
      const nextBilling = new Date()
      nextBilling.setMonth(nextBilling.getMonth() + 1)

      const { error } = await supabase.from('subscriptions').upsert({
        creator_id: creatorId,
        subscriber_id: subscriberId,
        active: true,
        started_at: new Date().toISOString(),
        next_billing_date: nextBilling.toISOString(),
      }, { onConflict: 'creator_id,subscriber_id' })
      if (error) {
        await supabase.from('payment_events').delete().eq('provider', 'nowpayments').eq('event_id', String(payment_id))
        return NextResponse.json({ error: 'Subscription settlement failed' }, { status: 500 })
      }
    }
  }

  return NextResponse.json({ received: true })
}
