import { NextRequest, NextResponse } from 'next/server'

const NOWPAYMENTS_API = 'https://api.nowpayments.io/v1/invoice'
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://collabxapp.com'

export async function POST(req: NextRequest) {
  try {
    const { creatorId, subscriberId, creatorName, monthlyRate } = await req.json()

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
        order_id: `subscription-${creatorId}-${subscriberId}`,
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
