'use client'

import { useState, useEffect, useRef, useCallback } from 'react'

type Status = 'loading' | 'ready'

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
    console.log('[REMOUNT] pageData runFetch key=' + key + ' t=' + Date.now())
    const v = ++versionRef.current
    for (let i = 0; i < 2; i++) {
      if (i > 0) {
        await new Promise(r => setTimeout(r, 2000))
        if (versionRef.current !== v) return
      }
      try {
        const result = await fetcherRef.current()
        if (versionRef.current !== v) return
        if (result == null) throw new Error('not-ready')  // retry after 2s delay
        const isEmpty = Array.isArray(result) && (result as unknown[]).length === 0
        setData(prev => {
          if (isEmpty && Array.isArray(prev) && (prev as unknown[]).length > 0) return prev
          return result
        })
        setStatus('ready')
        if (!isEmpty) writePageCache(key, result)
        console.log('[REMOUNT] pageData ready key=' + key + ' t=' + Date.now())
        return
      } catch {
        if (versionRef.current !== v) return
        // first pass: loop continues after 2s sleep; second pass: exit silently
      }
    }
  }, [key])

  useEffect(() => { void runFetch() }, [runFetch])

  useEffect(() => {
    const onReturn = async () => {
      const v = ++versionRef.current
      try {
        const result = await fetcherRef.current()
        if (versionRef.current !== v) return
        if (result == null) return
        const isEmpty = Array.isArray(result) && (result as unknown[]).length === 0
        setData(prev => (isEmpty && Array.isArray(prev) && (prev as unknown[]).length > 0) ? prev : result)
        setStatus('ready')
        if (!isEmpty) writePageCache(key, result)
      } catch (e) {
        if (versionRef.current !== v) return
        if (e instanceof Error && e.message.startsWith('query-timeout:')) window.location.reload()
      }
    }
    window.addEventListener('cx-return', onReturn)
    return () => window.removeEventListener('cx-return', onReturn)
  }, [key])

  const reload = useCallback(() => void runFetch(), [runFetch])

  return { data, status, reload }
}
