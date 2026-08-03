import { sendEmail, emailTemplate } from '@/lib/email'
import { createNotification } from '@/lib/notify'
import { sendPushToUser } from '@/lib/sendPush'
import { deliverBookingNotification } from '@/lib/server/bookingNotifications'

export type StripeSettlement = {
  settled: boolean
  duplicate: boolean
  type: string
  user_id: string
  reference_id: string | null
  quantity: number | null
  product_code?: string | null
}

// Called only for the process that won the idempotent settlement race.
export async function deliverStripeSettlementNotifications(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: any,
  result: StripeSettlement,
  purchaseId: string,
) {
  if (!result.settled) return

  if (result.type === 'token_purchase') {
    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(result.user_id)
    const amount = result.quantity ?? 0
    await Promise.allSettled([
      authData?.user?.email ? sendEmail(authData.user.email, 'Tokens added to your CollabX account', emailTemplate('Tokens added', `Your ${amount} tokens have been added and are ready to use.`, 'Go to Feed', 'https://collabxapp.com/feed')) : Promise.resolve(),
      createNotification(supabaseAdmin, { userId: result.user_id, type: 'coins', title: 'Tokens added', body: `+${amount} tokens added to your account`, referenceType: 'token_purchase', referenceId: purchaseId }),
      sendPushToUser(supabaseAdmin, result.user_id, { title: 'You earned coins', body: `+${amount} tokens`, url: '/me/earnings' }),
    ])
  }

  if (result.type === 'booking' && result.reference_id) {
    const { data: booking } = await supabaseAdmin.from('booking_requests').select('id,booker_id,creator_id,conversation_id').eq('id', result.reference_id).maybeSingle()
    if (booking) await Promise.allSettled([
      deliverBookingNotification(supabaseAdmin, { event: 'paid', eventId: booking.id, recipientId: booking.creator_id, conversationId: booking.conversation_id }),
      deliverBookingNotification(supabaseAdmin, { event: 'confirmed', eventId: booking.id, recipientId: booking.booker_id, conversationId: booking.conversation_id }),
    ])
  }

  if (result.type === 'superlikes' || result.type === 'boosts' || result.type === 'gold') {
    const label = result.type === 'superlikes'
      ? `${result.quantity ?? 0} superlikes added`
      : result.type === 'boosts'
        ? `${result.quantity ?? 0} boost${result.quantity === 1 ? '' : 's'} added`
        : 'CollabX Gold activated'
    const { data: authData } = await supabaseAdmin.auth.admin.getUserById(result.user_id)
    await Promise.allSettled([
      createNotification(supabaseAdmin, { userId: result.user_id, type: 'purchase', title: 'Purchase confirmed', body: label, referenceType: result.type, referenceId: purchaseId }),
      sendPushToUser(supabaseAdmin, result.user_id, { title: 'Purchase confirmed', body: label, url: result.type === 'gold' ? '/likes' : '/discover' }),
      authData?.user?.email ? sendEmail(authData.user.email, 'Your CollabX purchase is ready', emailTemplate('Purchase confirmed', label, 'Open CollabX', result.type === 'gold' ? 'https://collabxapp.com/likes' : 'https://collabxapp.com/discover')) : Promise.resolve(),
    ])
  }
}
