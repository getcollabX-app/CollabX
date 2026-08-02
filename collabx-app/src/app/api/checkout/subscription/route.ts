import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const NOWPAYMENTS_API = 'https://api.nowpayments.io/v1/invoice'
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://collabxapp.com'
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { data: authData } = await supabase.auth.getUser(token)
    const subscriberId = authData.user?.id
    if (!subscriberId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { creatorId } = await req.json()
    const { data: creator } = await supabase.from('profiles').select('display_name,subscription_price').eq('id', creatorId).maybeSingle()
    const creatorName = creator?.display_name ?? 'Creator'
    const monthlyRate = creator?.subscription_price

    if (!creatorId || !subscriberId || !monthlyRate) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const apiKey = process.env.NOWPAYMENTS_API_KEY
    if (!apiKey) {
      return NextResponse.json({ error: 'Payment not configured' }, { status: 503 })
    }

    const res = await fetch(NOWPAYMENTS_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        price_amount: monthlyRate,
        price_currency: 'usd',
        order_id: `subscription:${creatorId}:${subscriberId}`,
        order_description: `The Vault — ${creatorName} (monthly)`,
        ipn_callback_url: `${APP_URL}/api/webhooks/nowpayments`,
        success_url: `${APP_URL}/profile/${creatorId}?subscription=success`,
        cancel_url: `${APP_URL}/profile/${creatorId}`,
      }),
    })

    if (!res.ok) {
      const err = await res.text()
      return NextResponse.json({ error: `NOWPayments error: ${err}` }, { status: 502 })
    }

    const data = await res.json()

    return NextResponse.json({
      invoiceId: data.id,
      hostedUrl: data.invoice_url,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
