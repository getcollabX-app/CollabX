import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getStripe } from '@/lib/stripe'
import { sendEmail, emailTemplate } from '@/lib/email'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  console.log('Stripe webhook received')
  const rawBody = await req.text()
  const sig = req.headers.get('stripe-signature') ?? ''
  const secret = process.env.STRIPE_WEBHOOK_SECRET

  if (!secret) {
    console.error('Webhook error: STRIPE_WEBHOOK_SECRET not configured')
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })
  }

  let event
  try {
    event = getStripe().webhooks.constructEvent(rawBody, sig, secret)
  } catch (err: any) {
    console.error('Stripe webhook signature error:', err.message)
    return NextResponse.json({ error: `Signature verification failed: ${err.message}` }, { status: 400 })
  }

  console.log('Stripe webhook signature verified successfully, event type:', event.type)

  if (event.type !== 'checkout.session.completed') {
    return NextResponse.json({ received: true })
  }

  const session = event.data.object
  const { purchase_id, type, reference_id, quantity } = session.metadata ?? {}

  if (!purchase_id || !type) {
    console.error('Webhook error: missing metadata on session', session.id)
    return NextResponse.json({ error: 'Missing metadata' }, { status: 400 })
  }

  // Mark purchase as completed
  const { error: purchaseErr } = await supabase
    .from('purchases')
    .update({ status: 'completed', stripe_session_id: session.id })
    .eq('id', purchase_id)
  if (purchaseErr) console.error('Webhook error: failed to update purchase', purchase_id, purchaseErr)
  else console.log('Updated purchases:', purchase_id, 'status: completed')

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
    const { error: bookingErr } = await supabase
      .from('bookings')
      .update({ payment_status: 'paid' })
      .eq('id', reference_id)
    if (bookingErr) console.error('Webhook error: failed to update booking payment_status for:', reference_id, bookingErr)
    else console.log('Updated bookings payment_status for:', reference_id)

    // Notify creator of new booking request
    const { data: booking } = await supabase
      .from('bookings')
      .select('creator_id')
      .eq('id', reference_id)
      .single()
    if (booking?.creator_id) {
      const { data: adminData } = await supabase.auth.admin.getUserById(booking.creator_id)
      const creatorEmail = adminData?.user?.email
      if (creatorEmail) {
        await sendEmail(
          creatorEmail,
          'New booking request',
          emailTemplate(
            'New booking request',
            'You have a new booking request. Check your Bookings tab to respond.',
            'View Booking',
            'https://collabxapp.com/bookings',
          ),
        )
      }
    }
  }

  if (type === 'boost_credits') {
    const qty = parseInt(quantity ?? '0', 10)
    if (qty > 0 && reference_id) {
      const { data: listing } = await supabase
        .from('creator_listings')
        .select('boost_credits')
        .eq('profile_id', reference_id)
        .single()

      const { error: creditsErr } = await supabase
        .from('creator_listings')
        .update({ boost_credits: (listing?.boost_credits ?? 0) + qty })
        .eq('profile_id', reference_id)
      if (creditsErr) console.error('Webhook error: failed to update boost_credits for:', reference_id, creditsErr)
      else console.log('Updated boost_credits for:', reference_id, '+', qty)

      const { data: adminData } = await supabase.auth.admin.getUserById(reference_id)
      const userEmail = adminData?.user?.email
      if (userEmail) {
        await sendEmail(
          userEmail,
          'Credits purchased',
          emailTemplate(
            'Purchase confirmed',
            'Your credits have been added to your account.',
            'View Balance',
            'https://collabxapp.com/profile',
          ),
        )
      }
    }
  }

  if (type === 'content_access') {
    const { data: purchase } = await supabase
      .from('purchases')
      .select('user_id')
      .eq('id', purchase_id)
      .single()

    if (purchase?.user_id && reference_id) {
      const { error: accessErr } = await supabase
        .from('content_access')
        .upsert(
          { user_id: purchase.user_id, creator_id: reference_id, granted_at: new Date().toISOString() },
          { onConflict: 'user_id,creator_id' },
        )
      if (accessErr) console.error('Webhook error: failed to grant content_access for:', reference_id, accessErr)
      else console.log('Granted content_access:', purchase.user_id, '→', reference_id)

      const { data: adminData } = await supabase.auth.admin.getUserById(purchase.user_id)
      const userEmail = adminData?.user?.email
      if (userEmail) {
        await sendEmail(
          userEmail,
          'Content unlocked',
          emailTemplate(
            'Content unlocked',
            'You now have access to the exclusive content.',
            'View Content',
            'https://collabxapp.com/discover',
          ),
        )
      }
    }
  }

  return NextResponse.json({ received: true })
}
