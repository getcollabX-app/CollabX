import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getStripe } from '@/lib/stripe'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { data: authData, error: authError } = await supabase.auth.getUser(token)
    const userId = authData.user?.id
    if (authError || !userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { type, referenceId, returnPath } = await req.json()
    let amountCents: number
    let quantity: number | null = null
    let description: string

    if (!type || !returnPath || !returnPath.startsWith('/') || returnPath.startsWith('//')) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (type === 'likes_access') {
      amountCents = 499
      description = 'See who likes you on CollabX'
    } else if (type === 'booking' && referenceId) {
      const [{ data: request }, { data: booking }] = await Promise.all([
        supabase.from('booking_requests').select('booker_id, amount, status').eq('id', referenceId).maybeSingle(),
        supabase.from('bookings').select('booker_id, total_amount, counter_offer_fee, payment_status').eq('id', referenceId).maybeSingle(),
      ])
      if (request) {
        if (request.booker_id !== userId || request.status !== 'accepted') return NextResponse.json({ error: 'Booking is not payable' }, { status: 403 })
        amountCents = Math.round(Number(request.amount) * 1.06 * 100)
      } else if (booking) {
        if (booking.booker_id !== userId || booking.payment_status === 'paid') return NextResponse.json({ error: 'Booking is not payable' }, { status: 403 })
        amountCents = Math.round(Number(booking.counter_offer_fee ?? booking.total_amount) * 1.08 * 100)
      } else return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
      description = 'CollabX booking'
    } else {
      return NextResponse.json({ error: 'Unsupported checkout type' }, { status: 400 })
    }

    const origin =
      process.env.NEXT_PUBLIC_APP_URL ??
      'https://collabxapp.com'

    const { data: purchase, error: purchaseErr } = await supabase
      .from('purchases')
      .insert({
        user_id: userId,
        type,
        reference_id: referenceId ?? null,
        amount_cents: amountCents,
        quantity,
        status: 'pending',
      })
      .select('id')
      .single()

    if (purchaseErr || !purchase) {
      console.error('Purchase insert error:', purchaseErr)
      return NextResponse.json({ error: 'Failed to create purchase record' }, { status: 500 })
    }

    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: { name: description },
            unit_amount: amountCents,
          },
          quantity: 1,
        },
      ],
      success_url: `${origin}${returnPath}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}${returnPath}?payment=cancelled`,
      metadata: {
        purchase_id: purchase.id,
        type,
        reference_id: referenceId ?? '',
      },
    })

    // Store session ID on the purchase row for traceability
    await supabase
      .from('purchases')
      .update({ stripe_session_id: session.id })
      .eq('id', purchase.id)

    return NextResponse.json({ url: session.url })
  } catch (e: any) {
    console.error('Checkout error:', e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
