import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getStripe } from '@/lib/stripe'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  const rawBody = await req.text()
  const sig = req.headers.get('stripe-signature') ?? ''
  const secret = process.env.STRIPE_WEBHOOK_SECRET

  if (!secret) {
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })
  }

  let event
  try {
    event = getStripe().webhooks.constructEvent(rawBody, sig, secret)
  } catch (err: any) {
    console.error('Stripe webhook signature error:', err.message)
    return NextResponse.json({ error: `Signature verification failed: ${err.message}` }, { status: 400 })
  }

  if (event.type !== 'checkout.session.completed') {
    return NextResponse.json({ received: true })
  }

  const session = event.data.object
  const { purchase_id, type, reference_id, quantity } = session.metadata ?? {}

  if (!purchase_id || !type) {
    console.error('Stripe webhook: missing metadata on session', session.id)
    return NextResponse.json({ error: 'Missing metadata' }, { status: 400 })
  }

  // Mark purchase as completed
  await supabase
    .from('purchases')
    .update({ status: 'completed', stripe_session_id: session.id })
    .eq('id', purchase_id)

  // Increment fan's lifetime_spend for tier calculation
  const { data: spendRow } = await supabase
    .from('purchases')
    .select('user_id, amount_cents')
    .eq('stripe_session_id', session.id)
    .single()

  if (spendRow?.user_id) {
    await supabase.rpc('increment_lifetime_spend', {
      user_id: spendRow.user_id,
      amount: (spendRow.amount_cents ?? 0) / 100,
    })
  }

  if (type === 'booking') {
    await supabase
      .from('bookings')
      .update({ payment_status: 'paid' })
      .eq('id', reference_id)
  }

  if (type === 'boost_credits') {
    const qty = parseInt(quantity ?? '0', 10)
    if (qty > 0 && reference_id) {
      const { data: listing } = await supabase
        .from('creator_listings')
        .select('boost_credits')
        .eq('profile_id', reference_id)
        .single()

      await supabase
        .from('creator_listings')
        .update({ boost_credits: (listing?.boost_credits ?? 0) + qty })
        .eq('profile_id', reference_id)
    }
  }

  if (type === 'content_access') {
    const { data: purchase } = await supabase
      .from('purchases')
      .select('user_id')
      .eq('id', purchase_id)
      .single()

    if (purchase?.user_id && reference_id) {
      await supabase
        .from('content_access')
        .upsert(
          { user_id: purchase.user_id, creator_id: reference_id, granted_at: new Date().toISOString() },
          { onConflict: 'user_id,creator_id' },
        )
    }
  }

  return NextResponse.json({ received: true })
}
