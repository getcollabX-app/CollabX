import 'server-only'

import { createClient } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'

export const adminClient = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
)

export async function requireAdmin(req: NextRequest) {
  const authorization = req.headers.get('authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!token) return null
  const { data, error } = await adminClient.auth.getUser(token)
  if (error || !data.user) return null
  const configuredAdminId = process.env.ADMIN_USER_ID
  if (!configuredAdminId || data.user.id !== configuredAdminId) return null
  return data.user
}

