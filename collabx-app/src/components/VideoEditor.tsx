'use client'

import { useState, useEffect, useRef } from 'react'

// ── Types ──────────────────────────────────────────────────────────────────────

export type TextOverlay = {
  id: string
  text: string
  x: number
  y: number
  color: string
  fontSize: number
}

export type VideoMetadata = {
  file: File
  trimStart: number
  trimEnd: number
  filterName: string
  textOverlays: TextOverlay[]
  speed: number
  originalVolume: number
  musicUrl: string
  musicTitle: string
  musicVolume: number
  caption: string
}

// ── Filter helper (exported for playback components) ──────────────────────────

export function getFilterCSS(filterName: string): string {
  const filters: Record<string, string> = {
    normal: 'none',
    warm:   'sepia(0.3) saturate(1.4) brightness(1.1)',
    cool:   'hue-rotate(30deg) saturate(0.9) brightness(1.05)',
    fade:   'brightness(1.1) contrast(0.85) saturate(0.8)',
    vivid:  'saturate(1.8) contrast(1.1)',
    noir:   'grayscale(1) contrast(1.2)',
    chrome: 'contrast(1.1) saturate(1.3) brightness(1.05)',
  }
  return filters[filterName] ?? 'none'
}

// ── Constants ─────────────────────────────────────────────────────────────────

const FILTERS = ['normal', 'warm', 'cool', 'fade', 'vivid', 'noir', 'chrome']
const SPEEDS  = [0.5, 1, 1.5, 2]
const TEXT_COLORS = ['#ffffff', '#000000', '#ef4444', '#f59e0b', '#22c55e', '#9b5cf6', '#ec4899']

// ── Component ─────────────────────────────────────────────────────────────────

interface VideoEditorProps {
  file: File
  onComplete: (metadata: VideoMetadata) => void
  onCancel: () => void
  submitting?: boolean
  submitProgress?: number
  submitError?: string
}

