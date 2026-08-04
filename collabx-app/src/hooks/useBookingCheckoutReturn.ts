'use client'

import { useEffect, useRef } from 'react'
import { authenticatedPost } from '@/lib/authenticatedApi'

// Booking checkout (started from Chat/Messages' "Pay" button) had no client-side
// settlement fallback — every other purchase type (tokens, gold/boosts) polls
// /api/checkout/status on return so it doesn't depend entirely on the Stripe webhook
// firing. This closes that gap: booking payments were settling only if the webhook
// succeeded, with nothing to retry client-side if it didn't.
export function useBookingCheckoutReturn(
  userId: string | undefined,
  onSettled: () => void,
  onMessage: (message: string) => void,
) {
  const settledRef = useRef(onSettled)
  const messageRef = useRef(onMessage)
  settledRef.current = onSettled
  messageRef.current = onMessage

  useEffect(() => {
    if (!userId) return
    const params = new URLSearchParams(window.location.search)
    const outcome = params.get('payment')
    if (!outcome) return
    window.dispatchEvent(new Event('cx-checkout-return'))
    const sessionId = params.get('session_id')
    const cleanUrl = () => {
      const url = new URL(window.location.href)
      url.searchParams.delete('payment')
      url.searchParams.delete('session_id')
      window.history.replaceState({}, '', url.toString())
      try { sessionStorage.removeItem('cx_ext_redirect') } catch {}
    }
    if (outcome === 'cancelled') {
      cleanUrl()
      messageRef.current('Payment cancelled')
      return
    }
    if (outcome !== 'success' || !sessionId) {
      cleanUrl()
      return
    }

    let cancelled = false
    void (async () => {
      try {
        let confirmed = false
        let hardFailed = false
        for (let attempt = 0; attempt < 4 && !confirmed && !hardFailed; attempt++) {
          const response = await authenticatedPost('/api/checkout/status', { sessionId })
          const body = await response.json().catch(() => null)
          confirmed = response.ok && body?.status === 'complete'
          // 202 = genuinely still pending (Stripe hasn't marked it paid yet, or
          // webhook race) — worth retrying. 500/502 = the settlement call itself
          // failed (e.g. a Stripe API error, a settlement RPC error) — retrying
          // the exact same call won't fix that, and burning all 4 attempts on it
          // just delays the user finding out for no benefit.
          if (!confirmed && response.status !== 202) hardFailed = true
          if (!confirmed && !hardFailed) await new Promise(resolve => window.setTimeout(resolve, 1000))
        }
        if (!cancelled) {
          messageRef.current(
            confirmed
              ? 'Payment received — booking confirmed'
              : "Payment received, but confirming it is taking longer than expected — check the booking in a moment, or contact support if it doesn't update.",
          )
        }
        settledRef.current()
      } finally {
        cleanUrl()
      }
    })()
    return () => { cancelled = true }
  }, [userId])
}
