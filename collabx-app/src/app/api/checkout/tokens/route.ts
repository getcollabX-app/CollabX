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
    const { packageId, customAmount, returnPath } = await req.json()

    if (!returnPath || !returnPath.startsWith('/') || returnPath.startsWith('//')) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const origin =
      process.env.NEXT_PUBLIC_APP_URL ??
      'https://collabxapp.com'

    if (customAmount !== undefined) {
      const amount = typeof customAmount === 'string' ? parseInt(customAmount, 10) : Number(customAmount)
      if (!Number.isInteger(amount) || amount < 100) {
        return NextResponse.json({ error: 'Custom amount must be an integer >= 100' }, { status: 400 })
      }
      const priceCents = Math.round(amount * 0.014 * 100)

      const { data: purchase, error: purchaseError } = await supabase.from('purchases').insert({ user_id: userId, type: 'token_purchase', amount_cents: priceCents, quantity: amount, status: 'pending' }).select('id').single()
      if (purchaseError || !purchase) return NextResponse.json({ error: 'Failed to create purchase record' }, { status: 500 })
      const session = await getStripe().checkout.sessions.create({
        mode: 'payment',
        line_items: [
          {
            price_data: {
              currency: 'usd',
              unit_amount: priceCents,
              product_data: {
                name: `${amount} Tokens — CollabX`,
                description: `Custom token purchase: ${amount} tokens`,
              },
            },
            quantity: 1,
          },
        ],
        metadata: {
          purchase_id: purchase.id,
        },
        success_url: `${origin}${returnPath}?tokens=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${returnPath}?tokens=cancelled`,
      })

      await supabase.from('purchases').update({ stripe_session_id: session.id }).eq('id', purchase.id)

      return NextResponse.json({ url: session.url })
    }

    if (!packageId) {
      return NextResponse.json({ error: 'Missing packageId or customAmount' }, { status: 400 })
    }

    const { data: pkg, error: pkgErr } = await (supabase as any)
      .from('token_packages')
      .select('token_amount, price_cents, label')
      .eq('id', packageId)
      .single()

    if (pkgErr || !pkg) {
      console.error('Token checkout: package not found', packageId, pkgErr)
      return NextResponse.json({ error: 'Package not found' }, { status: 404 })
    }

    const { data: purchase, error: purchaseError } = await supabase.from('purchases').insert({ user_id: userId, type: 'token_purchase', reference_id: packageId, amount_cents: pkg.price_cents, quantity: pkg.token_amount, status: 'pending' }).select('id').single()
    if (purchaseError || !purchase) return NextResponse.json({ error: 'Failed to create purchase record' }, { status: 500 })
    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'usd',
            unit_amount: pkg.price_cents,
            product_data: {
              name: `${pkg.label ?? `${pkg.token_amount} Tokens`} — CollabX Tokens`,
              description: `Token amount: ${pkg.token_amount}`,
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        purchase_id: purchase.id,
      },
      success_url: `${origin}${returnPath}?tokens=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}${returnPath}?tokens=cancelled`,
    })

    await supabase.from('purchases').update({ stripe_session_id: session.id }).eq('id', purchase.id)

    return NextResponse.json({ url: session.url })
  } catch (e: any) {
    console.error('Token checkout error:', e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
