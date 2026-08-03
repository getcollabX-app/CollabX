'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { subscribeClientGeneration, getClientGeneration } from '@/lib/supabase'

export const AUTH_NOT_READY = 'AUTH_NOT_READY'

/** Throw from a fetcher when the required auth state isn't available yet.
 *  usePageData will keep status 'loading' and re-run when deps change. */
export function notReady(): never {
  throw new Error(AUTH_NOT_READY)
}

type Status = 'loading' | 'ready' | 'empty' | 'error'

export interface PageDataResult<T> {
  data: T | null
  status: Status
  reload: () => void
}

const CACHE_SCHEMA = 'v3'
const PUBLIC_CACHE_KEYS = new Set(['cx_browse_cache'])

function cacheScope(key: string): string {
  if (PUBLIC_CACHE_KEYS.has(key)) return 'public'
  try {
    const raw = localStorage.getItem('cx_auth_profile')
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed?.userId) return `user:${parsed.userId}`
    }
  } catch {}
  return 'anonymous'
}

function storageKey(key: string): string {
  return `cx-page:${CACHE_SCHEMA}:${cacheScope(key)}:${key}`
}

export function readPageCache<T>(key: string): T | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(storageKey(key))
    if (!raw) return null
    const p = JSON.parse(raw)
    return p?.data != null ? (p.data as T) : null
  } catch { return null }
}

export function writePageCache<T>(key: string, data: T): void {
  try {
    localStorage.setItem(storageKey(key), JSON.stringify({
      schema: CACHE_SCHEMA,
      scope: cacheScope(key),
      data,
      savedAt: Date.now(),
    }))
  } catch {}
}

export function usePageData<T>(
  key: string,
  fetcher: () => Promise<T | null>,
  deps: ReadonlyArray<unknown> = [],
  options: { replaceWithEmpty?: boolean; persist?: boolean } = {},
): PageDataResult<T> {
  const scopedStorageKey = typeof window === 'undefined' ? key : storageKey(key)
  const cached = options.persist === false ? null : readPageCache<T>(key)
  const [data, setData] = useState<T | null>(cached)
  const [status, setStatus] = useState<Status>(cached != null ? 'ready' : 'loading')
  const [gen, setGen] = useState<number>(getClientGeneration)

  useEffect(() => subscribeClientGeneration(() => setGen(g => g + 1)), [])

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
          if (isEmpty && !options.replaceWithEmpty && Array.isArray(prev) && (prev as unknown[]).length > 0) return prev
          return result
        })
        setStatus(prev => {
          if (isEmpty && !options.replaceWithEmpty && prev === 'ready') return 'ready'
          return isEmpty ? 'empty' : 'ready'
        })
        if (options.persist !== false && (!isEmpty || options.replaceWithEmpty)) writePageCache(key, result)
        return
      } catch (e: unknown) {
        if (versionRef.current !== v) return
        const msg = e instanceof Error ? e.message : String(e)
        if (msg === AUTH_NOT_READY) {
          // Not ready yet — stay 'loading', don't count as retry, wait for deps
          setStatus(prev => prev === 'ready' ? 'ready' : 'loading')
          return
        }
        // first pass: loop continues after 2s; second pass: fall through to error
      }
    }
    // All retries exhausted — terminal error (don't clobber existing ready data)
    if (versionRef.current === v) {
      setStatus(prev => prev === 'ready' ? 'ready' : 'error')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, scopedStorageKey, gen, options.replaceWithEmpty, options.persist, ...deps])

  // An auth/account scope change must never retain another scope's snapshot.
  useEffect(() => {
    const next = options.persist === false ? null : readPageCache<T>(key)
    setData(next)
    setStatus(next != null ? 'ready' : 'loading')
  }, [key, scopedStorageKey, options.persist])

  useEffect(() => { void runFetch() }, [runFetch])

  const reload = useCallback(() => void runFetch(), [runFetch])

  return { data, status, reload }
}
