import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getStripe } from '@/lib/stripe'
import { sendEmail, emailTemplate } from '@/lib/email'
import { createNotification } from '@/lib/notify'
import { sendPushToUser } from '@/lib/sendPush'
import { deliverBookingNotification } from '@/lib/server/bookingNotifications'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

type Settlement = {
  settled: boolean
  duplicate: boolean
  type: string
  user_id: string
  reference_id: string | null
  quantity: number | null
  product_code?: string | null
}

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })

  let event
  try {
    event = getStripe().webhooks.constructEvent(await req.text(), req.headers.get('stripe-signature') ?? '', secret)
  } catch (error: any) {
    return NextResponse.json({ error: `Signature verification failed: ${error.message}` }, { status: 400 })
  }

  if (event.type !== 'checkout.session.completed') return NextResponse.json({ received: true })
  const session = event.data.object
  const purchaseId = session.metadata?.purchase_id
  if (!purchaseId || session.payment_status !== 'paid' || session.amount_total == null) {
    return NextResponse.json({ error: 'Invalid completed session' }, { status: 400 })
  }

  const { data, error } = await supabaseAdmin.rpc('settle_stripe_purchase' as any, {
    p_event_id: event.id,
    p_session_id: session.id,
    p_purchase_id: purchaseId,
    p_amount_cents: session.amount_total,
  } as any)
  if (error) {
    console.error('Stripe settlement failed', event.id, error)
    return NextResponse.json({ error: 'Settlement failed' }, { status: 500 })
  }

  const result = data as unknown as Settlement
  if (!result.settled) return NextResponse.json({ received: true, duplicate: true })

  if (result.type === 'token_purchase') {
    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(result.user_id)
    const amount = result.quantity ?? 0
    await Promise.allSettled([
      authData?.user?.email ? sendEmail(authData.user.email, 'Tokens added to your CollabX account', emailTemplate('Tokens added', `Your ${amount} tokens have been added and are ready to use.`, 'Go to Feed', 'https://collabxapp.com/feed')) : Promise.resolve(),
      createNotification(supabaseAdmin, { userId: result.user_id, type: 'coins', title: 'Tokens added', body: `+${amount} tokens added to your account`, referenceType: 'token_purchase', referenceId: purchaseId }),
      sendPushToUser(supabaseAdmin, result.user_id, { title: 'You earned coins', body: `+${amount} tokens`, url: '/me/earnings' }),
    ])
  }

  if (result.type === 'booking' && result.reference_id) {
    const { data: booking } = await supabaseAdmin.from('booking_requests').select('id,booker_id,creator_id,conversation_id').eq('id', result.reference_id).maybeSingle()
    if (booking) await Promise.allSettled([
      deliverBookingNotification(supabaseAdmin, { event: 'paid', eventId: booking.id, recipientId: booking.creator_id, conversationId: booking.conversation_id }),
      deliverBookingNotification(supabaseAdmin, { event: 'confirmed', eventId: booking.id, recipientId: booking.booker_id, conversationId: booking.conversation_id }),
    ])
  }

  if (result.type === 'superlikes' || result.type === 'boosts' || result.type === 'gold') {
    const label = result.type === 'superlikes'
      ? `${result.quantity ?? 0} superlikes added`
      : result.type === 'boosts'
        ? `${result.quantity ?? 0} boost${result.quantity === 1 ? '' : 's'} added`
        : 'CollabX Gold activated'
    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(result.user_id)
    await Promise.allSettled([
      createNotification(supabaseAdmin, {
        userId: result.user_id,
        type: 'purchase',
        title: 'Purchase confirmed',
        body: label,
        referenceType: result.type,
        referenceId: purchaseId,
      }),
      sendPushToUser(supabaseAdmin, result.user_id, { title: 'Purchase confirmed', body: label, url: result.type === 'gold' ? '/likes' : '/discover' }),
      authData?.user?.email
        ? sendEmail(authData.user.email, 'Your CollabX purchase is ready', emailTemplate('Purchase confirmed', label, 'Open CollabX', result.type === 'gold' ? 'https://collabxapp.com/likes' : 'https://collabxapp.com/discover'))
        : Promise.resolve(),
    ])
  }

  return NextResponse.json({ received: true })
}
