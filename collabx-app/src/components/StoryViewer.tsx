'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

// ── Types ──────────────────────────────────────────────────────────────────────

export type Story = {
  id: string
  media_url: string
  media_type: 'image' | 'video'
  caption: string | null
  created_at: string
  expires_at: string
}

interface StoryViewerProps {
  stories: Story[]
  creatorName: string
  creatorAvatar: string | null
  creatorId: string
  isOwnStory: boolean
  onClose: () => void
  onAllViewed: () => void
  onAddStory?: () => void
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

const IMAGE_DURATION = 5000

// ── Component ──────────────────────────────────────────────────────────────────

// TEMP DIAG
const logToken = (op: string, sess: { expires_at?: number; user?: { id?: string } } | null) => {
  const ttl = (sess?.expires_at ?? 0) - Math.floor(Date.now() / 1000)
  console.log(`[TOKEN] op=${op} ttl=${ttl} uid=${!!sess?.user?.id}`)
}

export default function StoryViewer({
  stories,
  creatorName,
  creatorAvatar,
  creatorId,
  isOwnStory,
  onClose,
  onAllViewed,
  onAddStory,
}: StoryViewerProps) {
  const router = useRouter()
  const { user, session } = useAuth()
  const [currentIdx, setCurrentIdx] = useState(0)
  const [progress, setProgress] = useState(0)
  const [muted, setMuted] = useState(true)
  const [replyText, setReplyText] = useState('')
  const [replySent, setReplySent] = useState(false)
  const [replyErr, setReplyErr] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null)
  const suppressClickRef = useRef(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const inputPausedRef = useRef(false)
  const currentIdxRef = useRef(currentIdx)
  currentIdxRef.current = currentIdx

  const currentStory = stories[currentIdx]

  const clearTimer = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
  }

  const startImageTimer = () => {
    const story = stories[currentIdxRef.current]
    if (!story || story.media_type === 'video') return
    const startTime = Date.now()
    clearTimer()
    intervalRef.current = setInterval(() => {
      if (inputPausedRef.current) return
      const elapsed = Date.now() - startTime
      const pct = Math.min(100, (elapsed / IMAGE_DURATION) * 100)
      setProgress(pct)
      if (pct >= 100) {
        clearTimer()
        if (currentIdxRef.current < stories.length - 1) {
          setCurrentIdx(i => i + 1)
          setProgress(0)
        } else {
          onAllViewed()
          onClose()
        }
      }
    }, 50)
  }

  const advance = () => {
    clearTimer()
    if (currentIdx < stories.length - 1) {
      setCurrentIdx(i => i + 1)
      setProgress(0)
    } else {
      onAllViewed()
      onClose()
    }
  }

  const goBack = () => {
    clearTimer()
    if (currentIdx > 0) {
      setCurrentIdx(i => i - 1)
      setProgress(0)
    } else {
      onClose()
    }
  }

  // Log view + start progress for images
  useEffect(() => {
    const story = stories[currentIdx]
    if (!story) return

    setProgress(0)

    if (user) {
      void (supabase as any)
        .from('story_views')
        .upsert(
          { story_id: story.id, viewer_id: user.id },
          { onConflict: 'story_id,viewer_id', ignoreDuplicates: true },
        )
        .then(() => {}, () => {})
    }

    if (story.media_type !== 'video') {
      startImageTimer()
    }

    return clearTimer
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIdx])

