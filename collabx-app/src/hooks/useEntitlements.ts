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
  const [snapshot, setSnapshot] = useState<{ userId?: string; summary: EntitlementSummary }>({ userId, summary: EMPTY })
  const summary = snapshot.userId === userId ? snapshot.summary : EMPTY
  const loading = Boolean(userId && snapshot.userId !== userId)

  const reload = useCallback(async () => {
    if (!userId) { setSnapshot({ userId, summary: EMPTY }); return EMPTY }
    // Generated client types predate this deployed RPC; the response is normalized below.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc('get_entitlement_summary')
    if (!error && data) setSnapshot({ userId, summary: { ...EMPTY, ...data, boost_arsenal: Array.isArray(data.boost_arsenal) ? data.boost_arsenal : [] } })
    return error ? null : data as EntitlementSummary
  }, [userId])

  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0)
    return () => window.clearTimeout(timer)
  }, [reload])

  useEffect(() => {
    const endsAt = summary.active_boost?.ends_at
    if (!endsAt) return
    const delay = Math.max(0, new Date(endsAt).getTime() - Date.now()) + 500
    const timer = window.setTimeout(() => void reload(), delay)
    return () => window.clearTimeout(timer)
  }, [summary.active_boost?.ends_at, reload])

  useEffect(() => {
    if (!userId) return
    const params = new URLSearchParams(window.location.search)
    if (params.get('purchase') !== 'success') return
    const timers = [500, 1500, 3000, 6000, 10000].map(delay =>
      window.setTimeout(() => void reload(), delay)
    )
    return () => timers.forEach(timer => window.clearTimeout(timer))
  }, [userId, reload])

  return { summary, loading, reload }
}
