// Server-side helper — only import in API routes / server components.
// Uses the service-role Supabase client passed by the caller.

export async function createNotification(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  {
    userId,
    type,
    title,
    body,
    referenceId,
    referenceType,
  }: {
    userId: string
    type: string
    title: string
    body?: string
    referenceId?: string
    referenceType?: string
  },
) {
  const { error } = await supabaseAdmin.from('notifications').insert({
    user_id: userId,
    type,
    title,
    body: body ?? null,
    reference_id: referenceId ?? null,
    reference_type: referenceType ?? null,
  })
  if (error) console.error('createNotification error:', type, userId, error)
}
