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
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token)
  const userId = authData.user?.id
  if (authError || !userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { sessionId } = await req.json()
  if (typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) {
    return NextResponse.json({ error: 'Invalid checkout session' }, { status: 400 })
  }

  const session = await getStripe().checkout.sessions.retrieve(sessionId)
  const purchaseId = session.metadata?.purchase_id
  if (!purchaseId || session.payment_status !== 'paid' || session.amount_total == null) {
    return NextResponse.json({ status: session.payment_status === 'paid' ? 'invalid' : 'pending' }, { status: 202 })
  }

  const { data: purchase } = await supabaseAdmin.from('purchases').select('id,user_id').eq('id', purchaseId).eq('stripe_session_id', session.id).maybeSingle()
  if (!purchase || purchase.user_id !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { data, error } = await supabaseAdmin.rpc('settle_stripe_purchase' as any, {
    p_event_id: `checkout-return:${session.id}`,
    p_session_id: session.id,
    p_purchase_id: purchaseId,
    p_amount_cents: session.amount_total,
  } as any)
  if (error) {
    console.error('Checkout return settlement failed', session.id, error)
    return NextResponse.json({ error: 'Settlement failed' }, { status: 500 })
  }

  const result = data as unknown as StripeSettlement
  await deliverStripeSettlementNotifications(supabaseAdmin, result, purchaseId)
  return NextResponse.json({ status: 'complete', purchase: { type: result.type, quantity: result.quantity, productCode: result.product_code ?? null } })
}
