import { NextResponse } from 'next/server'

export async function POST() {
  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/stream/direct_upload`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.CLOUDFLARE_STREAM_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ maxDurationSeconds: 3600, requireSignedURLs: false }),
      },
    )
    const data = await res.json()
    if (!data.success) {
      console.error('Cloudflare direct_upload error:', data.errors)
      return NextResponse.json({ error: 'Failed to create upload URL' }, { status: 500 })
    }
    return NextResponse.json({ uid: data.result.uid, uploadURL: data.result.uploadURL })
  } catch (e: any) {
    console.error('upload-url route error:', e)
    return NextResponse.json({ error: e.message ?? 'Failed' }, { status: 500 })
  }
}
