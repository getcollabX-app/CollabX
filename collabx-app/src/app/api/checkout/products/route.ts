import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getStripe } from '@/lib/stripe'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

const RETURN_PATHS = new Set(['/discover', '/feed', '/likes', '/profile', '/me/dashboard'])

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token)
    const userId = authData.user?.id
    if (authError || !userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { productCode, returnPath } = await req.json()
    if (typeof productCode !== 'string' || !RETURN_PATHS.has(returnPath)) {
      return NextResponse.json({ error: 'Invalid checkout request' }, { status: 400 })
    }

    const { data: product, error: productError } = await supabaseAdmin
      .from('monetization_products' as any)
      .select('id,code,display_name,purchase_type,price_cents,quantity,boost_minutes,access_days')
      .eq('code', productCode)
      .eq('active', true)
      .maybeSingle()
    if (productError || !product) return NextResponse.json({ error: 'Product unavailable' }, { status: 404 })

    const { data: purchase, error: purchaseError } = await supabaseAdmin
      .from('purchases')
      .insert({
        user_id: userId,
        type: product.purchase_type,
        reference_id: product.id,
        amount_cents: product.price_cents,
        quantity: product.quantity,
        status: 'pending',
      } as any)
      .select('id')
      .single()
    if (purchaseError || !purchase) return NextResponse.json({ error: 'Failed to create purchase' }, { status: 500 })

    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://collabxapp.com'
    let session
    try {
      session = await getStripe().checkout.sessions.create({
        mode: 'payment',
        line_items: [{
          price_data: {
            currency: 'usd',
            unit_amount: product.price_cents,
            product_data: {
              name: product.display_name,
              description: product.purchase_type === 'gold'
                ? '30 days of CollabX Gold access'
                : product.purchase_type === 'boosts'
                  ? `${product.quantity} boost${product.quantity === 1 ? '' : 's'} · ${product.boost_minutes} minutes each`
                  : `${product.quantity} CollabX superlikes`,
            },
          },
          quantity: 1,
        }],
        metadata: { purchase_id: purchase.id },
        success_url: `${appUrl}${returnPath}?purchase=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appUrl}${returnPath}?purchase=cancelled`,
      })
    } catch (error) {
      await supabaseAdmin.from('purchases').update({ status: 'failed' }).eq('id', purchase.id).eq('status', 'pending')
      throw error
    }

    const { error: sessionSaveError } = await supabaseAdmin
      .from('purchases')
      .update({ stripe_session_id: session.id })
      .eq('id', purchase.id)
      .eq('status', 'pending')
    if (sessionSaveError) {
      await getStripe().checkout.sessions.expire(session.id).catch(() => {})
      await supabaseAdmin.from('purchases').update({ status: 'failed' }).eq('id', purchase.id)
      return NextResponse.json({ error: 'Failed to prepare checkout' }, { status: 500 })
    }

    return NextResponse.json({ url: session.url })
  } catch (error: any) {
    console.error('Product checkout error', error)
    return NextResponse.json({ error: 'Checkout failed' }, { status: 500 })
  }
}
