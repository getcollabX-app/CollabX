'use client'

import { useEffect, useRef } from 'react'

export type ViewerItem = { url: string; slotIndex?: number }

export function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|webm)(\?|$)/i.test(url)
}

export function MediaViewer({
  items,
  initialIndex,
  onClose,
  onReplace,
}: {
  items: ViewerItem[]
  initialIndex: number
  onClose: () => void
  onReplace?: (slotIndex: number) => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)

  // Scroll to the tapped item on mount
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTop = initialIndex * el.clientHeight
  }, [])

  // Autoplay video when it scrolls into view, pause when it leaves
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          const video = entry.target as HTMLVideoElement
          if (entry.isIntersecting) {
            video.play().catch(() => {})
          } else {
            video.pause()
          }
        })
      },
      { root: el, threshold: 0.5 },
    )
    el.querySelectorAll('video[data-viewable]').forEach(v => observer.observe(v))
    return () => observer.disconnect()
  }, [items])

  // ESC closes (desktop convenience)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#000' }}>
      {/* Close button — fixed above the scroll container */}
      <button
        onClick={onClose}
        aria-label="Close"
        style={{
          position: 'fixed', top: '16px', right: '16px', zIndex: 1001,
          width: '36px', height: '36px', borderRadius: '50%',
          background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)',
          border: '1px solid rgba(255,255,255,0.2)',
          color: '#fff', fontSize: '22px', fontWeight: 300, lineHeight: '1',
          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 0, fontFamily: 'Space Grotesk, sans-serif',
        }}
      >
        ×
      </button>

      {/* Vertical scroll-snap container */}
      <div
        ref={scrollRef}
        style={{
          height: '100%',
          overflowY: 'scroll',
          scrollSnapType: 'y mandatory',
          overscrollBehavior: 'contain',
        }}
      >
        {items.map((item, i) => {
          const isVid = isVideoUrl(item.url)
          return (
            <div
              key={i}
              onClick={onClose}
              style={{
                height: '100dvh',
                scrollSnapAlign: 'start',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
              }}
            >
              {isVid ? (
                <video
                  src={item.url}
                  data-viewable=""
                  style={{ maxWidth: '100vw', maxHeight: '100dvh', objectFit: 'contain' }}
                  autoPlay
                  muted
                  loop
                  playsInline
                  onClick={e => {
                    e.stopPropagation()
                    const v = e.currentTarget
                    v.paused ? v.play().catch(() => {}) : v.pause()
                  }}
                />
              ) : (
                <img
                  src={item.url}
                  alt=""
                  draggable={false}
                  style={{ maxWidth: '100vw', maxHeight: '100dvh', objectFit: 'contain', display: 'block', userSelect: 'none' }}
                  onClick={e => e.stopPropagation()}
                />
              )}
              {onReplace && item.slotIndex !== undefined && (
                <button
                  onPointerDown={e => e.stopPropagation()}
                  onClick={e => { e.stopPropagation(); onReplace(item.slotIndex!) }}
                  style={{
                    position: 'absolute',
                    bottom: 'calc(20px + env(safe-area-inset-bottom))',
                    right: '16px',
                    padding: '8px 16px',
                    borderRadius: '9px',
                    background: 'rgba(0,0,0,0.6)',
                    backdropFilter: 'blur(8px)',
                    border: '1px solid rgba(255,255,255,0.2)',
                    color: '#fff',
                    fontSize: '12px',
                    fontWeight: 500,
                    fontFamily: 'Space Grotesk, sans-serif',
                    cursor: 'pointer',
                  }}
                >
                  Replace
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
