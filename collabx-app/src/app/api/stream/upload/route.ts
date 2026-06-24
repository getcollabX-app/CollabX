import { NextRequest, NextResponse } from 'next/server'

export const maxDuration = 600

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const videoBlob = formData.get('video') as File | null
    if (!videoBlob) {
      return NextResponse.json({ error: 'No video file provided' }, { status: 400 })
    }

    const cfFormData = new FormData()
    cfFormData.append('file', videoBlob, videoBlob.name || 'reel.mp4')

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10 * 60 * 1000)

    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/stream`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.CLOUDFLARE_STREAM_TOKEN}`,
        },
        body: cfFormData,
        signal: controller.signal,
      },
    )
    clearTimeout(timeout)

    const data = await response.json()

    if (!data.success) {
      console.error('Cloudflare Stream upload failed:', data.errors)
      return NextResponse.json({ error: 'Upload failed', details: data.errors }, { status: 500 })
    }

    const uid = data.result.uid
    return NextResponse.json({
      uid,
      hlsUrl: `https://videodelivery.net/${uid}/manifest/video.m3u8`,
      thumbnailUrl: `https://videodelivery.net/${uid}/thumbnails/thumbnail.jpg`,
    })
  } catch (e: any) {
    console.error('Stream upload error:', e)
    return NextResponse.json({ error: e.message ?? 'Upload failed' }, { status: 500 })
  }
}
