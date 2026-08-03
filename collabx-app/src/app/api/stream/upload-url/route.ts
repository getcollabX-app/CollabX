import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

const encodeMetadata = (value: string) => Buffer.from(value, 'utf8').toString('base64')

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { data, error } = await supabaseAdmin.auth.getUser(token)
    const userId = data.user?.id
    if (error || !userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const uploadLength = req.headers.get('upload-length')
    if (!uploadLength || !/^\d+$/.test(uploadLength) || Number(uploadLength) <= 0) {
      return NextResponse.json({ error: 'Invalid upload length' }, { status: 400 })
    }

    const clientMetadata = req.headers.get('upload-metadata')
    const enforcedMetadata = [
      clientMetadata,
      `maxDurationSeconds ${encodeMetadata('3600')}`,
      `creator ${encodeMetadata(userId)}`,
    ].filter(Boolean).join(',')

    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/stream?direct_user=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.CLOUDFLARE_STREAM_TOKEN}`,
          'Tus-Resumable': '1.0.0',
          'Upload-Length': uploadLength,
          'Upload-Metadata': enforcedMetadata,
        },
      },
    )

    const location = response.headers.get('location')
    if (!response.ok || !location) {
      console.error('Cloudflare TUS creation failed', response.status)
      return NextResponse.json({ error: 'Failed to create upload' }, { status: 502 })
    }

    return new NextResponse(null, {
      status: 201,
      headers: {
        Location: location,
        'Tus-Resumable': '1.0.0',
        'Access-Control-Expose-Headers': 'Location,Tus-Resumable',
      },
    })
  } catch (error) {
    console.error('Stream upload creation failed', error)
    return NextResponse.json({ error: 'Failed to create upload' }, { status: 500 })
  }
}
