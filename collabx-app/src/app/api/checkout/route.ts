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
    const { type, referenceId, amountCents, quantity, description, returnPath, userId } = await req.json()

    if (!type || !amountCents || !description || !returnPath || !userId) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const origin =
      req.headers.get('origin') ??
      process.env.NEXT_PUBLIC_APP_URL ??
      'https://collabxapp.com'

    const { data: purchase, error: purchaseErr } = await supabase
      .from('purchases')
      .insert({
        user_id: userId,
        type,
        reference_id: referenceId ?? null,
        amount_cents: amountCents,
        quantity: quantity ?? null,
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
      success_url: `${origin}${returnPath}?payment=success`,
      cancel_url: `${origin}${returnPath}?payment=cancelled`,
      metadata: {
        purchase_id: purchase.id,
        type,
        reference_id: referenceId ?? '',
        quantity: quantity?.toString() ?? '',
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
