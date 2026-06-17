import { createClient } from '@supabase/supabase-js'
import { NextRequest } from 'next/server'

// Called by Vercel Cron (GET) every hour.
// Requires Authorization: Bearer <CRON_SECRET> to prevent public invocation.
export async function GET(req: NextRequest) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )

  const { error, count } = await supabase
    .from('creator_listings')
    .update({ is_boosted: false })
    .eq('is_boosted', true)
    .lt('boost_expires_at', new Date().toISOString())

  if (error) return Response.json({ error: error.message }, { status: 500 })

  return Response.json({ ok: true, expired: count ?? 0 })
}
