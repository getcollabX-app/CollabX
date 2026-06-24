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
    const { packageId, customAmount, userId, returnPath } = await req.json()

    if (!userId || !returnPath) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const origin =
      req.headers.get('origin') ??
      process.env.NEXT_PUBLIC_APP_URL ??
      'https://collabxapp.com'

    if (customAmount !== undefined) {
      const amount = typeof customAmount === 'string' ? parseInt(customAmount, 10) : Number(customAmount)
      if (!Number.isInteger(amount) || amount < 100) {
        return NextResponse.json({ error: 'Custom amount must be an integer >= 100' }, { status: 400 })
      }
      const priceCents = Math.round(amount * 0.014 * 100)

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
          type: 'token_purchase',
          user_id: userId,
          token_amount: String(amount),
          package_id: 'custom',
        },
        success_url: `${origin}${returnPath}?tokens=success`,
        cancel_url: `${origin}${returnPath}?tokens=cancelled`,
      })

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
        type: 'token_purchase',
        user_id: userId,
        token_amount: String(pkg.token_amount),
        package_id: packageId,
      },
      success_url: `${origin}${returnPath}?tokens=success`,
      cancel_url: `${origin}${returnPath}?tokens=cancelled`,
    })

    return NextResponse.json({ url: session.url })
  } catch (e: any) {
    console.error('Token checkout error:', e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
