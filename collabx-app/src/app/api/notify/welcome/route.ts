import { NextRequest, NextResponse } from 'next/server'
import { sendEmail, emailTemplate } from '@/lib/email'

export async function POST(req: NextRequest) {
  try {
    const { email, displayName } = await req.json()
    if (!email) return NextResponse.json({ ok: false })
    await sendEmail(
      email,
      'Welcome to CollabX!',
      emailTemplate(
        `Welcome to CollabX, ${displayName ?? 'Creator'}!`,
        `Your profile is now live. Bookers, studios, and fans can discover and book you on CollabX. Head to your Me tab to manage your availability, upload content, and turn on Available Now when you're open to immediate shoots.`,
        'Start Discovering',
        'https://collabxapp.com/discover',
      ),
    )
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('Welcome email error:', e)
    return NextResponse.json({ ok: false })
  }
}
