'use client'

import { useEffect, useRef } from 'react'
import { authenticatedPost } from '@/lib/authenticatedApi'
import { supabase } from '@/lib/supabase'

export function useTokenPurchaseReturn(
  userId: string | undefined,
  setBalance: (balance: number) => void,
  onMessage: (message: string) => void,
) {
  const balanceRef = useRef(setBalance)
  const messageRef = useRef(onMessage)
  balanceRef.current = setBalance
  messageRef.current = onMessage

  useEffect(() => {
    if (!userId) return
    const params = new URLSearchParams(window.location.search)
    const outcome = params.get('tokens')
    if (!outcome) return
    // Safari can restore a standalone PWA after an external checkout without firing
    // a resize/pageshow the layout script reliably catches in time — this fires the
    // instant app code confirms we're actually back, instead of only guessing from
    // generic visibility events.
    window.dispatchEvent(new Event('cx-checkout-return'))
    const sessionId = params.get('session_id')
    const cleanUrl = () => {
      const url = new URL(window.location.href)
      url.searchParams.delete('tokens')
      url.searchParams.delete('session_id')
      window.history.replaceState({}, '', url.toString())
      try { sessionStorage.removeItem('cx_ext_redirect') } catch {}
    }
    if (outcome === 'cancelled') {
      cleanUrl()
      messageRef.current('Purchase cancelled')
      return
    }
    if (outcome !== 'success' || !sessionId) {
      cleanUrl()
      messageRef.current('Could not confirm purchase')
      return
    }

    let cancelled = false
    void (async () => {
      try {
        let confirmed = false
        for (let attempt = 0; attempt < 4 && !confirmed; attempt++) {
          const response = await authenticatedPost('/api/checkout/status', { sessionId })
          const body = await response.json()
          confirmed = response.ok && body.status === 'complete'
          if (!confirmed) await new Promise(resolve => window.setTimeout(resolve, 1000))
        }
        if (!confirmed) throw new Error('Settlement pending')
        const { data, error } = await supabase.from('tokens').select('balance').eq('user_id', userId).single()
        if (error) throw error
        if (!cancelled) {
          balanceRef.current(data?.balance ?? 0)
          messageRef.current('Tokens added to your account!')
        }
      } catch {
        if (!cancelled) messageRef.current('Payment received — balance is still updating')
      } finally {
        cleanUrl()
      }
    })()
    return () => { cancelled = true }
  }, [userId])
}
