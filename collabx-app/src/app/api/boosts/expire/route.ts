import { createClient } from '@supabase/supabase-js'

export async function POST() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )

  await supabase
    .from('creator_listings')
    .update({ is_boosted: false })
    .eq('is_boosted', true)
    .lt('boost_expires_at', new Date().toISOString())

  return Response.json({ ok: true })
}
