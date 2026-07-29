'use client'

import { useState, useEffect, useRef, useCallback } from 'react'

type Status = 'loading' | 'ready' | 'empty' | 'error'

export interface PageDataResult<T> {
  data: T | null
  status: Status
  reload: () => void
}

export function readPageCache<T>(key: string): T | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const p = JSON.parse(raw)
    return p?.data != null ? (p.data as T) : null
  } catch { return null }
}

export function writePageCache<T>(key: string, data: T): void {
  try { localStorage.setItem(key, JSON.stringify({ data, savedAt: Date.now() })) } catch {}
}

export function usePageData<T>(key: string, fetcher: () => Promise<T | null>): PageDataResult<T> {
  const cached = readPageCache<T>(key)
  const [data, setData] = useState<T | null>(cached)
  const [status, setStatus] = useState<Status>(cached != null ? 'ready' : 'loading')

  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const versionRef = useRef(0)

  const runFetch = useCallback(async () => {
    const v = ++versionRef.current
    for (let i = 0; i < 2; i++) {
      if (i > 0) {
        await new Promise(r => setTimeout(r, 2000))
        if (versionRef.current !== v) return
      }
      try {
        const result = await fetcherRef.current()
        if (versionRef.current !== v) return
        if (result == null) {
          // null → genuinely empty, terminal (don't clobber existing ready data)
          setStatus(prev => prev === 'ready' ? 'ready' : 'empty')
          return
        }
        const isEmpty = Array.isArray(result) && (result as unknown[]).length === 0
        setData(prev => {
          if (isEmpty && Array.isArray(prev) && (prev as unknown[]).length > 0) return prev
          return result
        })
        setStatus(prev => {
          if (isEmpty && prev === 'ready') return 'ready'
          return isEmpty ? 'empty' : 'ready'
        })
        if (!isEmpty) writePageCache(key, result)
        return
      } catch {
        if (versionRef.current !== v) return
        // first pass: loop continues after 2s; second pass: fall through to error
      }
    }
    // All retries exhausted — terminal error (don't clobber existing ready data)
    if (versionRef.current === v) {
      setStatus(prev => prev === 'ready' ? 'ready' : 'error')
    }
  }, [key])

  useEffect(() => { void runFetch() }, [runFetch])

  const reload = useCallback(() => void runFetch(), [runFetch])

  return { data, status, reload }
}
