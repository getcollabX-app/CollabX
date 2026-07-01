'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

interface Story {
  id: string
  media_url: string
  expires_at: string | null
  is_archived: boolean | null
  created_at: string
}

export default function ArchivePage() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const [stories, setStories] = useState<Story[]>([])
  const [selected, setSelected] = useState<Story | null>(null)
  const [fetching, setFetching] = useState(() => {
    try {
      const cached = sessionStorage.getItem('cx_archive_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Date.now() - parsed.savedAt < 10 * 60 * 1000 && Array.isArray(parsed.stories) && parsed.stories.length > 0) return false
      }
    } catch {}
    return true
  })
  const [fetchError, setFetchError] = useState<string | null>(null)
  const hasHydratedFromCacheRef = useRef(false)

  useEffect(() => {
    if (!loading && !user) router.push('/discover')
  }, [user, loading, router])

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem('cx_archive_cache')
      if (cached) {
        const p = JSON.parse(cached)
        const ageMs = Date.now() - p.savedAt
        if (ageMs < 10 * 60 * 1000 && Array.isArray(p.stories) && p.stories.length > 0) {
          setStories(p.stories)
          setFetching(false)
          hasHydratedFromCacheRef.current = true
        }
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (!user) return
    fetchArchive()
  }, [user])

  const fetchArchive = async () => {
    if (!user) return
    if (!hasHydratedFromCacheRef.current) setFetching(true)
    setFetchError(null)
    const timeout = setTimeout(() => {
      setFetching(false)
      setFetchError('Request timed out — check your connection')
    }, 10000)
    try {
      const now = new Date().toISOString()
      const { data, error } = await supabase
        .from('stories')
        .select('id, media_url, expires_at, is_archived, created_at')
        .eq('creator_id', user.id)
        .or(`expires_at.lte.${now},is_archived.eq.true`)
        .order('created_at', { ascending: false })
      clearTimeout(timeout)
      if (error) {
        console.error('[Archive] fetch error:', error)
        setFetchError(error.message)
        setFetching(false)
        return
      }
      const freshStories = data ?? []
      setStories(freshStories)
      if (freshStories.length > 0) {
        try {
          sessionStorage.setItem('cx_archive_cache', JSON.stringify({ stories: freshStories, savedAt: Date.now() }))
        } catch {}
      }
    } catch (e: any) {
      clearTimeout(timeout)
      console.error('[Archive] unexpected error:', e)
      setFetchError(e?.message ?? 'Unexpected error')
    }
    setFetching(false)
  }

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

  const isVideo = (url: string) =>
    url.includes('.mp4') || url.includes('.mov') || url.includes('.webm') || url.includes('video')

  if (loading) return null

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)' }}>
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
        <button onClick={() => router.back()} style={{ position: 'absolute', left: '16px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)' }}>Archive</span>
      </div>

      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '80px 0 100px' }}>
        {fetching ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '60px' }}>
            <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.8s linear infinite' }} />
          </div>
        ) : fetchError ? (
          <div style={{ textAlign: 'center', padding: '60px 24px' }}>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Couldn&apos;t load archive</p>
            <p style={{ fontSize: '12px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px', wordBreak: 'break-word' }}>{fetchError}</p>
            <button onClick={fetchArchive} style={{ padding: '10px 20px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>Retry</button>
          </div>
        ) : stories.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 24px' }}>
            <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', marginBottom: '8px' }}>No archived stories</p>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>Stories that expire or are archived will appear here.</p>
          </div>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px' }}>
              {stories.map(story => (
                <div key={story.id} onClick={() => setSelected(story)} style={{ position: 'relative', aspectRatio: '1', cursor: 'pointer', overflow: 'hidden', background: 'var(--card)' }}>
                  {isVideo(story.media_url) ? (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--card)' }}>
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="rgba(192,132,252,0.2)"/><path d="M10 8l7 4-7 4V8z" fill="var(--teal)"/></svg>
                    </div>
                  ) : (
                    <img src={story.media_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  )}
                  <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'linear-gradient(transparent, rgba(0,0,0,0.65))', padding: '14px 6px 6px' }}>
                    <span style={{ fontSize: '10px', color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>{formatDate(story.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
            <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', padding: '20px 16px 0' }}>More archive features coming soon.</p>
          </>
        )}
      </div>

      {selected && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.95)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setSelected(null)}>
          <button onClick={() => setSelected(null)} style={{ position: 'absolute', top: '20px', right: '20px', background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
          {isVideo(selected.media_url) ? (
            <video src={selected.media_url} controls onClick={e => e.stopPropagation()} style={{ maxWidth: '100%', maxHeight: '90vh' }} />
          ) : (
            <img src={selected.media_url} alt="" onClick={e => e.stopPropagation()} style={{ maxWidth: '100%', maxHeight: '90vh', objectFit: 'contain' }} />
          )}
          <div style={{ position: 'absolute', bottom: '30px', left: '50%', transform: 'translateX(-50%)', fontSize: '13px', color: 'rgba(255,255,255,0.65)', fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap' }}>
            {formatDate(selected.created_at)}
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
