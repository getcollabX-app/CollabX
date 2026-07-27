'use client'

import { useState, useEffect } from 'react'
import { getClientGeneration, subscribeClientGeneration } from '@/lib/supabase'

/**
 * Returns the current Supabase client generation as React state.
 * Bumps whenever rebuildClient() fires so pages can re-run their
 * primary data fetches on the fresh client after a background-return.
 */
export function useClientGeneration(): number {
  const [gen, setGen] = useState<number>(getClientGeneration)
  useEffect(() => {
    return subscribeClientGeneration(() => setGen(g => g + 1))
  }, [])
  return gen
}
