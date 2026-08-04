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

export function ReadinessProvider({ children }: { children: ReactNode }) {
  const { loading } = useAuth()
  const [generation, setGeneration] = useState(() => getClientGeneration())

  useEffect(() => {
    return subscribeClientGeneration(() => setGeneration(getClientGeneration()))
  }, [])

  const authReady = !loading
  const status: ReadinessStatus = authReady ? 'ready' : 'warming'

  return (
    <ReadinessContext.Provider value={{ status, generation }}>
      {children}
    </ReadinessContext.Provider>
  )
}

export function useReadiness(): ReadinessContextValue {
  return useContext(ReadinessContext)
}
