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
    const { creatorId, fanId, returnPath } = await req.json()

    if (!creatorId || !fanId || !returnPath) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const { data: creator, error: creatorErr } = await supabase
      .from('profiles')
      .select('display_name, content_unlock_price')
      .eq('id', creatorId)
      .single()

    if (creatorErr || !creator) {
      return NextResponse.json({ error: 'Creator not found' }, { status: 404 })
    }

    const price = creator.content_unlock_price as number | null
    if (!price || price <= 0) {
      return NextResponse.json({ error: 'Creator has not set a vault price' }, { status: 400 })
    }

    const creatorName = (creator.display_name as string | null) ?? 'Creator'
    const amountCents = Math.round(price * 100)

    const origin =
      req.headers.get('origin') ??
      process.env.NEXT_PUBLIC_SITE_URL ??
      process.env.NEXT_PUBLIC_APP_URL ??
      'https://collabxapp.com'

    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'usd',
            unit_amount: amountCents,
            product_data: {
              name: `${creatorName}'s Vault — 30 Day Access`,
              description: 'Unlock all exclusive content for 30 days',
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        type: 'vault_subscription',
        fan_id: fanId,
        creator_id: creatorId,
        amount_cents: String(amountCents),
      },
      success_url: `${origin}${returnPath}?vault=success&creator=${creatorId}`,
      cancel_url: `${origin}${returnPath}?vault=cancelled`,
    })

    return NextResponse.json({ url: session.url })
  } catch (e: any) {
    console.error('Vault checkout error:', e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
