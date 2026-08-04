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

  // This is the client-side settlement fallback — the only thing standing between
  // "the webhook didn't fire" and a payment that silently never settles. An
  // uncaught throw here (e.g. Stripe API hiccup, or a session created under a
  // different key than the one configured now) used to fall through as a bare
  // Next.js 500 with nothing logged, indistinguishable from "still pending" to
  // the polling client — which is exactly what "I paid and nothing happened"
  // looks like from the user's side. Every failure path below is now logged
  // with the session id so a real failure is diagnosable, not silent.
  let session
  try {
    session = await getStripe().checkout.sessions.retrieve(sessionId)
  } catch (e: any) {
    console.error('[checkout/status] Stripe session retrieve failed', sessionId, e?.message ?? e)
    return NextResponse.json({ error: 'Could not verify payment with Stripe', detail: e?.message }, { status: 502 })
  }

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
    console.error('[checkout/status] settlement RPC failed', session.id, purchaseId, error)
    return NextResponse.json({ error: 'Settlement failed', detail: error.message }, { status: 500 })
  }

  const result = data as unknown as StripeSettlement
  try {
    await deliverStripeSettlementNotifications(supabaseAdmin, result, purchaseId)
  } catch (e: any) {
    // Settlement itself already succeeded (booking is confirmed, earnings are
    // credited) — a notification failure here must not report this payment as
    // failed back to the client.
    console.error('[checkout/status] settlement notification failed (settlement itself succeeded)', session.id, e?.message ?? e)
  }
  return NextResponse.json({ status: 'complete', purchase: { type: result.type, quantity: result.quantity, productCode: result.product_code ?? null } })
}
