import { NextResponse } from 'next/server'

export async function POST() {
  return NextResponse.json({ error: 'Endpoint removed. Use /api/webhooks/nowpayments' }, { status: 410 })
}
