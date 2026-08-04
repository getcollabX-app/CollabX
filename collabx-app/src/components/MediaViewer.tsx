'use client'

import { useState, useEffect, useRef } from 'react'
import { useSheetDrag } from '@/hooks/useSheetDrag'

export type MediaItem = {
  id: string
  url: string
  type: 'image' | 'video'
}

export function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|webm)(\?|$)/i.test(url) || url.includes('video')
}

interface MediaViewerProps {
  items: MediaItem[]
  initialIndex: number
  onClose: () => void
  onReplace?: (index: number) => void
  onDelete?: (index: number) => void
}

export default function MediaViewer({ items, initialIndex, onClose, onReplace, onDelete }: MediaViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([])
  const touchStartYRef = useRef<number | null>(null)

  // Per-item scale for pinch-to-zoom on images
  const [scales, setScales] = useState<number[]>(() => items.map(() => 1))
  // No thumbnail is available for these items (unlike Feed/ReelPlayer), so instead of a
  // poster layer, the video itself stays invisible until a real frame has decoded —
  // hides any transient decoder-painted frame behind the container's black background.
  const [loadedVideoIdx, setLoadedVideoIdx] = useState<Set<number>>(new Set())
  const pinchRef = useRef<{ dist: number; baseScale: number; idx: number } | null>(null)
  const lastTapRef = useRef<{ time: number; idx: number }>({ time: 0, idx: -1 })
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdStartRef = useRef<{ x: number; y: number } | null>(null)
  const [showManage, setShowManage] = useState(false)
  const manageSheetDrag = useSheetDrag(() => setShowManage(false))

  // Track visible item for counter display
  const [currentIdx, setCurrentIdx] = useState(initialIndex)
  const prevIdxRef = useRef(initialIndex)
  const canManage = Boolean(onReplace || onDelete)
  const cancelHold = () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current)
    holdTimerRef.current = null
    holdStartRef.current = null
  }

  // Use the real scroll viewport height so iOS dynamic viewport changes do not
  // place the initial item between snap points.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const boundedIndex = Math.max(0, Math.min(initialIndex, items.length - 1))
    const frame = requestAnimationFrame(() => {
      container.scrollTo({ top: boundedIndex * container.clientHeight, behavior: 'instant' })
      setCurrentIdx(boundedIndex)
    })
    return () => cancelAnimationFrame(frame)
  }, [initialIndex, items.length])

  // Reset scale of item that scrolls away
  useEffect(() => {
    if (prevIdxRef.current !== currentIdx) {
      const prev = prevIdxRef.current
      setScales(s => { const n = [...s]; n[prev] = 1; return n })
      prevIdxRef.current = currentIdx
    }
  }, [currentIdx])

  // IntersectionObserver: track current item for counter + video autoplay
  useEffect(() => {
    const itemObserver = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            setCurrentIdx(parseInt((entry.target as HTMLElement).dataset.mvIdx ?? '0', 10))
          }
        })
      },
      { threshold: 0.6 },
    )
    const videoObserver = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          const video = entry.target as HTMLVideoElement
          if (entry.isIntersecting) video.play().catch(() => {})
          else video.pause()
        })
      },
      { threshold: 0.7 },
    )
    containerRef.current?.querySelectorAll('[data-mv-idx]').forEach(el => itemObserver.observe(el))
    videoRefs.current.forEach(v => { if (v) videoObserver.observe(v) })
    return () => { itemObserver.disconnect(); videoObserver.disconnect() }
  }, [items])

  // ESC to close (desktop convenience)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  // ── Pinch-to-zoom helpers (same pattern as InlineCrop in setup wizard) ──────

  const getTouchDist = (e: React.TouchEvent) =>
    Math.hypot(
      e.touches[1].clientX - e.touches[0].clientX,
      e.touches[1].clientY - e.touches[0].clientY,
    )

  const handleImageTouchStart = (e: React.TouchEvent, idx: number) => {
    if (e.touches.length === 2) {
      e.preventDefault()
      pinchRef.current = { dist: getTouchDist(e), baseScale: scales[idx], idx }
    }
  }

  const handleImageTouchMove = (e: React.TouchEvent, idx: number) => {
    if (e.touches.length === 2 && pinchRef.current?.idx === idx) {
      e.preventDefault()
      const newScale = Math.max(1, Math.min(4, pinchRef.current.baseScale * (getTouchDist(e) / pinchRef.current.dist)))
      setScales(s => { const n = [...s]; n[idx] = newScale; return n })
    }
  }

  const handleImageTouchEnd = (e: React.TouchEvent, idx: number) => {
    if (pinchRef.current) { pinchRef.current = null; return }
    // Double-tap: toggle between scale 1 and 2.5
    if (e.changedTouches.length === 1) {
      const now = Date.now()
      if (now - lastTapRef.current.time < 300 && lastTapRef.current.idx === idx) {
        setScales(s => { const n = [...s]; n[idx] = n[idx] > 1 ? 1 : 2.5; return n })
        lastTapRef.current = { time: 0, idx: -1 }
      } else {
        lastTapRef.current = { time: now, idx }
      }
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 900, background: '#000' }}>

      {/* Fixed top bar */}
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 910,
        background: 'linear-gradient(to bottom, rgba(0,0,0,0.65) 0%, transparent 100%)',
        display: 'flex', alignItems: 'center',
        padding: 'calc(env(safe-area-inset-top) + 12px) 16px 24px',
        pointerEvents: 'none',
      }}>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', pointerEvents: 'auto', display: 'flex', alignItems: 'center' }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
          <span style={{ color: '#fff', fontSize: '14px', fontFamily: 'Inter, sans-serif', textShadow: '0 1px 3px rgba(0,0,0,0.5)' }}>
            {currentIdx + 1} / {items.length}
          </span>
        </div>
        {canManage ? (
          <button onClick={() => setShowManage(true)} aria-label="Edit media" style={{ width: 32, height: 32, borderRadius: '50%', border: '1px solid rgba(255,255,255,.35)', background: 'rgba(0,0,0,.35)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'auto', cursor: 'pointer' }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
        ) : <div style={{ width: 32 }} />}
      </div>

      {/* Vertical scroll-snap container */}
      <div
        ref={containerRef}
        onTouchStart={e => {
          if (e.touches.length === 1) touchStartYRef.current = e.touches[0].clientY
        }}
        onTouchEnd={e => {
          if (touchStartYRef.current === null || !containerRef.current) return
          const dy = e.changedTouches[0].clientY - touchStartYRef.current
          if (dy > 80 && containerRef.current.scrollTop < 10) onClose()
          touchStartYRef.current = null
        }}
        style={{
          position: 'absolute', inset: 0,
          overflowY: 'scroll', overflowX: 'hidden',
          scrollSnapType: 'y mandatory',
          overscrollBehavior: 'contain',
        }}
      >
        {items.map((item, idx) => (
          <div
            key={item.id}
            data-mv-idx={idx}
            onPointerDown={event => {
              if (!canManage) return
              holdStartRef.current = { x: event.clientX, y: event.clientY }
              holdTimerRef.current = setTimeout(() => { setCurrentIdx(idx); setShowManage(true); cancelHold() }, 550)
            }}
            onPointerMove={event => {
              const start = holdStartRef.current
              if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancelHold()
            }}
            onPointerUp={cancelHold}
            onPointerCancel={cancelHold}
            style={{
              height: '100dvh', scrollSnapAlign: 'start',
              position: 'relative', overflow: 'hidden',
              background: '#000',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            {item.type === 'video' ? (
              <video
                ref={el => { videoRefs.current[idx] = el }}
                src={item.url}
                loop
                playsInline
                muted
                controls
                onLoadedData={() => setLoadedVideoIdx(prev => (prev.has(idx) ? prev : new Set(prev).add(idx)))}
                style={{ width: '100%', height: '100%', objectFit: 'contain', opacity: loadedVideoIdx.has(idx) ? 1 : 0, transition: 'opacity 0.15s ease' }}
              />
            ) : (
              <div
                style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
                onTouchStart={e => handleImageTouchStart(e, idx)}
                onTouchMove={e => handleImageTouchMove(e, idx)}
                onTouchEnd={e => handleImageTouchEnd(e, idx)}
              >
                <img
                  src={item.url}
                  alt=""
                  draggable={false}
                  style={{
                    maxWidth: '100%', maxHeight: '100%',
                    objectFit: 'contain',
                    transform: `scale(${scales[idx]})`,
                    transformOrigin: 'center center',
                    transition: pinchRef.current?.idx === idx ? 'none' : 'transform 0.2s ease',
                    userSelect: 'none',
                  }}
                />
              </div>
            )}
          </div>
        ))}
      </div>
      {showManage && canManage && (
        <div onClick={() => setShowManage(false)} style={{ position: 'fixed', inset: 0, zIndex: 930, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'flex-end' }}>
          <div onClick={event => event.stopPropagation()} style={{ width: '100%', borderRadius: '20px 20px 0 0', background: 'var(--card)', padding: '12px 16px calc(20px + env(safe-area-inset-bottom))', ...manageSheetDrag.sheetStyle }}>
            <div {...manageSheetDrag.handleProps} style={{ touchAction: 'none', cursor: 'grab', padding: '0 0 16px' }}><div style={{ width: 36, height: 4, borderRadius: 99, background: 'var(--border)', margin: '0 auto' }} /></div>
            {onReplace && <button onClick={() => { setShowManage(false); onReplace(currentIdx) }} style={{ width: '100%', padding: '14px', border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: 15, cursor: 'pointer' }}>Replace</button>}
            {onDelete && <button onClick={() => { setShowManage(false); onDelete(currentIdx) }} style={{ width: '100%', padding: '14px', border: 'none', background: 'transparent', color: '#ef4444', fontSize: 15, cursor: 'pointer' }}>Delete</button>}
          </div>
        </div>
      )}
    </div>
  )
}
