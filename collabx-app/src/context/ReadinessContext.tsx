'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '@/context/AuthContext'
import { getClientGeneration, subscribeClientGeneration } from '@/lib/supabase'

type ReadinessStatus = 'warming' | 'ready'

interface ReadinessContextValue {
  status: ReadinessStatus
  generation: number
}

const ReadinessContext = createContext<ReadinessContextValue>({ status: 'warming', generation: 0 })

function isGeoSettled(): boolean {
  if (typeof window === 'undefined') return true
  if (!(window.navigator as any).standalone) return true
  return !!(window as any).__cx_geo_settled
}

export function ReadinessProvider({ children }: { children: ReactNode }) {
  const { loading } = useAuth()
  const [geoSettled, setGeoSettled] = useState(() => isGeoSettled())
  const [generation, setGeneration] = useState(() => getClientGeneration())

  useEffect(() => {
    if (isGeoSettled()) { setGeoSettled(true); return }
    const handler = () => setGeoSettled(true)
    window.addEventListener('cx-geo-settled', handler)
    return () => window.removeEventListener('cx-geo-settled', handler)
  }, [])

  useEffect(() => {
    return subscribeClientGeneration(() => setGeneration(getClientGeneration()))
  }, [])

  const authReady = !loading
  const status: ReadinessStatus = geoSettled && authReady ? 'ready' : 'warming'

  return (
    <ReadinessContext.Provider value={{ status, generation }}>
      {children}
    </ReadinessContext.Provider>
  )
}

export function useReadiness(): ReadinessContextValue {
  return useContext(ReadinessContext)
}