  // Touch: swipe-down → close, tap left/right → navigate
  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() }
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current
    if (!start) return
    touchStartRef.current = null
    const t = e.changedTouches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    const elapsed = Date.now() - start.time

    if (dy > 80 && Math.abs(dy) > Math.abs(dx)) {
      suppressClickRef.current = true
      setTimeout(() => { suppressClickRef.current = false }, 400)
      onClose()
      return
    }

    if (elapsed < 350 && Math.abs(dx) < 30 && Math.abs(dy) < 30) {
      suppressClickRef.current = true
      setTimeout(() => { suppressClickRef.current = false }, 400)
      if (start.x < window.innerWidth * 0.3) goBack()
      else advance()
    }
  }

  const handleContainerClick = (e: React.MouseEvent) => {
    if (suppressClickRef.current) return
    if (e.clientX < window.innerWidth * 0.3) goBack()
    else advance()
  }

  const handleReplyFocus = () => {
    inputPausedRef.current = true
    clearTimer()
  }

  const handleReplyBlur = () => {
    inputPausedRef.current = false
    startImageTimer()
  }

  const sendReply = async () => {
    if (!replyText.trim() || !user) return
    const content = replyText.trim()
    logToken('story_reply', session) // TEMP DIAG
    setReplyErr(null)

    const { data: existingConvs } = await supabase
      .from('conversations')
      .select('id')
      .or(`and(participant_1.eq.${user.id},participant_2.eq.${creatorId}),and(participant_1.eq.${creatorId},participant_2.eq.${user.id})`)
      .limit(1)

    let convId: string
    if (existingConvs && existingConvs.length > 0) {
      convId = existingConvs[0].id
    } else {
      const { data: newConv } = await supabase
        .from('conversations')
        .insert({ participant_1: user.id, participant_2: creatorId })
        .select('id').single()
      if (!newConv) { setReplyErr('conv-create-failed'); return }
      convId = newConv.id
    }

    const { error: msgErr } = await supabase.from('messages').insert({
      conversation_id: convId,
      sender_id: user.id,
      content,
      is_ghost: false,
      payload: { type: 'story_reply', story_id: currentStory.id, story_thumbnail_url: currentStory.media_url },
    })

    if (msgErr) {
      console.error('[StoryViewer] sendReply msgErr:', msgErr.code, msgErr.message, msgErr.details) // TEMP DIAG
      setReplyErr(`${msgErr.code ?? '?'}: ${msgErr.message ?? '?'}`) // TEMP DIAG
      return
    }

    setReplyText('')
    setReplySent(true)
    setTimeout(() => setReplySent(false), 1500)

    fetch('/api/notify/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientId: creatorId }),
    }).catch(() => {})
  }

  if (!currentStory) return null

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 850,
        background: '#000',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onClick={handleContainerClick}
    >
      {/* Progress bars */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          paddingTop: 'calc(env(safe-area-inset-top) + 8px)',
          paddingLeft: '10px',
          paddingRight: '10px',
          display: 'flex',
          gap: '3px',
          zIndex: 10,
          pointerEvents: 'none',
        }}
      >
        {stories.map((_, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              height: '2px',
              background: 'rgba(255,255,255,0.32)',
              borderRadius: '1px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                background: '#fff',
                borderRadius: '1px',
                width:
                  i < currentIdx
                    ? '100%'
                    : i === currentIdx
                    ? `${progress}%`
                    : '0%',
              }}
            />
          </div>
        ))}
      </div>

      {/* Top bar: creator info + controls */}
      <div
        style={{
          position: 'absolute',
          top: 'calc(env(safe-area-inset-top) + 20px)',
          left: 0,
          right: 0,
          padding: '0 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 10,
          pointerEvents: 'none',
        }}
      >
        {/* Creator info */}
        <div
          style={{ display: 'flex', alignItems: 'center', gap: '8px', pointerEvents: 'auto', cursor: 'pointer' }}
          onClick={() => { onClose(); router.push(`/profile/${creatorId}`) }}
        >
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              overflow: 'hidden',
              border: '2px solid rgba(255,255,255,0.5)',
              flexShrink: 0,
            }}
          >
            {creatorAvatar ? (
              <img
                src={creatorAvatar}
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  background: 'rgba(255,255,255,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span
                  style={{
                    color: '#fff',
                    fontSize: '14px',
                    fontFamily: 'Georgia, serif',
                    fontStyle: 'italic',
                  }}
                >
                  {creatorName[0]?.toUpperCase() ?? '?'}
                </span>
              </div>
            )}
          </div>
          <div>
            <div
              style={{
                color: '#fff',
                fontSize: '13px',
                fontWeight: 500,
                fontFamily: 'Space Grotesk, sans-serif',
                textShadow: '0 1px 3px rgba(0,0,0,0.5)',
                lineHeight: 1.2,
              }}
            >
              {creatorName}
            </div>
            <div
              style={{
                color: 'rgba(255,255,255,0.65)',
                fontSize: '11px',
                fontFamily: 'Space Grotesk, sans-serif',
                lineHeight: 1.2,
              }}
            >
              {timeAgo(currentStory.created_at)}
            </div>
          </div>
        </div>

        {/* Controls: camera (own story) + mute (video only) + close */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            pointerEvents: 'auto',
          }}
        >
          {isOwnStory && onAddStory && (
            <button
              onClick={e => { e.stopPropagation(); onAddStory() }}
              style={{
                background: 'rgba(0,0,0,0.4)',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                cursor: 'pointer',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label="Add to story"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                <circle cx="12" cy="13" r="4"/>
              </svg>
            </button>
          )}
          {currentStory.media_type === 'video' && (
            <button
              onClick={e => { e.stopPropagation(); setMuted(m => !m) }}
              style={{
                background: 'rgba(0,0,0,0.4)',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                cursor: 'pointer',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
              )}
            </button>
          )}
          <button
            onClick={e => { e.stopPropagation(); onClose() }}
            style={{
              background: 'rgba(0,0,0,0.4)',
              border: 'none',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              cursor: 'pointer',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label="Close"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Media */}
      {currentStory.media_type === 'video' ? (
        <video
          key={currentStory.id}
          ref={videoRef}
          src={currentStory.media_url}
          autoPlay
          playsInline
          muted={muted}
          loop={false}
          onTimeUpdate={e => {
            const v = e.currentTarget
            if (v.duration && !isNaN(v.duration) && v.duration > 0) {
              setProgress((v.currentTime / v.duration) * 100)
            }
          }}
          onEnded={() => advance()}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'contain',
          }}
        />
      ) : (
        <img
          key={currentStory.id}
          src={currentStory.media_url}
          alt=""
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            display: 'block',
          }}
        />
      )}

      {/* Caption */}
      {currentStory.caption && (
        <div
          style={{
            position: 'absolute',
            bottom: isOwnStory ? 'calc(env(safe-area-inset-bottom) + 36px)' : 'calc(env(safe-area-inset-bottom) + 80px)',
            left: 0,
            right: 0,
            padding: '0 28px',
            textAlign: 'center',
            zIndex: 10,
            pointerEvents: 'none',
          }}
        >
          <p
            style={{
              color: '#fff',
              fontSize: '14px',
              fontFamily: 'Space Grotesk, sans-serif',
              lineHeight: 1.5,
              textShadow: '0 1px 5px rgba(0,0,0,0.7)',
              margin: 0,
              background: 'rgba(0,0,0,0.25)',
              borderRadius: '8px',
              padding: '6px 12px',
              display: 'inline-block',
            }}
          >
            {currentStory.caption}
          </p>
        </div>
      )}

      {/* Reply bar — fan viewing creator story */}
      {!isOwnStory && (
        <div
          style={{
            position: 'absolute',
            bottom: 'calc(env(safe-area-inset-bottom) + 76px)',
            left: '14px',
            right: '14px',
            zIndex: 10,
          }}
          onClick={e => e.stopPropagation()}
          onTouchStart={e => e.stopPropagation()}
          onTouchEnd={e => e.stopPropagation()}
          onTouchMove={e => e.stopPropagation()}
        >
          <div
            style={{
              background: 'rgba(255,255,255,0.15)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              borderRadius: '24px',
              border: '1px solid rgba(255,255,255,0.25)',
              height: '44px',
              display: 'flex',
              alignItems: 'center',
              padding: '0 6px 0 16px',
            }}
          >
            <input
              type="text"
              value={replyText}
              onChange={e => setReplyText(e.target.value)}
              onFocus={handleReplyFocus}
              onBlur={handleReplyBlur}
              onKeyDown={e => e.key === 'Enter' && sendReply()}
              placeholder="Send a message..."
              style={{
                flex: 1,
                background: 'none',
                border: 'none',
                outline: 'none',
                color: '#fff',
                fontSize: '14px',
                fontFamily: 'Space Grotesk, sans-serif',
                userSelect: 'text',
                WebkitUserSelect: 'text',
              }}
            />
            <button
              onClick={sendReply}
              disabled={!replyText.trim()}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                border: 'none',
                background: replyText.trim() ? 'var(--teal)' : 'rgba(255,255,255,0.2)',
                cursor: replyText.trim() ? 'pointer' : 'default',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                transition: 'background 0.2s',
              }}
              aria-label="Send"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13"/>
                <polygon points="22 2 15 22 11 13 2 9 22 2"/>
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Send error */}
      {replyErr && (
        <div
          style={{
            position: 'absolute',
            bottom: 'calc(env(safe-area-inset-bottom) + 128px)',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 11,
            background: 'rgba(239,68,68,0.85)',
            borderRadius: '20px',
            padding: '8px 16px',
            pointerEvents: 'auto',
            cursor: 'pointer',
          }}
          onClick={() => setReplyErr(null)}
        >
          <span style={{ color: '#fff', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>Failed to send — {replyErr} — tap to dismiss</span>{/* TEMP DIAG */}
        </div>
      )}

      {/* Sent confirmation */}
      {replySent && (
        <div
          style={{
            position: 'absolute',
            bottom: 'calc(env(safe-area-inset-bottom) + 128px)',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 11,
            background: 'rgba(0,0,0,0.7)',
            borderRadius: '20px',
            padding: '8px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            pointerEvents: 'none',
            animation: 'fadeInOut 1.5s ease forwards',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
          <span style={{ color: '#fff', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif' }}>Sent</span>
        </div>
      )}

      <style>{`
        @keyframes fadeInOut {
          0% { opacity: 0; transform: translateX(-50%) translateY(4px); }
          20% { opacity: 1; transform: translateX(-50%) translateY(0); }
          70% { opacity: 1; }
          100% { opacity: 0; }
        }
      `}</style>
    </div>
  )
}
