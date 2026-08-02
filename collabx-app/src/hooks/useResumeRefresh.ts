'use client'

import { useEffect, useEffectEvent } from 'react'

/**
 * Revalidate a mounted page after AuthContext has verified/restored the session.
 * The latest callback is used without resubscribing on every render.
 */
export function useResumeRefresh(callback: () => void | Promise<void>): void {
  const runLatest = useEffectEvent(callback)

  useEffect(() => {
    const onResume = () => { void runLatest() }
    window.addEventListener('cx-resume', onResume)
    return () => window.removeEventListener('cx-resume', onResume)
  }, [])
}
