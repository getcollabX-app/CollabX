import 'server-only'
import { sendEmail, emailTemplate } from '@/lib/email'
import { sendPushToUser } from '@/lib/sendPush'

type Event = 'created'|'accepted'|'awaiting_payment'|'declined'|'countered'|'cancelled'|'fan_cancelled'|'paid'|'confirmed'|'setup_reminder'

const copy: Record<Event, { subject: string; title: string; body: string; cta: string }> = {
  created: { subject: 'New booking request', title: 'New booking request', body: 'You have a new booking request.', cta: 'View' },
  accepted: { subject: 'Booking accepted — payment required', title: 'Booking accepted', body: 'Complete payment to confirm your session.', cta: 'Pay Now' },
  awaiting_payment: { subject: 'Booking accepted — payment required', title: 'Booking accepted', body: 'Complete payment to confirm your session.', cta: 'Pay Now' },
  declined: { subject: 'Booking update', title: 'Booking declined', body: 'Your booking request was declined.', cta: 'View' },
  countered: { subject: 'Counter offer received', title: 'Counter offer received', body: 'New booking terms were proposed. Tap to respond.', cta: 'View' },
  cancelled: { subject: 'Booking cancelled', title: 'Booking cancelled', body: 'The booking was cancelled.', cta: 'View' },
  fan_cancelled: { subject: 'Booking cancelled', title: 'Booking cancelled', body: 'The booker cancelled the booking.', cta: 'View' },
  paid: { subject: 'Booking payment received', title: 'Payment received', body: 'Your booking has been paid and confirmed.', cta: 'View' },
  confirmed: { subject: 'Booking confirmed!', title: 'Booking confirmed', body: 'Your booking is confirmed.', cta: 'View' },
  setup_reminder: { subject: 'Set up bookings', title: 'Set up bookings', body: 'Someone tried to book you. Add a rate or enable offers.', cta: 'Configure' },
}

export async function deliverBookingNotification(admin: any, input: { event: Event; eventId: string; recipientId: string; conversationId?: string | null }) {
  const { event, eventId, recipientId, conversationId } = input
  const deliveryKey = `booking:${eventId}:${event}:${recipientId}`
  const { error: ledgerError } = await admin.from('notification_deliveries').insert({ delivery_key: deliveryKey })
  if (ledgerError) return { duplicate: ledgerError.code === '23505' }
  const details = copy[event]
  // /chat is the reachable inbox (bottom nav); /messages is a parallel, unlinked
  // implementation — notifications must not strand users on the page nobody uses.
  const path = event === 'setup_reminder' ? '/me/bookings' : conversationId ? `/chat?conv=${conversationId}` : '/bookings'
  const { data: authData } = await admin.auth.admin.getUserById(recipientId)
  await Promise.allSettled([
    authData?.user?.email ? sendEmail(authData.user.email, details.subject, emailTemplate(details.title, details.body, details.cta, `https://collabxapp.com${path}`)) : Promise.resolve(),
    admin.from('notifications').insert({ user_id: recipientId, type: 'booking', title: details.title, body: details.body, reference_id: eventId, reference_type: `booking_${event}` }),
    sendPushToUser(admin, recipientId, { title: details.title, body: details.body, url: path }).catch(() => {}),
  ])
  return { duplicate: false }
}
