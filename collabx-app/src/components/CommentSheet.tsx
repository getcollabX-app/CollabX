'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { useMentionInput, type MentionProfile } from '@/hooks/useMentionInput'
import { useResumeRefresh } from '@/hooks/useResumeRefresh'
import { qt } from '@/lib/queryWithTimeout'

// ── Types ─────────────────────────────────────────────────────────────────────

type MentionEntry = {
  mentioned_user_id: string
  profiles: { display_name: string | null } | null
}

type CommentRow = {
  id: string
  reel_id: string
  author_id: string
  parent_id: string | null
  body: string
  like_count: number
  created_at: string
  author: { display_name: string | null; avatar_url: string | null } | null
  comment_mentions: MentionEntry[]
}

interface CommentSheetProps {
  reelId: string
  creatorId: string
  onClose: () => void
  onCommentCountChange?: (delta: number) => void
  onExpandChange?: (full: boolean) => void
  zIndex?: number
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function relTime(iso: string): string {
  const d = Date.now() - new Date(iso).getTime()
  const m = Math.floor(d / 60000)
  if (m < 1) return 'now'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  const days = Math.floor(h / 24)
  if (days < 7) return `${days}d`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function renderBody(body: string, mentions: MentionEntry[]): React.ReactNode {
  const map: Record<string, string> = {}
  mentions.forEach(m => {
    const name = m.profiles?.display_name
    if (name) map[name.toLowerCase()] = m.mentioned_user_id
  })
  const parts = body.split(/(@\w+)/g)
  return parts.map((part, i) => {
    if (part.startsWith('@')) {
      const uid = map[part.slice(1).toLowerCase()]
      if (uid) return <a key={i} href={`/profile/${uid}`} style={{ color: '#9B6FE8', textDecoration: 'none' }}>{part}</a>
    }
    return <span key={i}>{part}</span>
  })
}

// ── Main component ────────────────────────────────────────────────────────────

export default function CommentSheet({
  reelId, creatorId, onClose, onCommentCountChange, onExpandChange, zIndex = 920,
}: CommentSheetProps) {
  const { user, profile } = useAuth()
  const router = useRouter()

  const [comments, setComments] = useState<CommentRow[]>([])
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [sheetState, setSheetState] = useState<'half' | 'full'>('half')
  const [expandedReplies, setExpandedReplies] = useState<Set<string>>(new Set())
  const [replyTo, setReplyTo] = useState<{ id: string; authorId: string; displayName: string } | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [longPressId, setLongPressId] = useState<string | null>(null)
  const [kbHeight, setKbHeight] = useState(0)

  const sheetRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const dragStartYRef = useRef<number | null>(null)
  const dragStartStateRef = useRef<'half' | 'full'>('half')
  const lpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const { text, setText, cursorPos, onSelect, mentionResults,
    insertMention, prependMention, pendingMentionIds, clearInput } = useMentionInput(user?.id)

  // ── Keyboard height via visualViewport ────────────────────────────────────

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setKbHeight(Math.max(0, window.innerHeight - vv.height))
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])

  // Clamp bottom offset so the sheet never extends above safe-area-inset-top
  const bottomOffset = useMemo(() => {
    if (kbHeight === 0) return 0
    const vh = window.innerHeight
    const sheetH = sheetState === 'full' ? vh * 0.95 : vh * 0.55
    // 94 ≈ nav height (60px) + safe-area-inset-bottom (~34px on notch phones)
    const maxShift = Math.max(0, vh - sheetH - 44 - 94)
    return Math.min(kbHeight, maxShift)
  }, [kbHeight, sheetState])

  // ── Sheet state → notify parent (video pause/resume) ──────────────────────