export default function VideoEditor({ file, onComplete, onCancel, submitting = false, submitProgress = 0, submitError = '' }: VideoEditorProps) {
  const [screen,         setScreen]         = useState<1 | 2 | 3>(1)
  const [duration,       setDuration]       = useState(0)
  const [trimStart,      setTrimStart]      = useState(0)
  const [trimEnd,        setTrimEnd]        = useState(0)
  const [currentTime,    setCurrentTime]    = useState(0)
  const [playing,        setPlaying]        = useState(false)
  const [filterName,     setFilterName]     = useState('normal')
  const [textOverlays,   setTextOverlays]   = useState<TextOverlay[]>([])
  const [addingText,     setAddingText]     = useState(false)
  const [newText,        setNewText]        = useState('')
  const [newTextColor,   setNewTextColor]   = useState('#ffffff')
  const [newFontSize,    setNewFontSize]    = useState(24)
  const [speed,          setSpeed]          = useState(1)
  const [originalVolume, setOriginalVolume] = useState(1)
  const [musicUrl,       setMusicUrl]       = useState('')
  const [musicTitle,     setMusicTitle]     = useState('')
  const [musicVolume,    setMusicVolume]    = useState(0.8)
  const [caption,        setCaption]        = useState('')

  const videoRef     = useRef<HTMLVideoElement>(null)
  const scrubberRef  = useRef<HTMLDivElement>(null)
  const trimStartRef = useRef(0)
  const trimEndRef   = useRef(0)
  const textDragRef  = useRef<{ id: string; startX: number; startY: number; initX: number; initY: number } | null>(null)

  // Keep refs in sync for use inside stable callbacks
  useEffect(() => { trimStartRef.current = trimStart }, [trimStart])
  useEffect(() => { trimEndRef.current   = trimEnd   }, [trimEnd])

  // One-time video setup on mount
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const url = URL.createObjectURL(file)
    v.src = url
    const onMeta  = () => { setDuration(v.duration); setTrimEnd(v.duration); trimEndRef.current = v.duration }
    const onPlay  = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onTime  = () => {
      setCurrentTime(v.currentTime)
      if (v.currentTime >= trimEndRef.current) v.currentTime = trimStartRef.current
    }
    v.addEventListener('loadedmetadata', onMeta)
    v.addEventListener('play',           onPlay)
    v.addEventListener('pause',          onPause)
    v.addEventListener('timeupdate',     onTime)
    return () => {
      URL.revokeObjectURL(url)
      v.removeEventListener('loadedmetadata', onMeta)
      v.removeEventListener('play',           onPlay)
      v.removeEventListener('pause',          onPause)
      v.removeEventListener('timeupdate',     onTime)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync speed / volume to video element
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.playbackRate = speed
    v.volume = originalVolume
  }, [speed, originalVolume])

  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      if (v.currentTime >= trimEndRef.current) v.currentTime = trimStartRef.current
      void v.play()
    } else {
      v.pause()
    }
  }

  // Trim handle pointer capture handlers
  const makeTrimHandlers = (which: 'start' | 'end') => ({
    onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
      e.preventDefault()
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    },
    onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
      if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return
      if (!scrubberRef.current || duration === 0) return
      const rect = scrubberRef.current.getBoundingClientRect()
      const pct  = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
      const t    = pct * duration
      if (which === 'start') {
        const v = Math.min(t, trimEnd - 0.5)
        setTrimStart(v)
        if (videoRef.current) videoRef.current.currentTime = v
      } else {
        const v = Math.max(t, trimStart + 0.5)
        setTrimEnd(v)
        if (videoRef.current) videoRef.current.currentTime = v
      }
    },
    onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
      ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
    },
  })

  // Text overlay drag handlers
  const handleTextPointerDown = (e: React.PointerEvent<HTMLDivElement>, o: TextOverlay) => {
    e.preventDefault(); e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    textDragRef.current = { id: o.id, startX: e.clientX, startY: e.clientY, initX: o.x, initY: o.y }
  }
  const handleTextPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId) || !textDragRef.current) return
    const v = videoRef.current
    if (!v) return
    const rect = v.getBoundingClientRect()
    const dx   = ((e.clientX - textDragRef.current.startX) / rect.width)  * 100
    const dy   = ((e.clientY - textDragRef.current.startY) / rect.height) * 100
    const newX = Math.max(0, Math.min(100, textDragRef.current.initX + dx))
    const newY = Math.max(0, Math.min(100, textDragRef.current.initY + dy))
    const { id } = textDragRef.current
    setTextOverlays(prev => prev.map(o => o.id === id ? { ...o, x: newX, y: newY } : o))
  }
  const handleTextPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
    textDragRef.current = null
  }

  const confirmAddText = () => {
    if (!newText.trim()) { setAddingText(false); return }
    setTextOverlays(prev => [...prev, { id: Date.now().toString(), text: newText.trim(), x: 50, y: 40, color: newTextColor, fontSize: newFontSize }])
    setNewText(''); setAddingText(false)
  }

  const handleNext = () => {
    if (submitting) return
    if (screen < 3) { setScreen(s => (s + 1) as 1 | 2 | 3); return }
    onComplete({ file, trimStart, trimEnd, filterName, textOverlays, speed, originalVolume, musicUrl, musicTitle, musicVolume, caption })
  }
  const handleBack = () => {
    if (submitting) return
    if (screen === 1) { onCancel(); return }
    setScreen(s => (s - 1) as 1 | 2 | 3)
  }

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  const trimStartPct = duration > 0 ? (trimStart    / duration) * 100 : 0
  const trimEndPct   = duration > 0 ? (trimEnd      / duration) * 100 : 100
  const currentPct   = duration > 0 ? (currentTime  / duration) * 100 : 0
  const startHandlers = makeTrimHandlers('start')
  const endHandlers   = makeTrimHandlers('end')

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 800, background: '#000', display: 'flex', flexDirection: 'column' }}>

      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(env(safe-area-inset-top) + 12px) 16px 12px', background: 'rgba(0,0,0,0.9)', flexShrink: 0, zIndex: 10 }}>
        <button onClick={handleBack} disabled={submitting} style={{ background: 'none', border: 'none', color: '#fff', cursor: submitting ? 'wait' : 'pointer', padding: '4px', display: 'flex', alignItems: 'center', opacity: submitting ? .45 : 1 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span style={{ color: '#fff', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '17px', fontWeight: 300 }}>
          {screen === 1 ? 'Trim' : screen === 2 ? 'Edit' : 'Caption'}
        </span>
        <button onClick={handleNext} disabled={submitting} style={{ background: screen === 3 ? '#9b5cf6' : 'rgba(255,255,255,0.1)', border: screen === 3 ? 'none' : '1px solid rgba(255,255,255,0.3)', color: '#fff', cursor: submitting ? 'wait' : 'pointer', padding: '7px 16px', borderRadius: '20px', fontSize: '14px', fontFamily: 'Inter, sans-serif', fontWeight: 500, opacity: submitting ? .7 : 1 }}>
          {submitting ? `${submitProgress}%` : screen === 3 ? 'Share' : 'Next →'}
        </button>
      </div>

      {/* Video preview — shared across all screens */}
      <div style={{ position: 'relative', flex: screen === 3 ? '0 0 42dvh' : '1 1 0', overflow: 'hidden', background: '#000' }}>
        <video
          ref={videoRef}
          loop playsInline
          onClick={togglePlay}
          style={{ width: '100%', height: '100%', objectFit: 'contain', filter: getFilterCSS(filterName), cursor: 'pointer', display: 'block' }}
        />
        {/* Draggable text overlays */}
        {textOverlays.map(o => (
          <div
            key={o.id}
            onPointerDown={e => handleTextPointerDown(e, o)}
            onPointerMove={handleTextPointerMove}
            onPointerUp={handleTextPointerUp}
            style={{ position: 'absolute', left: `${o.x}%`, top: `${o.y}%`, transform: 'translate(-50%, -50%)', color: o.color, fontSize: `${o.fontSize}px`, fontFamily: 'Inter, sans-serif', fontWeight: 700, textShadow: '0 1px 4px rgba(0,0,0,0.8)', cursor: 'grab', userSelect: 'none', touchAction: 'none', zIndex: 5, whiteSpace: 'nowrap' }}
          >
            {o.text}
          </div>
        ))}
        {/* Paused indicator */}
        {!playing && (
          <div onClick={togglePlay} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', zIndex: 3 }}>
            <div style={{ background: 'rgba(0,0,0,0.38)', borderRadius: '50%', width: '60px', height: '60px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="#fff"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            </div>
          </div>
        )}
      </div>

      {/* ── Screen 1: Trim ── */}
      {screen === 1 && (
        <div style={{ background: '#111', padding: '16px', flexShrink: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '12px', fontFamily: 'Inter, sans-serif' }}>{fmt(trimStart)}</span>
            <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '12px', fontFamily: 'Inter, sans-serif' }}>{fmt(trimEnd)} / {fmt(duration)}</span>
          </div>
          <div ref={scrubberRef} style={{ position: 'relative', height: '40px', borderRadius: '4px', background: '#2a2a2a', userSelect: 'none' }}>
            {/* Selected range highlight */}
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${trimStartPct}%`, width: `${trimEndPct - trimStartPct}%`, background: 'rgba(155,92,246,0.22)', border: '2px solid #9b5cf6', borderRadius: '2px', pointerEvents: 'none' }} />
            {/* Playhead */}
            <div style={{ position: 'absolute', top: 0, bottom: 0, width: '2px', background: '#ef4444', left: `${currentPct}%`, transform: 'translateX(-50%)', borderRadius: '1px', zIndex: 2, pointerEvents: 'none' }} />
            {/* Start handle */}
            <div
              {...startHandlers}
              style={{ position: 'absolute', left: `${trimStartPct}%`, top: 0, bottom: 0, width: '22px', transform: 'translateX(-50%)', cursor: 'ew-resize', zIndex: 3, display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none' }}
            >
              <div style={{ width: '6px', height: '28px', background: '#9b5cf6', borderRadius: '3px' }} />
            </div>
            {/* End handle */}
            <div
              {...endHandlers}
              style={{ position: 'absolute', left: `${trimEndPct}%`, top: 0, bottom: 0, width: '22px', transform: 'translateX(-50%)', cursor: 'ew-resize', zIndex: 3, display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none' }}
            >
              <div style={{ width: '6px', height: '28px', background: '#9b5cf6', borderRadius: '3px' }} />
            </div>
          </div>
          <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'center' }}>
            <button onClick={togglePlay} style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '50%', width: '44px', height: '44px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {playing
                ? <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
                : <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><polygon points="5 3 19 12 5 21 5 3"/></svg>}
            </button>
          </div>
        </div>
      )}

      {/* ── Screen 2: Edit ── */}
      {screen === 2 && (
        <div style={{ background: '#111', overflowY: 'auto', flexShrink: 0, maxHeight: '48dvh', paddingBottom: 'env(safe-area-inset-bottom)' }}>

          {/* Filters */}
          <div style={{ paddingTop: '12px' }}>
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '0 16px 8px', fontFamily: 'Inter, sans-serif' }}>Filter</p>
            <div style={{ display: 'flex', gap: '10px', padding: '0 16px 4px', overflowX: 'auto' }}>
              {FILTERS.map(f => (
                <button key={f} onClick={() => setFilterName(f)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', background: 'none', border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0 }}>
                  <div style={{ width: '56px', height: '56px', borderRadius: '8px', overflow: 'hidden', border: filterName === f ? '2.5px solid #9b5cf6' : '2px solid rgba(255,255,255,0.12)' }}>
                    <div style={{ width: '100%', height: '100%', filter: getFilterCSS(f), background: 'linear-gradient(135deg, #667eea, #764ba2)' }} />
                  </div>
                  <span style={{ color: filterName === f ? '#9b5cf6' : 'rgba(255,255,255,0.45)', fontSize: '9px', fontFamily: 'Inter, sans-serif', textTransform: 'capitalize' }}>{f}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Text overlays */}
          <div style={{ padding: '12px 16px 0' }}>
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '8px', fontFamily: 'Inter, sans-serif' }}>Text</p>
            {addingText ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <input
                  autoFocus value={newText} onChange={e => setNewText(e.target.value)} placeholder="Type text…" maxLength={60}
                  onKeyDown={e => { if (e.key === 'Enter') confirmAddText() }}
                  style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: '8px', padding: '10px 12px', color: '#fff', fontSize: '14px', outline: 'none', fontFamily: 'Inter, sans-serif' }}
                />
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                  {TEXT_COLORS.map(c => (
                    <button key={c} onClick={() => setNewTextColor(c)} style={{ width: '22px', height: '22px', borderRadius: '50%', background: c, padding: 0, cursor: 'pointer', flexShrink: 0, border: newTextColor === c ? '2.5px solid #9b5cf6' : '2px solid rgba(255,255,255,0.22)' }} />
                  ))}
                  <input type="range" min={14} max={48} value={newFontSize} onChange={e => setNewFontSize(Number(e.target.value))} style={{ flex: 1, minWidth: '60px', accentColor: '#9b5cf6' }} />
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={() => setAddingText(false)} style={{ flex: 1, padding: '9px', borderRadius: '8px', background: 'rgba(255,255,255,0.07)', border: 'none', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontSize: '14px', fontFamily: 'Inter, sans-serif' }}>Cancel</button>
                  <button onClick={confirmAddText} style={{ flex: 1, padding: '9px', borderRadius: '8px', background: '#9b5cf6', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 500, fontFamily: 'Inter, sans-serif' }}>Add</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setAddingText(true)} style={{ width: '100%', textAlign: 'left', background: 'rgba(255,255,255,0.05)', border: '1px dashed rgba(255,255,255,0.2)', borderRadius: '8px', padding: '9px 14px', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'Inter, sans-serif' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Add Text
              </button>
            )}
            {textOverlays.length > 0 && (
              <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {textOverlays.map(o => (
                  <div key={o.id} style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(255,255,255,0.07)', borderRadius: '6px', padding: '3px 8px 3px 6px' }}>
                    <span style={{ color: o.color, fontSize: '12px', fontFamily: 'Inter, sans-serif' }}>{o.text}</span>
                    <button onClick={() => setTextOverlays(p => p.filter(x => x.id !== o.id))} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', padding: '0 0 0 2px', fontSize: '16px', lineHeight: 1 }}>×</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Speed */}
          <div style={{ padding: '12px 16px 0' }}>
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '8px', fontFamily: 'Inter, sans-serif' }}>Speed</p>
            <div style={{ display: 'flex', gap: '8px' }}>
              {SPEEDS.map(s => (
                <button key={s} onClick={() => setSpeed(s)} style={{ flex: 1, padding: '9px 0', borderRadius: '8px', border: speed === s ? '1px solid #9b5cf6' : '1px solid rgba(255,255,255,0.12)', background: speed === s ? 'rgba(155,92,246,0.18)' : 'rgba(255,255,255,0.04)', color: speed === s ? '#9b5cf6' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: '13px', fontWeight: speed === s ? 600 : 400, fontFamily: 'Inter, sans-serif' }}>{s}×</button>
              ))}
            </div>
          </div>

          {/* Audio */}
          <div style={{ padding: '12px 16px 16px' }}>
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '10px', fontFamily: 'Inter, sans-serif' }}>Audio</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '12px', fontFamily: 'Inter, sans-serif', width: '76px', flexShrink: 0 }}>Original</span>
                <input type="range" min={0} max={1} step={0.05} value={originalVolume} onChange={e => setOriginalVolume(Number(e.target.value))} style={{ flex: 1, accentColor: '#9b5cf6' }} />
                <span style={{ color: 'rgba(255,255,255,0.35)', fontSize: '11px', fontFamily: 'Inter, sans-serif', width: '32px', textAlign: 'right' }}>{Math.round(originalVolume * 100)}%</span>
              </div>
              <input value={musicUrl} onChange={e => setMusicUrl(e.target.value)} placeholder="Music URL (optional)"
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '7px', padding: '8px 12px', color: '#fff', fontSize: '13px', outline: 'none', fontFamily: 'Inter, sans-serif' }}
              />
              {musicUrl && (
                <>
                  <input value={musicTitle} onChange={e => setMusicTitle(e.target.value)} placeholder="Song name (shown in ticker)"
                    style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '7px', padding: '8px 12px', color: '#fff', fontSize: '13px', outline: 'none', fontFamily: 'Inter, sans-serif' }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '12px', fontFamily: 'Inter, sans-serif', width: '76px', flexShrink: 0 }}>Music Vol</span>
                    <input type="range" min={0} max={1} step={0.05} value={musicVolume} onChange={e => setMusicVolume(Number(e.target.value))} style={{ flex: 1, accentColor: '#9b5cf6' }} />
                    <span style={{ color: 'rgba(255,255,255,0.35)', fontSize: '11px', fontFamily: 'Inter, sans-serif', width: '32px', textAlign: 'right' }}>{Math.round(musicVolume * 100)}%</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Screen 3: Caption ── */}
      {screen === 3 && (
        <div style={{ background: '#111', padding: '16px', flexShrink: 0, paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
          {submitting && <div style={{ height: '4px', borderRadius: '2px', background: 'rgba(255,255,255,.14)', overflow: 'hidden', marginBottom: '12px' }}><div style={{ height: '100%', width: `${submitProgress}%`, background: '#9b5cf6', transition: 'width .2s ease' }} /></div>}
          {submitError && <p role="alert" style={{ margin: '0 0 12px', color: '#fca5a5', fontFamily: 'Inter, sans-serif', fontSize: '13px' }}>{submitError}</p>}
          <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '8px', fontFamily: 'Inter, sans-serif' }}>Caption</p>
          <div style={{ position: 'relative' }}>
            <textarea
              value={caption} onChange={e => setCaption(e.target.value.slice(0, 150))} placeholder="Add a caption…" rows={3}
              style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#fff', fontSize: '14px', resize: 'none', outline: 'none', boxSizing: 'border-box', fontFamily: 'Inter, sans-serif' }}
            />
            <span style={{ position: 'absolute', bottom: '8px', right: '10px', fontSize: '10px', color: 'rgba(255,255,255,0.25)', pointerEvents: 'none', fontFamily: 'Inter, sans-serif' }}>{caption.length}/150</span>
          </div>
          <div style={{ marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {filterName !== 'normal' && <span style={{ color: '#9b5cf6', fontSize: '11px', background: 'rgba(155,92,246,0.12)', borderRadius: '6px', padding: '3px 8px', fontFamily: 'Inter, sans-serif' }}>{filterName}</span>}
            {speed !== 1 && <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '11px', background: 'rgba(255,255,255,0.07)', borderRadius: '6px', padding: '3px 8px', fontFamily: 'Inter, sans-serif' }}>{speed}×</span>}
            {musicTitle && <span style={{ color: '#9b5cf6', fontSize: '11px', background: 'rgba(155,92,246,0.12)', borderRadius: '6px', padding: '3px 8px', fontFamily: 'Inter, sans-serif' }}>♪ {musicTitle}</span>}
            {duration > 0 && <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: '11px', background: 'rgba(255,255,255,0.07)', borderRadius: '6px', padding: '3px 8px', fontFamily: 'Inter, sans-serif' }}>{fmt(trimEnd - trimStart)}</span>}
          </div>
        </div>
      )}

    </div>
  )
}
