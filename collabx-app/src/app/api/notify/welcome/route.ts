import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { sendEmail, emailTemplate } from '@/lib/email'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return NextResponse.json({ ok: false }, { status: 401 })
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token)
  const user = authData.user
  if (authError || !user?.email) return NextResponse.json({ ok: false }, { status: 401 })
  const [{ data: profile }, { data: listing }] = await Promise.all([
    supabaseAdmin.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
    supabaseAdmin.from('creator_listings').select('visible,setup_complete').eq('profile_id', user.id).maybeSingle(),
  ])
  if (!listing?.visible || !listing?.setup_complete) return NextResponse.json({ ok: false }, { status: 403 })
  const { error: ledgerError } = await supabaseAdmin.from('notification_deliveries').insert({ delivery_key: `welcome:${user.id}` })
  if (ledgerError) return NextResponse.json({ ok: true, duplicate: ledgerError.code === '23505' })
  await sendEmail(
    user.email,
    'Welcome to CollabX!',
    emailTemplate(
      `Welcome to CollabX, ${profile?.display_name ?? 'Creator'}!`,
      'Your profile is now live. Bookers, studios, and fans can discover and book you on CollabX. Head to your Me tab to manage your availability, upload content, and turn on Available Now when you are open to immediate shoots.',
      'Start Discovering',
      'https://collabxapp.com/discover',
    ),
  )
  return NextResponse.json({ ok: true })
}