  useEffect(() => {
    onExpandChange?.(sheetState === 'full')
  }, [sheetState, onExpandChange])

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const loadComments = useCallback(async () => {
    try {
    const { data, error } = await qt((supabase as any)
      .from('comments')
      .select('id, reel_id, author_id, parent_id, body, like_count, created_at, author:profiles!author_id(display_name, avatar_url), comment_mentions(mentioned_user_id, profiles!mentioned_user_id(display_name))')
      .eq('reel_id', reelId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }), 5000, 'comments.list') as any
    if (error) { setLoading(false); return }
    const rows: CommentRow[] = (data as CommentRow[] | null) ?? []
    setComments(rows)
    if (user && rows.length > 0) {
      const ids = rows.map(c => c.id)
      const { data: liked } = await qt((supabase as any)
        .from('comment_likes').select('comment_id').eq('user_id', user.id).in('comment_id', ids), 5000, 'comments.likes') as any
      setLikedIds(new Set(((liked ?? []) as any[]).map((l: any) => l.comment_id)))
    }
    } catch {
      // Preserve the last rendered comments; a later resume/online event retries.
    } finally { setLoading(false) }
  }, [reelId, user])

  useEffect(() => { loadComments() }, [loadComments])
  useResumeRefresh(loadComments)

  // ── Submit ─────────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!user || !text.trim() || submitting) return
    setSubmitting(true)
    const body = text.trim()
    const parentId = replyTo?.id ?? null
    try {
      const { data: inserted, error } = await qt((supabase as any)
        .from('comments')
        .insert({ reel_id: reelId, author_id: user.id, parent_id: parentId, body })
        .select('id').single(), 8000, 'comments.create') as any
      if (error || !inserted) return

      if (pendingMentionIds.length > 0) {
        await qt((supabase as any).from('comment_mentions').insert(
          pendingMentionIds.map((uid: string) => ({ comment_id: inserted.id, mentioned_user_id: uid }))
        ), 8000, 'comments.mentions')
      }

      fetch('/api/notify/comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commentId: inserted.id, reelId, authorId: user.id,
          authorName: (profile as any)?.display_name ?? 'Someone',
          creatorId,
          parentAuthorId: replyTo?.authorId,
          mentionedUserIds: pendingMentionIds,
        }),
      }).catch(() => {})

      clearInput()
      setReplyTo(null)
      onCommentCountChange?.(1)
      // If it was a reply, expand the parent's reply list so the new reply is visible
      if (parentId) setExpandedReplies(prev => new Set([...prev, parentId]))
      await loadComments()
      // Scroll comment list to top (newest comment, since we order by DESC)
      requestAnimationFrame(() => { scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }) })
    } finally {
      setSubmitting(false)
    }
  }

  // ── Like ───────────────────────────────────────────────────────────────────

  const handleLike = async (commentId: string) => {
    if (!user) return
    const isLiked = likedIds.has(commentId)
    const bump = isLiked ? -1 : 1
    setLikedIds(prev => { const n = new Set(prev); isLiked ? n.delete(commentId) : n.add(commentId); return n })
    setComments(prev => prev.map(c => c.id === commentId ? { ...c, like_count: c.like_count + bump } : c))
    try {
      const { error } = await qt(isLiked
        ? (supabase as any).from('comment_likes').delete().eq('comment_id', commentId).eq('user_id', user.id)
        : (supabase as any).from('comment_likes').insert({ comment_id: commentId, user_id: user.id }), 8000, 'comments.like') as any
      if (!error) return
    } catch {}
    {
      setLikedIds(prev => { const n = new Set(prev); isLiked ? n.add(commentId) : n.delete(commentId); return n })
      setComments(prev => prev.map(c => c.id === commentId ? { ...c, like_count: c.like_count - bump } : c))
    }
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  const handleDelete = async (commentId: string) => {
    if (!user) return
    try {
      const { error } = await qt((supabase as any).from('comments')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', commentId).eq('author_id', user.id), 8000, 'comments.delete') as any
      if (error) return
      setComments(prev => prev.filter(c => c.id !== commentId && c.parent_id !== commentId))
      setDeletingId(null)
      setLongPressId(null)
      onCommentCountChange?.(-1)
    } catch {}
  }

  // ── Reply ──────────────────────────────────────────────────────────────────

  const handleReply = (comment: CommentRow) => {
    const displayName = comment.author?.display_name ?? 'user'
    setReplyTo({ id: comment.id, authorId: comment.author_id, displayName })
    prependMention({ id: comment.author_id, display_name: displayName, avatar_url: comment.author?.avatar_url ?? null })
    // Collapse to half so keyboard doesn't push past the top
    if (sheetState === 'full') setSheetState('half')
    setTimeout(() => inputRef.current?.focus(), 80)
  }

  // ── Drag gesture ───────────────────────────────────────────────────────────

  const onHandleDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStartYRef.current = e.clientY
    dragStartStateRef.current = sheetState
    if (sheetRef.current) sheetRef.current.style.transition = 'none'
  }

  const onHandleMove = (e: React.PointerEvent) => {
    if (dragStartYRef.current === null || !sheetRef.current) return
    const dy = e.clientY - dragStartYRef.current
    sheetRef.current.style.transform = `translateY(${Math.max(0, dy)}px)`
  }

  const onHandleUp = (e: React.PointerEvent) => {
    if (dragStartYRef.current === null || !sheetRef.current) return
    const dy = e.clientY - dragStartYRef.current
    dragStartYRef.current = null
    sheetRef.current.style.transform = ''
    sheetRef.current.style.transition = ''

    if (dragStartStateRef.current === 'full') {
      if (dy > 120) { onClose(); return }
      if (dy > 50) { setSheetState('half'); return }
    } else {
      // half state
      if (dy > 100) { onClose(); return }
      if (dy < -60) { setSheetState('full') }
    }
  }

  // ── Long-press ─────────────────────────────────────────────────────────────

  const startLongPress = (commentId: string) => {
    lpTimerRef.current = setTimeout(() => setLongPressId(commentId), 500)
  }
  const cancelLongPress = () => {
    if (lpTimerRef.current) clearTimeout(lpTimerRef.current)
  }

  // ── Input focus: collapse from full so keyboard doesn't push past top ──────

  const onInputFocus = () => {
    if (sheetState === 'full') setSheetState('half')
  }

  // ── Render helpers ─────────────────────────────────────────────────────────

  const topLevel = comments.filter(c => c.parent_id === null)
  const repliesFor = (id: string) => comments.filter(c => c.parent_id === id)

  const avatarEl = (url: string | null, name: string | null, size = 32) => {
    const initials = (name ?? '?')[0]?.toUpperCase() ?? '?'
    return url
      ? <img src={url} alt="" style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
      : <div style={{ width: size, height: size, borderRadius: '50%', background: 'rgba(155,92,246,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <span style={{ color: '#9B6FE8', fontSize: size * 0.44, fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>{initials}</span>
        </div>
  }

  const CommentItem = ({ c, isReply = false }: { c: CommentRow; isReply?: boolean }) => {
    const isOwn = user?.id === c.author_id
    const isLiked = likedIds.has(c.id)
    return (
      <div
        style={{ display: 'flex', gap: 10, marginBottom: isReply ? 10 : 16, paddingLeft: isReply ? 42 : 0 }}
        onPointerDown={() => isOwn && startLongPress(c.id)}
        onPointerUp={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onContextMenu={e => { if (isOwn) { e.preventDefault(); setLongPressId(c.id) } }}
      >
        <div style={{ flexShrink: 0, cursor: 'pointer' }} onClick={() => router.push(`/profile/${c.author_id}`)}>
          {avatarEl(c.author?.avatar_url ?? null, c.author?.display_name ?? null, isReply ? 26 : 32)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 3 }}>
            <span
              style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', cursor: 'pointer' }}
              onClick={() => router.push(`/profile/${c.author_id}`)}
            >
              {c.author?.display_name ?? 'User'}
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>{relTime(c.created_at)}</span>
          </div>
          <p style={{ fontSize: 14, color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', margin: '0 0 6px', lineHeight: 1.5, wordBreak: 'break-word' }}>
            {renderBody(c.body, c.comment_mentions ?? [])}
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <button
              onClick={() => handleLike(c.id)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, padding: 0 }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill={isLiked ? '#EF4444' : 'none'} stroke={isLiked ? '#EF4444' : 'var(--text-muted)'} strokeWidth="1.5" strokeLinecap="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
              {c.like_count > 0 && <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>{c.like_count}</span>}
            </button>
            {/* Only top-level comments can be replied to (no sub-sub-comments) */}
            {!isReply && (
              <button onClick={() => handleReply(c)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', padding: 0 }}>
                Reply
              </button>
            )}
            {isOwn && (
              <button onClick={() => setDeletingId(c.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', padding: 0 }}>
                Delete
              </button>
            )}
          </div>
          {/* Long-press inline menu */}
          {longPressId === c.id && (
            <div style={{ marginTop: 6, display: 'flex', gap: 10 }}>
              <button onClick={() => handleDelete(c.id)} style={{ fontSize: 12, color: '#EF4444', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif', padding: 0 }}>
                Delete comment
              </button>
              <button onClick={() => setLongPressId(null)} style={{ fontSize: 12, color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif', padding: 0 }}>
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Scrim */}
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: zIndex - 1 }}
      />

      {/* Sheet */}
      <div
        ref={sheetRef}
        style={{
          position: 'fixed',
          bottom: `calc(var(--bottom-nav-h) + ${bottomOffset}px)`,
          left: 0,
          right: 0,
          height: sheetState === 'full' ? '95dvh' : '55dvh',
          background: 'var(--bg)',
          borderRadius: '20px 20px 0 0',
          display: 'flex',
          flexDirection: 'column',
          zIndex,
          transition: 'height 0.32s cubic-bezier(0.32, 0.72, 0, 1), bottom 0.18s ease-out',
          overflow: 'hidden',
        }}
      >
        {/* Drag handle */}
        <div
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          style={{ padding: '12px 0 6px', cursor: 'grab', flexShrink: 0, touchAction: 'none', userSelect: 'none' }}
        >
          <div style={{ width: 36, height: 4, background: 'var(--border)', borderRadius: 2, margin: '0 auto' }} />
        </div>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 16px 12px', flexShrink: 0, borderBottom: '1px solid var(--border)' }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }}>
            Comments
          </span>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 22, lineHeight: 1, padding: '2px 4px' }}
          >
            ×
          </button>
        </div>

        {/* Comment list — flex: 1 so it fills remaining space between header and input bar */}
        <div
          ref={scrollRef}
          style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', WebkitOverflowScrolling: 'touch', paddingBottom: 80 } as React.CSSProperties}
        >
          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '40px 0' }}>
              <div style={{ width: 22, height: 22, borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: '#9B6FE8', animation: 'csSpin 0.8s linear infinite' }} />
              <style>{`@keyframes csSpin { to { transform: rotate(360deg) } }`}</style>
            </div>
          ) : topLevel.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', fontSize: 14, padding: '40px 0' }}>
              No comments yet. Be first!
            </p>
          ) : (
            topLevel.map(c => {
              const replies = repliesFor(c.id)
              const expanded = expandedReplies.has(c.id)
              const showReplies = replies.length <= 2 || expanded
              return (
                <div key={c.id}>
                  <CommentItem c={c} />
                  {replies.length > 0 && (
                    showReplies
                      ? replies.map(r => <CommentItem key={r.id} c={r} isReply />)
                      : (
                        <button
                          onClick={() => setExpandedReplies(prev => new Set([...prev, c.id]))}
                          style={{ marginLeft: 42, marginBottom: 14, background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: '#9B6FE8', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 500, padding: 0 }}
                        >
                          ── View {replies.length} replies
                        </button>
                      )
                  )}
                </div>
              )
            })
          )}
        </div>

        {/* @mention autocomplete — floats just above input bar */}
        {mentionResults.length > 0 && (
          <div style={{ flexShrink: 0, maxHeight: 180, overflowY: 'auto', borderTop: '1px solid var(--border)', background: 'var(--card)' }}>
            {mentionResults.map((p: MentionProfile) => (
              <div
                key={p.id}
                onClick={() => insertMention(p)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 16px', cursor: 'pointer' }}
              >
                {p.avatar_url
                  ? <img src={p.avatar_url} alt="" style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }} />
                  : <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(155,92,246,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ color: '#9B6FE8', fontSize: 12 }}>{(p.display_name ?? '?')[0]}</span>
                    </div>
                }
                <span style={{ fontSize: 14, color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }}>{p.display_name}</span>
              </div>
            ))}
          </div>
        )}

        {/* Reply-to indicator */}
        {replyTo && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 16px', background: 'var(--card)', borderTop: '1px solid var(--border)', flexShrink: 0 }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif' }}>
              Replying to <span style={{ color: '#9B6FE8', fontWeight: 500 }}>@{replyTo.displayName}</span>
            </span>
            <button onClick={() => { setReplyTo(null); clearInput() }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 20, lineHeight: 1, padding: '0 4px' }}>×</button>
          </div>
        )}

        {/* Delete confirmation */}
        {deletingId && (
          <div style={{ flexShrink: 0, padding: '12px 16px', background: 'var(--card)', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 13, color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif', flex: 1 }}>Delete this comment?</span>
            <button onClick={() => handleDelete(deletingId)} style={{ fontSize: 13, color: '#EF4444', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif', fontWeight: 600 }}>Delete</button>
            <button onClick={() => setDeletingId(null)} style={{ fontSize: 13, color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Nunito Sans, sans-serif' }}>Cancel</button>
          </div>
        )}

        {/* Input bar — always pinned to bottom of sheet */}
        <div style={{
          flexShrink: 0,
          borderTop: '1px solid var(--border)',
          padding: '10px 12px',
          background: 'var(--bg)',
          display: 'flex',
          alignItems: 'flex-end',
          gap: 8,
        }}>
          {avatarEl((profile as any)?.avatar_url ?? null, (profile as any)?.display_name ?? null, 30)}
          <textarea
            ref={inputRef}
            value={text}
            onChange={e => setText(e.target.value)}
            onSelect={onSelect}
            onFocus={onInputFocus}
            placeholder="Add a comment…"
            rows={1}
            style={{
              flex: 1,
              padding: '9px 14px',
              borderRadius: 22,
              background: 'var(--card)',
              border: '1px solid var(--border)',
              color: 'var(--text)',
              fontSize: 14,
              fontFamily: 'Nunito Sans, sans-serif',
              resize: 'none',
              outline: 'none',
              lineHeight: 1.45,
              maxHeight: 100,
              overflowY: 'auto',
            }}
          />
          <button
            onClick={handleSubmit}
            disabled={!text.trim() || submitting}
            style={{
              padding: '9px 16px',
              borderRadius: 22,
              border: 'none',
              background: text.trim() && !submitting ? '#9B6FE8' : 'var(--border)',
              color: text.trim() && !submitting ? '#fff' : 'var(--text-muted)',
              fontFamily: 'Nunito Sans, sans-serif',
              fontWeight: 600,
              fontSize: 13,
              cursor: text.trim() && !submitting ? 'pointer' : 'default',
              flexShrink: 0,
              whiteSpace: 'nowrap',
              transition: 'background 0.15s',
            }}
          >
            {submitting ? '…' : 'Post'}
          </button>
        </div>
      </div>
    </>
  )
}
