'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

export type EntitlementSummary = {
  superlikes: number
  boosts: number
  boost_arsenal: Array<{ minutes: number; quantity: number }>
  gold_active: boolean
  gold_active_until: string | null
  next_week_reset: string | null
  active_boost: { id: string; minutes: number; starts_at: string; ends_at: string } | null
}

const EMPTY: EntitlementSummary = { superlikes: 0, boosts: 0, boost_arsenal: [], gold_active: false, gold_active_until: null, next_week_reset: null, active_boost: null }

export function useEntitlements(userId?: string) {
  const [summary, setSummary] = useState<EntitlementSummary>(EMPTY)
  const [loading, setLoading] = useState(Boolean(userId))

  const reload = useCallback(async () => {
    if (!userId) { setSummary(EMPTY); setLoading(false); return EMPTY }
    const { data, error } = await (supabase as any).rpc('get_entitlement_summary')
    if (!error && data) setSummary({ ...EMPTY, ...data, boost_arsenal: Array.isArray(data.boost_arsenal) ? data.boost_arsenal : [] })
    setLoading(false)
    return error ? null : data as EntitlementSummary
  }, [userId])

  useEffect(() => { void reload() }, [reload])
  useEffect(() => {
    if (!userId) return
    const params = new URLSearchParams(window.location.search)
    if (params.get('purchase') !== 'success') return
    const first = window.setTimeout(() => void reload(), 500)
    const second = window.setTimeout(() => void reload(), 2500)
    return () => { window.clearTimeout(first); window.clearTimeout(second) }
  }, [userId, reload])

  return { summary, loading, reload }
}
