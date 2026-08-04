'use client'

import { useState, useEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { qt } from '@/lib/queryWithTimeout'
import { getFilterCSS } from '@/components/VideoEditor'
import type { TextOverlay } from '@/components/VideoEditor'
import Hls from 'hls.js'
import VerifiedBadge from '@/components/VerifiedBadge'

type ReelData = {
  id: string
  creator_id: string
  video_url: string | null
  thumbnail_url: string | null
  caption: string | null
  filter_name: string | null
  text_overlays: TextOverlay[] | null
  speed: number | null
  original_volume: number | null
  music_title: string | null
  display_name: string | null
  avatar_url: string | null
  cx_verified: boolean | null
  city: string | null
}

export default function ReelSharePage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { user } = useAuth()
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const resumePlaybackRef = useRef(false)
  const [reel, setReel] = useState<ReelData | null>(null)
  const [loading, setLoading] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [videoLoaded, setVideoLoaded] = useState(false)

  useEffect(() => {
    if (!id) return
    void (async () => {
      const { data } = await qt(
        supabase
          .from('reels')
          .select(`
            id, creator_id, video_url, thumbnail_url, caption,
            filter_name, text_overlays, speed, original_volume, music_title,
            profiles!reels_creator_id_fkey(display_name, avatar_url, cx_verified, city)
          `)
          .eq('id', id)
          .single(),
        5000,
        'reel.share',
      )
      if (data) {
        const p = (data as any).profiles ?? {}
        setReel({
          ...(data as any),
          display_name: p.display_name ?? null,
          avatar_url: p.avatar_url ?? null,
          cx_verified: p.cx_verified ?? null,
          city: p.city ?? null,
        })
      }
      setLoading(false)
    })()
  }, [id])

  useEffect(() => {
    if (!reel?.video_url || !videoRef.current) return
    const video = videoRef.current
    const rate = reel.speed ?? 1
    const vol = reel.original_volume ?? 1

    if (Hls.isSupported() && reel.video_url.includes('.m3u8')) {
      const hls = new Hls({ enableWorker: false, lowLatencyMode: false })
      hlsRef.current = hls
      hls.loadSource(reel.video_url)
      hls.attachMedia(video)
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.playbackRate = rate
        video.volume = vol
        video.play().then(() => setPlaying(true)).catch(() => {})
      })
    } else {
      video.src = reel.video_url
      video.playbackRate = rate
      video.volume = vol
      video.play().then(() => setPlaying(true)).catch(() => {})
    }

    return () => {
      hlsRef.current?.destroy()
      hlsRef.current = null
    }
  }, [reel?.video_url])

  useEffect(() => {
    const onVisibilityChange = () => {
      const video = videoRef.current
      if (!video) return
      if (document.visibilityState === 'hidden') {
        resumePlaybackRef.current = !video.paused
        video.pause()
      } else if (resumePlaybackRef.current) {
        resumePlaybackRef.current = false
        video.play().then(() => setPlaying(true)).catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [])

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) { video.play().then(() => setPlaying(true)).catch(() => {}) }
    else { video.pause(); setPlaying(false) }
  }

  const handleShare = async () => {
    const url = window.location.href
    if (navigator.share) {
      await navigator.share({ url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url).catch(() => {})
    }
  }

  if (loading) {
    return (
      <div style={{ minHeight: '100dvh', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: '28px', height: '28px', borderRadius: '50%', border: '2px solid rgba(255,255,255,0.2)', borderTopColor: '#fff', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      </div>
    )
  }

  if (!reel) {
    return (
      <div style={{ minHeight: '100dvh', background: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '16px' }}>
        <p style={{ color: 'rgba(255,255,255,0.6)', fontFamily: 'Inter, sans-serif', fontSize: '15px' }}>Reel not found</p>
        <button onClick={() => router.push('/feed')} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', borderRadius: '8px', padding: '8px 20px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', fontSize: '14px' }}>
          Back to feed
        </button>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100dvh', background: '#000', position: 'relative', overflow: 'hidden' }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>

      {/* Video — thumbnail stays above until a real frame decodes, so a decoder
          artifact (e.g. a transient blue frame) can never paint over it */}
      {reel.thumbnail_url && (
        <img src={reel.thumbnail_url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: videoLoaded ? 0 : 2 }} />
      )}
      {reel.video_url && (
        <video
          ref={videoRef}
          loop
          playsInline
          poster={reel.thumbnail_url ?? undefined}
          onClick={togglePlay}
          onLoadedData={() => setVideoLoaded(true)}
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%',
            objectFit: 'cover', zIndex: 1,
            filter: getFilterCSS(reel.filter_name ?? 'normal'),
          }}
        />
      )}

      {/* Text overlays */}
      {reel.text_overlays?.map(o => (
        <div
          key={o.id}
          style={{ position: 'absolute', left: `${o.x}%`, top: `${o.y}%`, transform: 'translate(-50%, -50%)', color: o.color, fontSize: `${o.fontSize}px`, fontFamily: 'Inter, sans-serif', fontWeight: 700, textShadow: '0 1px 4px rgba(0,0,0,0.8)', zIndex: 4, pointerEvents: 'none', userSelect: 'none', whiteSpace: 'nowrap' }}>
          {o.text}
        </div>
      ))}

      {/* Bottom gradient */}
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '55%', background: 'linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.25) 55%, transparent 100%)', pointerEvents: 'none', zIndex: 2 }} />

      {/* Top bar */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(env(safe-area-inset-top) + 12px) 14px 12px' }}>
        <button
          onClick={() => router.back()}
          style={{ background: 'rgba(0,0,0,0.4)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff' }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        <button
          onClick={handleShare}
          style={{ background: 'rgba(0,0,0,0.4)', border: 'none', borderRadius: '20px', padding: '8px 14px', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: '#fff', fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500 }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>
          </svg>
          Share
        </button>
      </div>

      {/* Bottom info */}
      <div style={{ position: 'absolute', bottom: 'calc(env(safe-area-inset-bottom) + 20px)', left: '14px', right: '14px', zIndex: 3 }}>
        <div
          style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', cursor: 'pointer' }}
          onClick={() => router.push(`/profile/${reel.creator_id}`)}
        >
          <div style={{ width: '40px', height: '40px', borderRadius: '50%', overflow: 'hidden', border: '2px solid rgba(255,255,255,0.55)', flexShrink: 0 }}>
            {reel.avatar_url
              ? <img src={reel.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : <div style={{ width: '100%', height: '100%', background: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ color: '#fff', fontSize: '17px', fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>{reel.display_name?.[0]?.toUpperCase() ?? '?'}</span>
                </div>
            }
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            <span style={{ color: '#fff', fontSize: '15px', fontWeight: 600, fontFamily: 'Inter, sans-serif', textShadow: '0 1px 4px rgba(0,0,0,0.6)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {reel.display_name ?? 'Creator'}
            </span>
            {reel.cx_verified && <VerifiedBadge />}
            {reel.city && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '3px 7px', borderRadius: '999px', background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.9)', fontSize: '10px', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap' }}>
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                {reel.city}
              </span>
            )}
          </div>
        </div>
        {reel.caption && (
          <p style={{ color: 'rgba(255,255,255,0.9)', fontSize: '14px', fontFamily: 'Inter, sans-serif', lineHeight: 1.45, textShadow: '0 1px 3px rgba(0,0,0,0.65)', margin: 0, wordBreak: 'break-word' }}>
            {reel.caption}
          </p>
        )}

        {/* Open in app */}
        <div style={{ marginTop: '16px' }}>
          <button
            onClick={() => router.push('/feed')}
            style={{ background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', borderRadius: '10px', padding: '10px 18px', fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, cursor: 'pointer' }}
          >
            Open in CollabX
          </button>
        </div>
      </div>
    </div>
  )
}
