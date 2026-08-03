import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getStripe } from '@/lib/stripe'
import { deliverStripeSettlementNotifications, type StripeSettlement } from '@/lib/server/stripeSettlementNotifications'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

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

  const result = data as unknown as StripeSettlement
  if (!result.settled) return NextResponse.json({ received: true, duplicate: true })
  await deliverStripeSettlementNotifications(supabaseAdmin, result, purchaseId)

  return NextResponse.json({ received: true })
}
