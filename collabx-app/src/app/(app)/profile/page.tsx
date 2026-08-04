'use client'

import { useState, useEffect, useRef, type RefObject, type MutableRefObject, type Dispatch, type SetStateAction } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { useReadiness } from '@/context/ReadinessContext'
import ProfileSkeleton from '@/components/ProfileSkeleton'
import { supabase, createManagedChannel } from '@/lib/supabase'
import { qt } from '@/lib/queryWithTimeout'
import { usePageData, notReady } from '@/lib/pageData'
import { goExternal } from '@/lib/externalRedirect'
import { authenticatedPost } from '@/lib/authenticatedApi'
import StoryViewer from '@/components/StoryViewer'
import type { Story } from '@/components/StoryViewer'
import ReelPlayer from '@/components/ReelPlayer'
import NotificationBell from '@/components/NotificationBell'
import VideoEditor from '@/components/VideoEditor'
import type { VideoMetadata } from '@/components/VideoEditor'
import MediaViewer from '@/components/MediaViewer'
import { isVideoUrl } from '@/components/MediaViewer'
import { useSheetDrag } from '@/hooks/useSheetDrag'
import type { MediaItem } from '@/components/MediaViewer'
import { DollarSign, CalendarDays, Archive, UserPen, SlidersHorizontal, Headphones, LogOut } from 'lucide-react'
import VerifiedBadge from '@/components/VerifiedBadge'
import ProfileStats from '@/components/ProfileStats'
import { useTokenPurchaseReturn } from '@/hooks/useTokenPurchaseReturn'
import { uploadVideoToStream, publishReel } from '@/lib/streamUpload'

declare global { interface Window { __collabxUploading?: boolean } }

// ─── Upload helpers ────────────────────────────────────────────────────────────

type SlotStatus = 'idle' | 'uploading' | 'done' | 'error'

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm']

function validateFile(file: File): string | null {
  if (file.size > 10 * 1024 * 1024) return 'Max 10MB per image'
  if (!ALLOWED_TYPES.includes(file.type)) return 'JPG, PNG, GIF or WebP only'
  return null
}

function validateFileMedia(file: File): string | null {
  const isVideo = ALLOWED_VIDEO_TYPES.includes(file.type)
  if (isVideo && file.size > 100 * 1024 * 1024) return 'Max 100MB per video'
  if (!isVideo && file.size > 10 * 1024 * 1024) return 'Max 10MB per image'
  if (!ALLOWED_TYPES.includes(file.type) && !ALLOWED_VIDEO_TYPES.includes(file.type)) return 'JPG, PNG, GIF, WebP, MP4, MOV or WebM only'
  return null
}

async function uploadWithRetry(bucket: string, path: string, file: File, retries = 3): Promise<string> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const { data, error } = await supabase.storage.from(bucket).upload(path, file, { upsert: true, contentType: file.type })
    if (!error && data) {
      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(data.path)
      return urlData.publicUrl
    }
    if (attempt < retries) await new Promise(r => setTimeout(r, Math.pow(3, attempt - 1) * 1000))
    else throw new Error(error?.message ?? 'Upload failed')
  }
  throw new Error('Upload failed after retries')
}

async function uploadWithTimeout(bucket: string, path: string, file: File, timeoutMs = 60000): Promise<string> {
  return Promise.race([
    uploadWithRetry(bucket, path, file),
    new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Upload timed out')), timeoutMs)),
  ])
}

function publicStoragePath(url: string, bucket: string) {
  try {
    const marker = `/storage/v1/object/public/${bucket}/`
    const index = new URL(url).pathname.indexOf(marker)
    return index >= 0 ? decodeURIComponent(new URL(url).pathname.slice(index + marker.length)) : null
  } catch { return null }
}

async function uploadPrivateWithTimeout(path: string, file: File, timeoutMs = 120000): Promise<string> {
  const upload = async () => {
    const { data, error } = await supabase.storage
      .from('private-content')
      .upload(path, file, { upsert: true, contentType: file.type })
    if (error || !data) throw error ?? new Error('Upload failed')
    return data.path
  }
  return Promise.race([
    upload(),
    new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Upload timed out')), timeoutMs)),
  ])
}

async function signPrivateMedia(values: string[]): Promise<string[]> {
  return Promise.all(values.map(async value => {
    if (!value || /^https?:\/\//i.test(value)) return value
    const { data } = await supabase.storage.from('private-content').createSignedUrl(value, 60 * 60)
    return data?.signedUrl ?? ''
  }))
}

async function compressImage(file: File, maxWidthPx = 1200, quality = 0.8): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, maxWidthPx / Math.max(img.naturalWidth, img.naturalHeight))
      const w = Math.round(img.naturalWidth * scale)
      const h = Math.round(img.naturalHeight * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, w, h)
      canvas.toBlob(blob => {
        if (!blob) { resolve(file); return }
        resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }))
      }, 'image/jpeg', quality)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file) }
    img.src = url
  })
}

// ─── DarkToggle ────────────────────────────────────────────────────────────────

// ─── BottomSheet ───────────────────────────────────────────────────────────────

function BottomSheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const sheetDrag = useSheetDrag(onClose)
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }} />
      <div
        style={{ position: 'relative', zIndex: 1, background: 'var(--card)', borderRadius: '20px 20px 0 0', border: '1px solid var(--border)', borderBottom: 'none', paddingBottom: 'calc(var(--bottom-nav-h) + 4px)', ...sheetDrag.sheetStyle }}
      >
        <div {...sheetDrag.handleProps} style={{ touchAction: 'none', cursor: 'grab', padding: '12px 0 8px' }}><div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto' }} /></div>
        <button onClick={onClose} style={{ position: 'absolute', top: '12px', right: '16px', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '0', lineHeight: 1 }}>×</button>
        {children}
      </div>
    </div>
  )
}

// ─── DeleteModal ─────────────────────────────────────────────────────────────

function DeleteModal({ deleteConfirmText, setDeleteConfirmText, deleteLoading, setDeleteLoading, deleteError, setDeleteError, onClose, onDeleted }: {
  deleteConfirmText: string; setDeleteConfirmText: (v: string) => void
  deleteLoading: boolean; setDeleteLoading: (v: boolean) => void
  deleteError: string; setDeleteError: (v: string) => void
  onClose: () => void; onDeleted: () => void
}) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '400px', background: 'var(--card)', borderRadius: '16px', border: '1px solid rgba(239,68,68,0.2)', padding: '28px' }}>
        <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '22px', color: 'var(--text)', marginBottom: '8px' }}>Delete your account?</h3>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px', lineHeight: 1.65, fontFamily: 'Inter, sans-serif' }}>This permanently deletes your account and all data. Cannot be undone.</p>
        {deleteError && <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '8px', padding: '9px 12px', marginBottom: '14px', fontSize: '13px', color: '#ef4444', fontFamily: 'Inter, sans-serif' }}>{deleteError}</div>}
        <label style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.8px', fontFamily: 'Inter, sans-serif' }}>Type DELETE to confirm</label>
        <input type="text" value={deleteConfirmText} onChange={e => setDeleteConfirmText(e.target.value)} placeholder="DELETE" style={{ width: '100%', padding: '11px 14px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', marginBottom: '16px' }} />
        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={onClose} style={{ flex: 1, padding: '11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Cancel</button>
          <button
            disabled={deleteConfirmText !== 'DELETE' || deleteLoading}
            onClick={async () => {
              if (deleteConfirmText !== 'DELETE') return
              setDeleteLoading(true); setDeleteError('')
              try {
                const { data: { session } } = await supabase.auth.getSession()
                const res = await fetch('/api/account/delete', { method: 'DELETE', headers: { Authorization: `Bearer ${session?.access_token}` } })
                if (!res.ok) { const { error } = await res.json(); setDeleteError(error ?? 'Something went wrong'); setDeleteLoading(false); return }
                await supabase.auth.signOut(); onDeleted()
              } catch { setDeleteError('Network error. Please try again.'); setDeleteLoading(false) }
            }}
            style={{ flex: 1, padding: '11px', borderRadius: '10px', border: 'none', background: deleteConfirmText === 'DELETE' ? '#ef4444' : 'rgba(239,68,68,0.15)', color: deleteConfirmText === 'DELETE' ? '#fff' : 'rgba(239,68,68,0.35)', fontSize: '13px', fontWeight: 500, cursor: deleteConfirmText === 'DELETE' && !deleteLoading ? 'pointer' : 'not-allowed', opacity: deleteLoading ? 0.6 : 1, fontFamily: 'Inter, sans-serif' }}
          >
            {deleteLoading ? 'Deleting…' : 'Delete Account'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Saved Reels Grid ──────────────────────────────────────────────────────────

function SavedReelsGrid({ userId }: { userId: string }) {
  const [savedReels, setSavedReels] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [playerIndex, setPlayerIndex] = useState(0)
  const [showPlayer, setShowPlayer] = useState(false)

  useEffect(() => {
    setLoading(true)
    ;(supabase as any)
      .from('saved_reels')
      .select('reel_id, reels:reel_id(id, creator_id, video_url, thumbnail_url, caption, token_count, filter_name, text_overlays, speed, original_volume, music_title, creator:profiles!creator_id(display_name, avatar_url))')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .then(({ data }: any) => {
        setSavedReels((data ?? []).map((r: any) => r.reels).filter(Boolean))
        setLoading(false)
      }, () => { setLoading(false) })
  }, [userId])

  if (loading) {
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px' }}>
        {[...Array(6)].map((_, i) => (
          <div key={i} className="skeleton" style={{ aspectRatio: '1' }} />
        ))}
      </div>
    )
  }

  if (savedReels.length === 0) {
    return (
      <div style={{ padding: '48px 20px', textAlign: 'center' }}>
        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>
          No saved reels yet
        </p>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
          Tap the bookmark icon on any reel to save it here.
        </p>
      </div>
    )
  }

  const playableReels = savedReels.filter(reel => Boolean(reel.video_url))

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px' }}>
      {savedReels.map((reel: any) => (
        <button
          key={reel.id}
          type="button"
          onClick={() => {
            const playableIndex = playableReels.findIndex(item => item.id === reel.id)
            if (playableIndex >= 0) { setPlayerIndex(playableIndex); setShowPlayer(true) }
          }}
          aria-label="Play saved reel"
          style={{ aspectRatio: '1', overflow: 'hidden', position: 'relative', background: 'var(--card)', border: 'none', padding: 0, cursor: 'pointer', width: '100%' }}
        >
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2, pointerEvents: 'none' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="rgba(255,255,255,0.8)"><path d="M8 5v14l11-7z"/></svg>
          </div>
          {reel.thumbnail_url && (
            <img
              src={reel.thumbnail_url}
              alt=""
              loading="lazy"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
        </button>
      ))}
      </div>
      {showPlayer && playableReels.length > 0 && (
        <ReelPlayer
          reels={playableReels.map(reel => ({
            id: reel.id,
            creator_id: reel.creator_id,
            video_url: reel.video_url,
            thumbnail_url: reel.thumbnail_url ?? null,
            caption: reel.caption ?? null,
            token_count: reel.token_count ?? 0,
            filter_name: reel.filter_name ?? null,
            text_overlays: reel.text_overlays ?? null,
            speed: reel.speed ?? null,
            original_volume: reel.original_volume ?? null,
            music_title: reel.music_title ?? null,
            creator_name: reel.creator?.display_name ?? 'Creator',
            creator_avatar: reel.creator?.avatar_url ?? null,
          }))}
          initialIndex={playerIndex}
          creatorName="Creator"
          creatorAvatar={null}
          creatorId={playableReels[playerIndex]?.creator_id ?? ''}
          onClose={() => setShowPlayer(false)}
        />
      )}
    </>
  )
}

// ─── Main page ─────────────────────────────────────────────────────────────────

type ContentTab = 'reels' | 'cards' | 'saved'

export default function MyProfilePage() {
  const { user, profile, loading, refreshProfile, signOut } = useAuth()
  const { status: readinessStatus } = useReadiness()
  const router = useRouter()
  const autoRetryRef = useRef(false)
  const [autoRetrying, setAutoRetrying] = useState(false)

  const [avatarUrl,    setAvatarUrl]    = useState<string | null>(null)
  const [bio,          setBio]          = useState<string | null>(null)
  const [bioExpanded,  setBioExpanded]  = useState(false)
  const [cxVerified,   setCxVerified]   = useState(false)
  const [contentTab,   setContentTab]   = useState<ContentTab>('reels')
  const avatarFileRef  = useRef<HTMLInputElement>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)

  // Sheets & toast
  const [showAvatarSheet,    setShowAvatarSheet]    = useState(false)
  const [showPhotoZoomModal, setShowPhotoZoomModal] = useState(false)
  const [showMenuSheet,      setShowMenuSheet]      = useState(false)
  const [showFansSheet,      setShowFansSheet]      = useState(false)
  const [showFollowingSheet, setShowFollowingSheet] = useState(false)
  const [showRosterSheet,    setShowRosterSheet]    = useState(false)
  const [showTokenShop,      setShowTokenShop]      = useState(false)
  const [buyingTokenId,      setBuyingTokenId]      = useState<string | null>(null)
  const [toast,              setToast]              = useState<string | null>(null)

  // Stats
  const [tokenBalance,  setTokenBalance]  = useState(0)
  const [fansCount,     setFansCount]     = useState(0)
  const [followingCount,setFollowingCount]= useState(0)
  const [rosterCount,   setRosterCount]   = useState(0)
  const [likesCount,    setLikesCount]    = useState(0)
  const [postsCount,    setPostsCount]    = useState(0)
  const [reelsCount,    setReelsCount]    = useState(0)
  const [cardCount,     setCardCount]     = useState(0)
  const [likesTotal,    setLikesTotal]    = useState(0)
  const [viewsTotal,    setViewsTotal]    = useState(0)
  const [reelsList,     setReelsList]     = useState<{ id: string; video_url: string; thumbnail_url: string | null; caption: string | null; token_count: number }[]>([])
  const [reelFile,       setReelFile]       = useState<File | null>(null)
  const [reelPreviewUrl, setReelPreviewUrl] = useState<string | null>(null)
  const [reelCaption,    setReelCaption]    = useState('')
  const [reelUploading,  setReelUploading]  = useState(false)
  const [reelErr,        setReelErr]        = useState('')
  const reelFileRef = useRef<HTMLInputElement>(null)
  const [showVideoEditor, setShowVideoEditor] = useState(false)
  const [editorFile,      setEditorFile]      = useState<File | null>(null)
  const [rtagsCount,    setRtagsCount]    = useState(0)
  const [hasStories,    setHasStories]    = useState(false)

  // Sheet lists (lazy)
  const [fansList,      setFansList]      = useState<any[]>([])
  const [followingList, setFollowingList] = useState<any[]>([])
  const [rosterList,    setRosterList]    = useState<any[]>([])

  // ── Discovery Cards ──────────────────────────────────────────────────────────
  const cardUrlsRef   = useRef<string[]>(Array(6).fill(''))
  const [cardUrls,    setCardUrls]    = useState<string[]>(Array(6).fill(''))
  const [cardStatus,  setCardStatus]  = useState<SlotStatus[]>(Array(6).fill('idle' as SlotStatus))
  const [cardErr,     setCardErr]     = useState<string[]>(Array(6).fill(''))
  const cardSlotRefs  = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null))
  const cardMultiRef  = useRef<HTMLInputElement>(null)

  // ── Preview Content ──────────────────────────────────────────────────────────
  const previewUrlsRef  = useRef<string[]>(Array(6).fill(''))
  const [previewUrls,   setPreviewUrls]   = useState<string[]>(Array(6).fill(''))
  const [previewStatus, setPreviewStatus] = useState<SlotStatus[]>(Array(6).fill('idle' as SlotStatus))
  const [previewErr,    setPreviewErr]    = useState<string[]>(Array(6).fill(''))
  const previewSlotRefs = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null))
  const previewMultiRef = useRef<HTMLInputElement>(null)

  // ── Vault / Exclusive ────────────────────────────────────────────────────────
  const vaultUrlsRef  = useRef<string[]>(Array(6).fill(''))
  const [vaultUrls,   setVaultUrls]   = useState<string[]>(Array(6).fill(''))
  const [vaultStatus, setVaultStatus] = useState<SlotStatus[]>(Array(6).fill('idle' as SlotStatus))
  const [vaultErr,    setVaultErr]    = useState<string[]>(Array(6).fill(''))
  const vaultSlotRefs = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null))
  const vaultMultiRef = useRef<HTMLInputElement>(null)
  const [unlockPrice, setUnlockPrice] = useState('9.99')
  const [savingPrice, setSavingPrice] = useState(false)
  const [priceSaved,  setPriceSaved]  = useState(false)


  // Reel player
  const [showReelPlayer,    setShowReelPlayer]    = useState(false)
  const [reelPlayerIndex,   setReelPlayerIndex]   = useState(0)

  // Vault media viewer
  const [showVaultViewer,   setShowVaultViewer]   = useState(false)
  const [vaultViewerIndex,  setVaultViewerIndex]  = useState(0)
  const [showCardViewer, setShowCardViewer] = useState(false)
  const [cardViewerIndex, setCardViewerIndex] = useState(0)
  const [replacingReelId, setReplacingReelId] = useState<string | null>(null)

  // Delete modal
  const [showDeleteModal,   setShowDeleteModal]   = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleteLoading,     setDeleteLoading]     = useState(false)
  const [deleteError,       setDeleteError]       = useState('')

  // Manage Account submenu
  const [showManageAccount,  setShowManageAccount]  = useState(false)
  const [maEmail,            setMaEmail]            = useState('')
  const [maEmailSent,        setMaEmailSent]        = useState(false)
  const [maPassword,         setMaPassword]         = useState('')
  const [maPasswordConfirm,  setMaPasswordConfirm]  = useState('')
  const [maPasswordSaved,    setMaPasswordSaved]    = useState(false)
  const [maDeleteInput,      setMaDeleteInput]      = useState('')
  const [maDeleting,         setMaDeleting]         = useState(false)
  const [maError,            setMaError]            = useState('')

  // Story upload panel
  const [showStoryPanel,       setShowStoryPanel]       = useState(false)
  const [storyTab,             setStoryTab]             = useState<'camera' | 'library'>('camera')
  const [storyCapture,         setStoryCapture]         = useState<{ type: 'image' | 'video'; url: string; metadata?: VideoMetadata; file?: File } | null>(null)
  const [storyCaption,         setStoryCaption]         = useState('')
  const [storyUploading,       setStoryUploading]       = useState(false)
  const [storyErr,             setStoryErr]             = useState('')
  const [showStoryVideoEditor, setShowStoryVideoEditor] = useState(false)
  const [storyEditorFile,      setStoryEditorFile]      = useState<File | null>(null)
  const cameraVideoRef   = useRef<HTMLVideoElement>(null)
  const cameraStreamRef  = useRef<MediaStream | null>(null)
  const storyFileRef     = useRef<HTMLInputElement>(null)
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user')
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [torchOn, setTorchOn] = useState(false)
  const [captureCountdown, setCaptureCountdown] = useState<number>(0)
  const [countingDown, setCountingDown] = useState<number | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recordedChunksRef = useRef<Blob[]>([])
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const recordingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const maxRecordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const menuStartYRef    = useRef(0)
  const lpTimerRef       = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lpFiredRef       = useRef(false)

  // My own active stories (for viewing my own story ring)
  const [myStories, setMyStories] = useState<Story[]>([])
  const [showMyStories, setShowMyStories] = useState(false)

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'
  const isUploading = cardStatus.includes('uploading') || previewStatus.includes('uploading') || vaultStatus.includes('uploading') || reelUploading
  const MEDIA_ACCEPT = 'image/*,video/mp4,video/quicktime,video/webm'

  // ── Avatar tap / long-press ──────────────────────────────────────────────────
  const handleAvatarSingleTap = async () => {
    if (hasStories) {
      const { data } = await supabase
        .from('stories')
        .select('id, media_url, media_type, caption, created_at, expires_at')
        .eq('creator_id', user!.id)
        .gt('expires_at', new Date().toISOString())
        .eq('is_archived', false)
        .order('created_at', { ascending: true })
      if (data && data.length > 0) {
        setMyStories(data as Story[])
        setShowMyStories(true)
        return
      }
    }
    setShowAvatarSheet(true)
  }

  const handleAvatarPointerDown = () => {
    lpFiredRef.current = false
    lpTimerRef.current = setTimeout(() => {
      lpFiredRef.current = true
      setShowAvatarSheet(true)
    }, 500)
  }

  const handleAvatarPointerUp = () => {
    if (lpTimerRef.current) { clearTimeout(lpTimerRef.current); lpTimerRef.current = null }
    if (!lpFiredRef.current) handleAvatarSingleTap()
  }

  const handleAvatarPointerCancel = () => {
    if (lpTimerRef.current) { clearTimeout(lpTimerRef.current); lpTimerRef.current = null }
  }

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (profile) {
      setAvatarUrl(profile.avatar_url ?? null)
      setBio((profile as any).bio ?? null)
      setCxVerified((profile as any).cx_verified ?? false)
    }
  }, [profile])

  useEffect(() => {
    if (!loading && user && !profile && readinessStatus === 'ready' && !autoRetryRef.current) {
      autoRetryRef.current = true
      setAutoRetrying(true)
      refreshProfile().finally(() => setAutoRetrying(false))
    }
  }, [loading, user, profile, readinessStatus])

  const { data: profileCache, status: profileStatus, reload: reloadProfile } = usePageData<{
    tokenBalance: number; fansCount: number; followingCount: number; reelsCount: number
    reelsList: { id: string; video_url: string; thumbnail_url: string | null; caption: string | null; token_count: number }[]
    hasStories: boolean; rtagsCount: number; rosterCount: number; likesCount: number
    cardUrls: string[]; previewUrls: string[]; vaultUrls: string[]; postsCount: number; unlockPrice: string
    likesTotal: number; viewsTotal: number; cardCount: number
  }>('cx_profile_cache', async () => {
    if (!user || !profile) notReady()
    const creatorUser = profile.user_type === 'creator' || profile.user_type === 'verified_creator'
    try {
      const [tokensRes, fansRes, followingRes, reelsRes, storiesRes, reelTagsRes, likesRes, swipeLikesRes] = await Promise.all([
        qt(supabase.from('tokens').select('balance, total_earned').eq('user_id', user.id).maybeSingle(), 'profile.tokens'),
        qt(supabase.from('roster').select('id', { count: 'exact', head: true }).eq('creator_id', user.id).in('status', ['trial', 'subscribed']), 'profile.fans'),
        qt(supabase.from('roster').select('id', { count: 'exact', head: true }).eq('fan_id', user.id).in('status', ['trial', 'subscribed']), 'profile.following'),
        qt(supabase.from('reels').select('id, video_url, thumbnail_url, caption, token_count, like_count', { count: 'exact' }).eq('creator_id', user.id).order('created_at', { ascending: false }), 'profile.reels'),
        qt(supabase.from('stories').select('id', { count: 'exact', head: true }).eq('creator_id', user.id).gt('expires_at', new Date().toISOString()).eq('is_archived', false), 'profile.stories'),
        qt(supabase.from('reel_tags').select('id', { count: 'exact', head: true }).eq('tagged_creator_id', user.id), 'profile.reel-tags'),
        qt(supabase.from('likes').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('reference_type', 'reel'), 'profile.likes'),
        qt((supabase as any).rpc('get_incoming_like_count'), 'profile.incoming-likes'),
      ])
      const profileData = profile as any
      const tokenBalance = (tokensRes.data as any)?.balance ?? 0
      const toArr = (raw: unknown) => { const arr = Array.isArray(raw) ? [...(raw as string[])] : []; while (arr.length < 6) arr.push(''); return arr }
      const cUrls = creatorUser && profileData ? toArr(profileData.discovery_card_urls) : Array(6).fill('')
      const pUrls = creatorUser && profileData ? toArr(profileData.preview_content_urls) : Array(6).fill('')
      const vUrls = creatorUser && profileData ? toArr(profileData.exclusive_content_urls) : Array(6).fill('')
      const postsCount = creatorUser && Array.isArray(profileData?.exclusive_content_urls) ? (profileData.exclusive_content_urls as string[]).filter(Boolean).length : 0
      const unlockPrice = (creatorUser && profileData?.content_unlock_price) ? String(profileData.content_unlock_price) : '9.99'
      const reelRows = (reelsRes.data as any[]) ?? []
      const reelLikes = reelRows.reduce((s: number, r: any) => s + (r.like_count ?? 0), 0)
      const swipeLikes = Number((swipeLikesRes as any).data) || 0
      const likesTotal = reelLikes + swipeLikes
      const viewsTotal = 0
      const cardCount = cUrls.filter(Boolean).length
      return {
        tokenBalance, fansCount: (fansRes as any).count ?? 0, followingCount: (followingRes as any).count ?? 0,
        reelsCount: (reelsRes as any).count ?? 0, reelsList: reelRows,
        hasStories: ((storiesRes as any).count ?? 0) > 0, rtagsCount: (reelTagsRes as any).count ?? 0,
        rosterCount: (followingRes as any).count ?? 0, likesCount: (likesRes as any).count ?? 0,
        cardUrls: cUrls, previewUrls: pUrls, vaultUrls: vUrls, postsCount, unlockPrice,
        likesTotal, viewsTotal, cardCount,
      }
    } catch (e) { throw e }
  }, [user?.id, profile?.id])

  useEffect(() => {
    if (!profileCache) return
    const d = profileCache
    setTokenBalance(d.tokenBalance)
    const creatorUser = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'
    if (creatorUser) {
      setFansCount(d.fansCount); setFollowingCount(d.followingCount); setReelsCount(d.reelsCount)
      setCardCount(d.cardCount ?? 0)
      setReelsList(d.reelsList); setHasStories(d.hasStories); setRtagsCount(d.rtagsCount)
      setLikesTotal(d.likesTotal ?? 0); setViewsTotal(d.viewsTotal ?? 0)
      const hydrate = (arr: string[], ref: MutableRefObject<string[]>, setUrls: Dispatch<SetStateAction<string[]>>, setStatus: Dispatch<SetStateAction<SlotStatus[]>>) => {
        ref.current = arr; setUrls(arr); setStatus(arr.map(u => (u ? 'done' : 'idle') as SlotStatus))
      }
      hydrate(d.cardUrls, cardUrlsRef, setCardUrls, setCardStatus)
      hydrate(d.previewUrls, previewUrlsRef, setPreviewUrls, setPreviewStatus)
      vaultUrlsRef.current = d.vaultUrls
      setVaultUrls(d.vaultUrls)
      setVaultStatus(d.vaultUrls.map(u => (u ? 'done' : 'idle') as SlotStatus))
      signPrivateMedia(d.vaultUrls).then(setVaultUrls).catch(() => {})
      setPostsCount(d.postsCount); setUnlockPrice(d.unlockPrice)
    } else {
      setRosterCount(d.rosterCount); setLikesCount(d.likesCount)
    }
  }, [profileCache])

  useEffect(() => {
    if (!user) return
    const handle = createManagedChannel('token-balance-' + user.id, (ch) => {
      ch.on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tokens', filter: `user_id=eq.${user.id}` },
        (payload: any) => { setTokenBalance((payload.new as any).balance ?? 0) },
      ).subscribe()
    })
    return () => handle.unregister()
  }, [user?.id])

  useEffect(() => { window.__collabxUploading = isUploading }, [isUploading])

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (window.__collabxUploading) { e.preventDefault(); e.returnValue = '' }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  const showToastMsg = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2500)
  }

  // Handle return from Stripe token checkout
  useTokenPurchaseReturn(user?.id, setTokenBalance, showToastMsg)

  const buyTokensFromProfile = async (pkg: { id: string; token_amount: number; price_cents: number; label: string | null }) => {
    if (buyingTokenId || !user) return
    setBuyingTokenId(pkg.id)
    try {
      const res = await authenticatedPost('/api/checkout/tokens', { packageId: pkg.id, returnPath: '/profile' })
      const json = await res.json()
      if (json.url) {
        goExternal(json.url)
      } else {
        showToastMsg(json.error ?? 'Checkout failed')
        setBuyingTokenId(null)
      }
    } catch {
      showToastMsg('Something went wrong')
      setBuyingTokenId(null)
    }
  }

  // ── Camera helpers ────────────────────────────────────────────────────────────

  const stopCamera = () => {
    cameraStreamRef.current?.getTracks().forEach(t => t.stop())
    cameraStreamRef.current = null
    if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null
  }

  const startCamera = async (facing: 'user' | 'environment' = 'user') => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: true })
      cameraStreamRef.current = stream
      if (cameraVideoRef.current) cameraVideoRef.current.srcObject = stream
    } catch {
      // Camera denied or unavailable → fall back to library
      setStoryTab('library')
    }
  }

  const flipCamera = async () => {
    const next: 'user' | 'environment' = cameraFacing === 'user' ? 'environment' : 'user'
    setCameraFacing(next)
    setTorchOn(false)
    stopCamera()
    await startCamera(next)
  }

  const toggleTorch = async () => {
    const stream = cameraStreamRef.current
    if (!stream) return
    const track = stream.getVideoTracks()[0]
    if (!track) return
    const next = !torchOn
    try {
      await (track as any).applyConstraints({ advanced: [{ torch: next }] })
      setTorchOn(next)
    } catch { /* torch not supported on this device */ }
  }

  const stopVideoRecording = () => {
    if (maxRecordTimerRef.current) { clearTimeout(maxRecordTimerRef.current); maxRecordTimerRef.current = null }
    if (recordingIntervalRef.current) { clearInterval(recordingIntervalRef.current); recordingIntervalRef.current = null }
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop()
    }
  }

  const startVideoRecording = () => {
    if (!cameraStreamRef.current) return
    recordedChunksRef.current = []
    const mimeType = MediaRecorder.isTypeSupported('video/mp4')
      ? 'video/mp4'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm'
    let mr: MediaRecorder
    try {
      mr = new MediaRecorder(cameraStreamRef.current, { mimeType })
    } catch {
      try { mr = new MediaRecorder(cameraStreamRef.current) } catch { return }
    }
    mr.ondataavailable = (e) => { if (e.data.size > 0) recordedChunksRef.current.push(e.data) }
    mr.onstop = () => {
      // mr.mimeType can be empty on some iOS versions even after a successful recording;
      // fall back to the type we requested rather than defaulting to webm incorrectly
      const type = mr.mimeType || mimeType
      const blob = new Blob(recordedChunksRef.current, { type })
      const ext = type.includes('mp4') ? 'mp4' : 'webm'
      const file = new File([blob], `story.${ext}`, { type })
      setIsRecording(false)
      setRecordingSeconds(0)
      setStoryEditorFile(file)
      setShowStoryVideoEditor(true)
      stopCamera()
    }
    mr.start(100)
    mediaRecorderRef.current = mr
    setIsRecording(true)
    setRecordingSeconds(0)
    recordingIntervalRef.current = setInterval(() => setRecordingSeconds(s => s + 1), 1000)
    maxRecordTimerRef.current = setTimeout(stopVideoRecording, 60000)
  }

  const handleCaptureHoldStart = () => {
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null
      startVideoRecording()
    }, 300)
  }

  const handleCaptureHoldEnd = () => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
      // Short tap → photo (with optional countdown)
      if (captureCountdown > 0) {
        setCountingDown(captureCountdown)
        let remaining = captureCountdown
        countdownIntervalRef.current = setInterval(() => {
          remaining -= 1
          if (remaining <= 0) {
            if (countdownIntervalRef.current) { clearInterval(countdownIntervalRef.current); countdownIntervalRef.current = null }
            setCountingDown(null)
            captureFromCamera()
          } else {
            setCountingDown(remaining)
          }
        }, 1000)
      } else {
        captureFromCamera()
      }
    } else if (mediaRecorderRef.current?.state === 'recording') {
      stopVideoRecording()
    }
  }

  const captureFromCamera = () => {
    const video = cameraVideoRef.current
    if (!video) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0)
    canvas.toBlob(blob => {
      if (!blob) return
      const file = new File([blob], `story-${Date.now()}.jpg`, { type: 'image/jpeg' })
      setStoryCapture({ type: 'image', url: URL.createObjectURL(blob), file })
      stopCamera()
    }, 'image/jpeg', 0.88)
  }

  const handleStoryLibraryFile = (f: File) => {
    const isVideo = f.type.startsWith('video/')
    if (isVideo && f.size > 500 * 1024 * 1024) { setStoryErr('Video must be under 500 MB'); return }
    if (!isVideo && f.size > 10 * 1024 * 1024)  { setStoryErr('Image must be under 10 MB');  return }
    setStoryErr('')
    if (isVideo) {
      setStoryEditorFile(f)
      setShowStoryVideoEditor(true)
    } else {
      setStoryCapture({ type: 'image', url: URL.createObjectURL(f), file: f })
    }
  }

  const handleStoryEditorComplete = (metadata: VideoMetadata) => {
    setShowStoryVideoEditor(false)
    setStoryEditorFile(null)
    setStoryCapture({ type: 'video', url: URL.createObjectURL(metadata.file), metadata })
  }

  const shareStory = async () => {
    if (!storyCapture || !user || storyUploading) return
    setStoryUploading(true)
    setStoryErr('')
    try {
      const file = storyCapture.file ?? storyCapture.metadata?.file
      if (!file) throw new Error('No file to upload')
      const isVideo = storyCapture.type === 'video'
      const safeName = file.name.replace(/[^a-z0-9._-]/gi, '_')
      const path = `${user.id}/stories/${Date.now()}-${safeName}`
      const url = await uploadWithTimeout('content', path, file, isVideo ? 300000 : 60000)
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      await supabase.from('stories').insert({
        creator_id: user.id,
        media_url: url,
        media_type: isVideo ? 'video' : 'image',
        caption: storyCaption.trim() || null,
        expires_at: expiresAt,
      } as any)
      showToastMsg('Story shared!')
      closeStoryPanel()
      setHasStories(true)
    } catch (e: any) {
      setStoryErr(e?.message ?? 'Upload failed')
    } finally {
      setStoryUploading(false)
    }
  }

  const closeStoryPanel = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop()
      mediaRecorderRef.current = null
    }
    setIsRecording(false)
    setRecordingSeconds(0)
    setTorchOn(false)
    setCountingDown(null)
    setCameraFacing('user')
    if (holdTimerRef.current) { clearTimeout(holdTimerRef.current); holdTimerRef.current = null }
    if (recordingIntervalRef.current) { clearInterval(recordingIntervalRef.current); recordingIntervalRef.current = null }
    if (maxRecordTimerRef.current) { clearTimeout(maxRecordTimerRef.current); maxRecordTimerRef.current = null }
    if (countdownIntervalRef.current) { clearInterval(countdownIntervalRef.current); countdownIntervalRef.current = null }
    stopCamera()
    setStoryCapture(null)
    setStoryCaption('')
    setStoryErr('')
    setShowStoryPanel(false)
    setStoryTab('camera')
    setShowStoryVideoEditor(false)
    setStoryEditorFile(null)
  }

  const handleReelFile = (file: File) => {
    const MAX = 500 * 1024 * 1024
    if (file.size > MAX) {
      setReelErr('Video must be under 500MB')
      void supabase.from('upload_attempts' as any).insert({ user_id: user!.id, type: 'reel', filename: file.name, size_bytes: file.size, error: 'over_limit' }).then(() => {}, () => {})
      return
    }
    setReelErr('')
    setEditorFile(file)
    setShowVideoEditor(true)
  }

  const handleEditorComplete = async (metadata: VideoMetadata) => {
    setShowVideoEditor(false)
    setEditorFile(null)
    setReelUploading(true)
    setReelErr('')
    try {
      const stream = await uploadVideoToStream(metadata.file)
      const publishPayload = {
        videoUrl: stream.videoUrl, thumbnailUrl: stream.thumbnailUrl,
        caption: metadata.caption || null, trimStart: metadata.trimStart, trimEnd: metadata.trimEnd,
        filterName: metadata.filterName, textOverlays: metadata.textOverlays,
        musicUrl: metadata.musicUrl || null, musicTitle: metadata.musicTitle || null,
        speed: metadata.speed, originalVolume: metadata.originalVolume, musicVolume: metadata.musicVolume,
      }
      if (replacingReelId) {
        await publishReel({ action: 'replace', reelId: replacingReelId, ...publishPayload })
      } else {
        await publishReel({ action: 'create', ...publishPayload })
      }
      const { data: fresh } = await supabase.from('reels').select('id, video_url, thumbnail_url, caption, token_count').eq('creator_id', user!.id).order('created_at', { ascending: false })
      setReelsList((fresh as any[]) ?? [])
      setReelsCount(((fresh as any[]) ?? []).length)
      showToastMsg(replacingReelId ? 'Reel replaced!' : 'Reel shared!')
    } catch (e: any) {
      const msg = e?.message ?? 'Upload failed'
      setReelErr(msg)
      showToastMsg(msg)
    } finally {
      setReelUploading(false)
      setReplacingReelId(null)
    }
  }

  const handleEditorCancel = () => {
    setShowVideoEditor(false)
    setEditorFile(null)
    setReplacingReelId(null)
  }

  const deleteOwnedReel = async (reelId: string) => {
    if (!user || !window.confirm('Delete this reel permanently?')) return
    const response = await authenticatedPost('/api/stream/manage-reel', { action: 'delete', reelId })
    const body = await response.json()
    if (!response.ok) { showToastMsg(body.error || 'Could not delete reel'); return }
    setShowReelPlayer(false)
    setReelsList(prev => prev.filter(reel => reel.id !== reelId))
    setReelsCount(prev => Math.max(0, prev - 1))
    showToastMsg('Reel deleted')
  }

  const deleteOwnedCard = async (slotIndex: number) => {
    if (!user || !window.confirm('Delete this card permanently?')) return
    const previousUrl = cardUrlsRef.current[slotIndex]
    const next = [...cardUrlsRef.current]
    next[slotIndex] = ''
    const compact = next.filter(Boolean)
    while (compact.length < 6) compact.push('')
    const { error } = await supabase.from('profiles').update({ discovery_card_urls: compact.filter(Boolean) } as any).eq('id', user.id)
    if (error) { showToastMsg(error.message || 'Could not delete card'); return }
    cardUrlsRef.current = compact
    setCardUrls(compact)
    setCardStatus(compact.map(url => url ? 'done' : 'idle'))
    setShowCardViewer(false)
    const previousPath = publicStoragePath(previousUrl, 'content')
    if (previousPath) void supabase.storage.from('content').remove([previousPath])
    showToastMsg('Card deleted')
  }

  const shareReel = async () => {
    if (!reelFile || !user || reelUploading) return
    setReelUploading(true)
    setReelErr('')
    try {
      const stream = await uploadVideoToStream(reelFile)
      const { error: directInsertErr } = await supabase.from('reels').insert({ creator_id: user.id, video_url: stream.videoUrl, thumbnail_url: stream.thumbnailUrl, caption: reelCaption || null, token_count: 0 } as any)
      if (directInsertErr) throw new Error(directInsertErr.message)
      const { data: fresh } = await supabase.from('reels').select('id, video_url, thumbnail_url, caption, token_count').eq('creator_id', user.id).order('created_at', { ascending: false })
      setReelsList((fresh as any[]) ?? [])
      setReelsCount(((fresh as any[]) ?? []).length)
      if (reelPreviewUrl) URL.revokeObjectURL(reelPreviewUrl)
      setReelFile(null)
      setReelPreviewUrl(null)
      setReelCaption('')
      showToastMsg('Reel shared!')
    } catch (e: any) {
      const msg = e?.message ?? 'Upload failed'
      setReelErr(msg)
      showToastMsg(msg)
    } finally {
      setReelUploading(false)
    }
  }


  const loadFansList = async () => {
    if (!user) return
    const { data } = await supabase.from('roster').select('fan_id, fan:profiles!fan_id(avatar_url, display_name)').eq('creator_id', user.id).limit(50)
    setFansList(data ?? [])
  }

  const loadFollowingList = async () => {
    if (!user) return
    const { data } = await supabase.from('roster').select('creator_id, creator:profiles!creator_id(avatar_url, display_name)').eq('fan_id', user.id).limit(50)
    setFollowingList(data ?? [])
  }

  const loadRosterList = async () => {
    if (!user) return
    const { data } = await supabase.from('roster').select('creator_id, creator:profiles!creator_id(avatar_url, display_name)').eq('fan_id', user.id).limit(50)
    setRosterList(data ?? [])
  }


  const removeFromRoster = async (creatorId: string) => {
    if (!user) return
    await supabase.from('roster').delete().eq('fan_id', user.id).eq('creator_id', creatorId)
    setRosterList(prev => prev.filter((r: any) => r.creator_id !== creatorId))
    setRosterCount(prev => Math.max(0, prev - 1))
  }

  // ── Upload ────────────────────────────────────────────────────────────────────

  const uploadToSlot = async (section: 'cards' | 'preview' | 'vault', index: number, file: File) => {
    const meta = {
      cards:   { ref: cardUrlsRef,    setUrls: setCardUrls,    setStatus: setCardStatus,    setErr: setCardErr,    validate: validateFile,     pathPfx: 'cards',   col: 'discovery_card_urls' },
      preview: { ref: previewUrlsRef, setUrls: setPreviewUrls, setStatus: setPreviewStatus, setErr: setPreviewErr, validate: validateFileMedia, pathPfx: 'preview', col: 'preview_content_urls' },
      vault:   { ref: vaultUrlsRef,   setUrls: setVaultUrls,   setStatus: setVaultStatus,   setErr: setVaultErr,   validate: validateFileMedia, pathPfx: 'vault',   col: 'exclusive_content_urls' },
    }[section]
    const validErr = meta.validate(file)
    if (validErr) { meta.setErr(e => { const n = [...e]; n[index] = validErr; return n }); return }
    meta.setStatus(s => { const n = [...s]; n[index] = 'uploading'; return n })
    meta.setErr(e => { const n = [...e]; n[index] = ''; return n })
    try {
      const isVideo = ALLOWED_VIDEO_TYPES.includes(file.type)
      const toUpload = (section === 'cards' && !isVideo && file.type !== 'image/gif')
        ? await compressImage(file, 1200, 0.82)
        : file
      const path = `${user!.id}/${meta.pathPfx}/${Date.now()}-${toUpload.name}`
      const timeoutMs = section === 'cards' ? 60000 : isVideo ? 300000 : 120000
      const storedValue = section === 'vault'
        ? await uploadPrivateWithTimeout(path, toUpload, timeoutMs)
        : await uploadWithTimeout('content', path, toUpload, timeoutMs)
      const displayValue = section === 'vault'
        ? (await signPrivateMedia([storedValue]))[0]
        : storedValue
      const previousValue = meta.ref.current[index]
      const nextStored = [...meta.ref.current]
      nextStored[index] = storedValue
      const { error: profileUpdateError } = await supabase.from('profiles').update({ [meta.col]: nextStored.filter(Boolean) }).eq('id', user!.id)
      if (profileUpdateError) {
        await supabase.storage.from(section === 'vault' ? 'private-content' : 'content').remove([section === 'vault' ? storedValue : path])
        throw profileUpdateError
      }
      meta.ref.current = nextStored
      meta.setUrls(current => { const next = [...current]; next[index] = displayValue; return next })
      if (previousValue && previousValue !== storedValue) {
        const previousPath = section === 'vault' ? previousValue : publicStoragePath(previousValue, 'content')
        if (previousPath) void supabase.storage.from(section === 'vault' ? 'private-content' : 'content').remove([previousPath])
      }
      meta.setStatus(s => { const n = [...s]; n[index] = 'done'; return n })
      if (section === 'vault') setPostsCount(meta.ref.current.filter(Boolean).length)
    } catch (e: any) {
      meta.setErr(prev => { const n = [...prev]; n[index] = (e as Error).message ?? 'Upload failed'; return n })
      meta.setStatus(s => { const n = [...s]; n[index] = 'error'; return n })
    }
  }

  const handleMultiFiles = (section: 'cards' | 'preview' | 'vault', files: FileList, urlsRef: MutableRefObject<string[]>, status: SlotStatus[]) => {
    const emptyIndices = urlsRef.current.map((url, i) => (!url && status[i] !== 'uploading') ? i : -1).filter(i => i >= 0)
    if (section === 'cards' && emptyIndices.length === 0) { showToastMsg('All 6 slots filled — tap a photo to replace it'); return }
    if (section === 'cards' && files.length > emptyIndices.length) {
      showToastMsg(`Only ${emptyIndices.length} slot${emptyIndices.length !== 1 ? 's' : ''} free — added first ${emptyIndices.length} of ${files.length} photos`)
    }
    Array.from(files).slice(0, emptyIndices.length).forEach((file, i) => uploadToSlot(section, emptyIndices[i], file))
  }

  const saveUnlockPrice = async () => {
    if (!user || savingPrice) return
    const parsed = parseFloat(unlockPrice)
    if (isNaN(parsed) || parsed <= 0) return
    setSavingPrice(true)
    await supabase.from('profiles').update({ content_unlock_price: parsed }).eq('id', user.id)
    setSavingPrice(false)
    setPriceSaved(true); setTimeout(() => setPriceSaved(false), 2000)
  }

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !user) return
    setAvatarUploading(true)
    try {
      const toUpload = file.type !== 'image/gif' ? await compressImage(file, 800, 0.85) : file
      const ext = file.type === 'image/gif' ? 'gif' : 'jpg'
      const path = `${user.id}/avatar.${ext}`
      const rawUrl = await uploadWithTimeout('avatars', path, toUpload, 60000)
      const publicUrl = `${rawUrl}?t=${Date.now()}`
      await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', user.id)
      setAvatarUrl(publicUrl)
      refreshProfile()
    } catch (err: any) { console.error('avatar upload error:', err) }
    finally { setAvatarUploading(false) }
  }

  // ── Slot grid renderer ────────────────────────────────────────────────────────

  const renderSlots = (
    section: 'cards' | 'preview' | 'vault',
    urls: string[],
    statuses: SlotStatus[],
    errors: string[],
    urlsRef: MutableRefObject<string[]>,
    slotRefs: React.MutableRefObject<(HTMLInputElement | null)[]>,
    multiRef: React.RefObject<HTMLInputElement | null>,
    accept: string,
    aspectRatio: string,
    showPadlock = false,
    onView?: (index: number) => void,
  ) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px' }}>
      {urls.map((url, i) => {
        const st = statuses[i]
        const err = errors[i]
        return (
          <div key={i}>
            <div
              onClick={() => {
                if (st === 'uploading') return
                if (st === 'error') { slotRefs.current[i]?.click(); return }
                if (urlsRef.current[i]) {
                  if (onView) { onView(i); return }
                  if (!window.confirm('Replace this content?')) return
                  slotRefs.current[i]?.click()
                } else {
                  if (multiRef.current) {
                    const available = urlsRef.current.filter((u, idx) => !u && statuses[idx] !== 'uploading').length
                    multiRef.current.multiple = available > 1
                    multiRef.current.click()
                  }
                }
              }}
              style={{
                aspectRatio, overflow: 'hidden',
                background: st === 'error' ? 'rgba(239,68,68,0.06)' : 'var(--bg)',
                border: `1px ${st === 'error' ? 'solid' : url || st === 'done' ? 'solid' : 'dashed'} ${st === 'error' ? 'var(--red)' : 'var(--border)'}`,
                cursor: st === 'uploading' ? 'wait' : 'pointer',
                position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <input
                ref={el => { slotRefs.current[i] = el }}
                type="file" accept={accept} style={{ display: 'none' }}
                onChange={e => { if (e.target.files?.[0]) uploadToSlot(section, i, e.target.files[0]); e.target.value = '' }}
              />
              {url && st !== 'uploading' && st !== 'error' && (
                <img src={url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
              )}
              {showPadlock && url && st === 'done' && (
                <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.32)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                    <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                  </svg>
                </div>
              )}
              {st === 'uploading' && (
                <svg width="20" height="20" viewBox="0 0 22 22" fill="none" style={{ animation: 'spin 1s linear infinite' }}>
                  <circle cx="11" cy="11" r="9" stroke="var(--border)" strokeWidth="2"/>
                  <path d="M11 2a9 9 0 0 1 9 9" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round"/>
                </svg>
              )}
              {st === 'error' && (
                <div style={{ textAlign: 'center', padding: '6px' }}>
                  <div style={{ fontSize: '18px', color: 'var(--red)' }}>↺</div>
                  <div style={{ fontSize: '9px', color: 'var(--red)', fontFamily: 'Inter, sans-serif' }}>Retry</div>
                </div>
              )}
              {!url && st === 'idle' && (
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                  <path d="M9 3v12M3 9h12" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.6"/>
                </svg>
              )}
            </div>
            {err && <span style={{ fontSize: '10px', color: 'var(--red)', fontFamily: 'Inter, sans-serif' }}>{err}</span>}
          </div>
        )
      })}
    </div>
  )

  // ── Guards ────────────────────────────────────────────────────────────────────

  if (loading || !user) return <ProfileSkeleton />

  if (!profile) {
    if (readinessStatus !== 'ready' || autoRetrying) return <ProfileSkeleton />
    return (
      <div style={{ background: 'var(--bg)', minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '14px', color: 'var(--text-muted)', marginBottom: '16px' }}>Setting up your profile…</p>
          <button onClick={() => refreshProfile()} style={{ padding: '9px 20px', borderRadius: '9px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', display: 'block', width: '100%' }}>Retry</button>
        </div>
      </div>
    )
  }

  // If user_type is unset, don't silently default to fan view — prompt setup
  if (!profile.user_type) return (
    <div style={{ background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '8px' }}>Complete your setup</p>
        <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px' }}>Your account type isn&apos;t configured yet.</p>
        <button onClick={() => router.push('/creator/setup')} style={{ padding: '12px 24px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', marginBottom: '10px', display: 'block', width: '100%', fontWeight: 500 }}>Creator Setup</button>
        <button onClick={async () => { await signOut() }} style={{ padding: '9px 20px', borderRadius: '9px', border: '1px solid rgba(239,68,68,0.2)', background: 'transparent', color: '#ef4444', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', display: 'block', width: '100%' }}>Sign Out</button>
      </div>
    </div>
  )

  if (profileStatus === 'error' && !profileCache && readinessStatus === 'ready') return (
    <div style={{ background: 'var(--bg)', minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '14px', color: 'var(--text-muted)', marginBottom: '16px' }}>Couldn&apos;t load profile data</p>
        <button onClick={reloadProfile} style={{ padding: '9px 20px', borderRadius: '9px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Inter, sans-serif', display: 'block', width: '100%' }}>Retry</button>
      </div>
    </div>
  )

  // ── Top bar (shared) ──────────────────────────────────────────────────────────

  const topBar = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 10px', borderBottom: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <img src="/fox-logo.png" alt="" style={{ width: '24px', height: '24px', objectFit: 'contain' }} />
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '17px', color: 'var(--text)', letterSpacing: '-0.3px' }}>
          Collab<span style={{ color: 'var(--teal)' }}>X</span>
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <NotificationBell userId={user?.id} />
        <button onClick={() => setShowMenuSheet(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: 'var(--text)', display: 'flex', alignItems: 'center' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <line x1="3" y1="6" x2="21" y2="6"/>
            <line x1="3" y1="12" x2="21" y2="12"/>
            <line x1="3" y1="18" x2="21" y2="18"/>
          </svg>
        </button>
      </div>
    </div>
  )

  const toastEl = toast ? (
    <div style={{ position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 20px)', left: '50%', transform: 'translateX(-50%)', zIndex: 400, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '20px', padding: '10px 20px', fontSize: '13px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap', boxShadow: '0 4px 24px rgba(0,0,0,0.3)' }}>
      {toast}
    </div>
  ) : null

  const menuSheetEl = showMenuSheet ? (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
      <div onClick={() => { setShowMenuSheet(false); setShowManageAccount(false) }} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }} />
      <div
        onTouchStart={e => { menuStartYRef.current = e.touches[0].clientY }}
        onTouchMove={e => {
          const sheet = e.currentTarget
          const dy = e.touches[0].clientY - menuStartYRef.current
          if (dy > 80 && sheet.scrollTop === 0) { setShowMenuSheet(false); setShowManageAccount(false) }
        }}
        style={{
          position: 'relative', zIndex: 1, background: 'var(--card)',
          borderRadius: '20px 20px 0 0', border: '1px solid var(--border)', borderBottom: 'none',
          paddingBottom: 'calc(var(--bottom-nav-h) + 4px)',
          overflowY: 'auto', overflowX: 'hidden', maxHeight: '85vh',
          WebkitOverflowScrolling: 'touch',
        } as React.CSSProperties}
      >
        <div style={{ width: '36px', height: '3px', background: 'var(--border)', borderRadius: '2px', margin: '12px auto 8px' }} />
        {showManageAccount ? (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', padding: '8px 16px 16px', borderBottom: '1px solid var(--border)', position: 'relative' }}>
              <button onClick={() => { setShowManageAccount(false); setMaError('') }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', padding: '4px', display: 'flex', alignItems: 'center' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M19 12H5"/><path d="M12 5l-7 7 7 7"/></svg>
              </button>
              <span style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'var(--text)', whiteSpace: 'nowrap' }}>Manage Account</span>
            </div>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, color: 'var(--text)', margin: '0 0 10px' }}>Change Email</p>
              <input type="email" value={maEmail} onChange={e => { setMaEmail(e.target.value); setMaEmailSent(false) }}
                placeholder={user?.email ?? 'New email address'}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', boxSizing: 'border-box', marginBottom: '8px', outline: 'none' } as React.CSSProperties} />
              {maEmailSent && <p style={{ fontSize: '12px', color: 'var(--teal)', fontFamily: 'Inter, sans-serif', margin: '0 0 8px' }}>Confirmation email sent</p>}
              <button onClick={async () => { if (!maEmail.trim()) return; await supabase.auth.updateUser({ email: maEmail.trim() }); setMaEmailSent(true) }}
                disabled={!maEmail.trim()}
                style={{ padding: '9px 18px', borderRadius: '9px', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, cursor: !maEmail.trim() ? 'not-allowed' : 'pointer', opacity: !maEmail.trim() ? 0.5 : 1 }}>Save</button>
            </div>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, color: 'var(--text)', margin: '0 0 10px' }}>Change Password</p>
              <input type="password" value={maPassword} onChange={e => { setMaPassword(e.target.value); setMaPasswordSaved(false); setMaError('') }}
                placeholder="New password"
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', boxSizing: 'border-box', marginBottom: '8px', outline: 'none' } as React.CSSProperties} />
              <input type="password" value={maPasswordConfirm} onChange={e => { setMaPasswordConfirm(e.target.value); setMaPasswordSaved(false); setMaError('') }}
                placeholder="Confirm password"
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', boxSizing: 'border-box', marginBottom: '8px', outline: 'none' } as React.CSSProperties} />
              {maPasswordSaved && <p style={{ fontSize: '12px', color: 'var(--teal)', fontFamily: 'Inter, sans-serif', margin: '0 0 8px' }}>Password updated</p>}
              {maError && !maDeleting && <p style={{ fontSize: '12px', color: 'var(--red)', fontFamily: 'Inter, sans-serif', margin: '0 0 8px' }}>{maError}</p>}
              <button onClick={async () => {
                  if (!maPassword || maPassword !== maPasswordConfirm) { setMaError('Passwords do not match'); return }
                  setMaError('')
                  const { error } = await supabase.auth.updateUser({ password: maPassword })
                  if (error) setMaError(error.message)
                  else { setMaPasswordSaved(true); setMaPassword(''); setMaPasswordConfirm('') }
                }}
                disabled={!maPassword || maPassword !== maPasswordConfirm}
                style={{ padding: '9px 18px', borderRadius: '9px', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, cursor: !maPassword || maPassword !== maPasswordConfirm ? 'not-allowed' : 'pointer', opacity: !maPassword || maPassword !== maPasswordConfirm ? 0.5 : 1 }}>Save</button>
            </div>
            <div style={{ height: '1px', background: 'var(--border)', margin: '8px 0' }} />
            <div style={{ padding: '16px 20px' }}>
              <p style={{ fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, color: '#ef4444', margin: '0 0 6px' }}>Delete Account</p>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', margin: '0 0 10px' }}>This cannot be undone. Type DELETE to confirm:</p>
              <input type="text" value={maDeleteInput} onChange={e => setMaDeleteInput(e.target.value)} placeholder="DELETE"
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid rgba(239,68,68,0.3)', fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', boxSizing: 'border-box', marginBottom: '10px', outline: 'none' } as React.CSSProperties} />
              <button
                disabled={maDeleteInput !== 'DELETE' || maDeleting}
                onClick={async () => {
                  if (maDeleteInput !== 'DELETE') return
                  setMaDeleting(true)
                  try {
                    const { data: { session } } = await supabase.auth.getSession()
                    const res = await fetch('/api/account/delete', { method: 'DELETE', headers: { Authorization: `Bearer ${session?.access_token}` } })
                    if (res.ok) { await signOut(); router.push('/') }
                    else { setMaDeleting(false); setMaError('Failed to delete account') }
                  } catch { setMaDeleting(false); setMaError('Failed to delete account') }
                }}
                style={{ width: '100%', padding: '11px', borderRadius: '10px', border: 'none', background: maDeleteInput === 'DELETE' ? '#ef4444' : 'rgba(239,68,68,0.15)', color: maDeleteInput === 'DELETE' ? '#fff' : 'rgba(239,68,68,0.35)', fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500, cursor: maDeleteInput === 'DELETE' && !maDeleting ? 'pointer' : 'not-allowed', opacity: maDeleting ? 0.6 : 1 }}>
                {maDeleting ? 'Deleting…' : 'Permanently Delete'}
              </button>
            </div>
          </div>
        ) : (
          <div>
            {/* "My Bookings" (the actual list/calendar of requests, dates, and
                status) is where every booking lands regardless of role — both
                fans and creators can have bookings, so unlike the items below
                it isn't creator-gated. It was previously only reachable, if at
                all, via a creator-only item that actually opened booking
                *settings* (rates/toggles) instead — fans had no path to it. */}
            <button onClick={() => { setShowMenuSheet(false); router.push('/bookings') }}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '15px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>
                <span style={{ width: '22px', textAlign: 'center' }}><CalendarDays size={16} strokeWidth={1.6} /></span>My Bookings
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6"/></svg>
            </button>
            {isCreator && ([
              { label: 'Earnings',         href: '/me/earnings', icon: <DollarSign size={16} strokeWidth={1.6} /> },
              { label: 'Booking Settings', href: '/me/bookings', icon: <SlidersHorizontal size={16} strokeWidth={1.6} /> },
              { label: 'Archive',          href: '/me/archive', icon: <Archive size={16} strokeWidth={1.6} /> },
            ] as { label: string; href: string; icon: React.ReactNode }[]).map(({ label, href, icon }) => (
              <button key={href} onClick={() => { setShowMenuSheet(false); router.push(href) }}
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '15px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>
                  <span style={{ width: '22px', textAlign: 'center' }}>{icon}</span>{label}
                </span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6"/></svg>
              </button>
            ))}
            {([
              { label: 'Edit Information',    href: '/me/edit', icon: <UserPen size={16} strokeWidth={1.6} /> },
              { label: 'Change Preferences', href: '/me/preferences', icon: <SlidersHorizontal size={16} strokeWidth={1.6} /> },
            ] as { label: string; href: string; icon: React.ReactNode }[]).map(({ label, href, icon }) => (
              <button key={href} onClick={() => { setShowMenuSheet(false); router.push(href) }}
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '15px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>
                  <span style={{ width: '22px', textAlign: 'center' }}>{icon}</span>{label}
                </span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6"/></svg>
              </button>
            ))}
            <button onClick={() => { setShowMenuSheet(false); router.push('/me/support') }}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '15px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>
                <span style={{ width: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Headphones size={16} strokeWidth={1.6} /></span>Contact Support
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6"/></svg>
            </button>
            <button onClick={async () => { setShowMenuSheet(false); await signOut() }}
              style={{ width: '100%', display: 'flex', alignItems: 'center', padding: '14px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '15px', color: 'var(--red)', fontFamily: 'Inter, sans-serif' }}>
                <span style={{ width: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><LogOut size={16} strokeWidth={1.6} /></span>Sign Out
              </span>
            </button>
            <button onClick={() => { setShowManageAccount(true); setMaEmail(''); setMaEmailSent(false); setMaPassword(''); setMaPasswordConfirm(''); setMaPasswordSaved(false); setMaDeleteInput(''); setMaError('') }}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '15px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
                <span style={{ width: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><SlidersHorizontal size={16} strokeWidth={1.6} /></span>Manage Account
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6"/></svg>
            </button>
          </div>
        )}
      </div>
    </div>
  ) : null

  const deleteModalEl = showDeleteModal ? (
    <DeleteModal
      deleteConfirmText={deleteConfirmText} setDeleteConfirmText={setDeleteConfirmText}
      deleteLoading={deleteLoading} setDeleteLoading={setDeleteLoading}
      deleteError={deleteError} setDeleteError={setDeleteError}
      onClose={() => setShowDeleteModal(false)} onDeleted={() => router.push('/')}
    />
  ) : null

  // ─────────────────────────────────────────────────────────────────────────────
  // FAN VIEW
  // ─────────────────────────────────────────────────────────────────────────────

  if (!isCreator) {
    return (
      <div style={{ background: 'var(--bg)', minHeight: '100dvh', paddingBottom: 'calc(var(--bottom-nav-h) + 20px)' }}>
        {topBar}
        <div style={{ maxWidth: '480px', margin: '0 auto', padding: '20px 16px' }}>

          <div onClick={() => router.push(`/profile/${user.id}`)} style={{ width: '80px', height: '80px', borderRadius: '50%', overflow: 'hidden', cursor: 'pointer', background: 'var(--card)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '12px' }}>
            {avatarUrl
              ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '30px', color: 'var(--text-muted)' }}>{profile.display_name?.[0]?.toUpperCase() ?? '?'}</span>
            }
          </div>

          <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)', margin: '0 0 6px' }}>{profile.display_name ?? 'User'}</h1>

          {bio && (
            <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.55, marginBottom: '16px' }}>
              {bioExpanded || bio.length <= 80 ? bio : `${bio.slice(0, 80)}…`}
              {!bioExpanded && bio.length > 80 && (
                <button onClick={() => setBioExpanded(true)} style={{ color: 'var(--teal)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px', fontFamily: 'Inter, sans-serif', padding: '0 0 0 4px' }}>more</button>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: '28px' }}>
            <button onClick={() => { loadRosterList(); setShowRosterSheet(true) }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'center' }}>
              <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>{rosterCount}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>Roster</div>
            </button>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>{likesCount}</div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>Likes</div>
            </div>
          </div>
        </div>

        {showRosterSheet && (
          <BottomSheet onClose={() => setShowRosterSheet(false)}>
            <div style={{ padding: '8px 0 0', maxHeight: 'calc(100dvh - 120px - env(safe-area-inset-bottom))', overflowY: 'auto', paddingBottom: 'calc(var(--bottom-nav-h) + 20px)' }}>
              <p style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 20px 12px' }}>Your Roster</p>
              {rosterList.length === 0
                ? <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', padding: '20px', textAlign: 'center' }}>No creators yet</p>
                : rosterList.map((r: any) => {
                  const c = r.creator
                  return (
                    <div key={r.creator_id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 20px', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--card)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                        {c?.avatar_url ? <img src={c.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Georgia, serif' }}>{c?.display_name?.[0] ?? '?'}</span>}
                      </div>
                      <span style={{ flex: 1, fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>{c?.display_name ?? 'Creator'}</span>
                      <button onClick={() => removeFromRoster(r.creator_id)} style={{ fontSize: '12px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Inter, sans-serif', padding: '4px 8px' }}>Remove</button>
                    </div>
                  )
                })
              }
            </div>
          </BottomSheet>
        )}

        {toastEl}
        {deleteModalEl}
        {menuSheetEl}
      </div>
    )
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CREATOR VIEW
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100dvh', paddingBottom: 'calc(var(--bottom-nav-h) + 20px)' }}>
      {topBar}

      <div style={{ maxWidth: '480px', margin: '0 auto' }}>

        {/* Profile header */}
        <div style={{ padding: '20px 16px 16px' }}>

          {/* Avatar + stats row */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '24px', marginBottom: '14px' }}>

            {/* Avatar with story ring */}
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <div
                onPointerDown={handleAvatarPointerDown}
                onPointerUp={handleAvatarPointerUp}
                onPointerLeave={handleAvatarPointerCancel}
                onPointerCancel={handleAvatarPointerCancel}
                style={{ width: '80px', height: '80px', borderRadius: '50%', cursor: 'pointer', padding: '3px', background: hasStories ? 'linear-gradient(135deg, #a855f7, #ec4899)' : 'var(--border)', userSelect: 'none' }}
              >
                <div style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', background: 'var(--card)', border: '2px solid var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {avatarUrl
                    ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '28px', color: 'var(--text-muted)' }}>{profile.display_name?.[0]?.toUpperCase() ?? '?'}</span>
                  }
                </div>
              </div>
              <div onClick={() => setShowAvatarSheet(true)} style={{ position: 'absolute', bottom: 0, right: 0, width: '22px', height: '22px', borderRadius: '50%', background: 'var(--teal)', border: '2px solid var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 2 }}>
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M5 1v8M1 5h8" stroke="#fff" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              </div>
              <input ref={avatarFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarFile} />
            </div>

            {/* Stats — shared with public-profile via ProfileStats */}
            <ProfileStats
              stats={[
                { label: 'Posts', value: reelsCount + cardCount },
                { label: 'Likes', value: likesTotal },
                { label: 'Views', value: viewsTotal },
              ]}
              style={{ flex: 1, paddingTop: '8px' }}
            />
          </div>

          {/* Name + verified */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
            <h1 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '18px', color: 'var(--text)', margin: 0 }}>{profile.display_name ?? 'Creator'}</h1>
            {cxVerified && <VerifiedBadge size={20} />}
          </div>

          {/* Bio */}
          {bio && (
            <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.55, marginBottom: '14px' }}>
              {bioExpanded || bio.length <= 100 ? bio : `${bio.slice(0, 100)}…`}
              {!bioExpanded && bio.length > 100 && (
                <button onClick={() => setBioExpanded(true)} style={{ color: 'var(--teal)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px', fontFamily: 'Inter, sans-serif', padding: '0 0 0 4px' }}>more</button>
              )}
            </div>
          )}

          {/* Token balance — subtle inline */}
        </div>

        {/* Content tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', borderTop: '1px solid var(--border)' }}>
          {([
            { key: 'reels' as ContentTab, icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/><rect x="13" y="3" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/><rect x="3" y="13" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/><rect x="13" y="13" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/></svg> },
            { key: 'cards' as ContentTab, icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><polygon points="12,5 13.5,10.5 12,12 10.5,10.5" fill="currentColor" stroke="none"/><polygon points="12,19 10.5,13.5 12,12 13.5,13.5" fill="currentColor" stroke="none" opacity="0.4"/><polygon points="5,12 10.5,10.5 12,12 10.5,13.5" fill="currentColor" stroke="none"/><polygon points="19,12 13.5,13.5 12,12 13.5,10.5" fill="currentColor" stroke="none" opacity="0.4"/></svg> },
            { key: 'saved' as ContentTab, icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg> },
          ]).map(({ key, icon }) => (
            <button key={key} onClick={() => setContentTab(key)}
              style={{ flex: 1, padding: '10px 4px', background: 'none', border: 'none', cursor: 'pointer', color: contentTab === key ? 'var(--teal)' : 'var(--text-muted)', borderBottom: `2px solid ${contentTab === key ? 'var(--teal)' : 'transparent'}`, marginBottom: '-1px', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'color .15s, border-color .15s' }}>
              {icon}
            </button>
          ))}
        </div>

        {/* Cards tab */}
        {contentTab === 'cards' && (
          <div>
            <input ref={cardMultiRef} type="file" accept="image/*" multiple style={{ display: 'none' }}
              onChange={e => { if (e.target.files?.length) handleMultiFiles('cards', e.target.files, cardUrlsRef, cardStatus); e.target.value = '' }} />
            {(() => {
              const free = cardUrls.filter((u, i) => !u && cardStatus[i] !== 'uploading').length
              return free > 0 ? (
                <p style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textAlign: 'center', padding: '8px 0 4px', margin: 0 }}>
                  {free === 6 ? 'Select up to 6 photos' : `${6 - free}/6 added — select up to ${free} more`}
                </p>
              ) : null
            })()}
            {renderSlots('cards', cardUrls, cardStatus, cardErr, cardUrlsRef, cardSlotRefs, cardMultiRef, 'image/*', '3/4', false, slotIndex => {
              const occupiedSlots = cardUrls.map((url, index) => ({ url, index })).filter(item => Boolean(item.url))
              const viewerIndex = occupiedSlots.findIndex(item => item.index === slotIndex)
              if (viewerIndex >= 0) { setCardViewerIndex(viewerIndex); setShowCardViewer(true) }
            })}
          </div>
        )}

        {/* Reels tab */}
        {contentTab === 'reels' && (
          <>
            <input
              ref={reelFileRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              style={{ display: 'none' }}
              onChange={e => { if (e.target.files?.[0]) handleReelFile(e.target.files[0]); else setReplacingReelId(null); e.target.value = '' }}
            />

            {reelPreviewUrl ? (
              <div>
                <video
                  src={reelPreviewUrl}
                  controls
                  autoPlay
                  muted
                  playsInline
                  style={{ width: '100%', display: 'block', background: '#000', maxHeight: '60dvh' }}
                />
                <div style={{ padding: '16px' }}>
                  <textarea
                    value={reelCaption}
                    onChange={e => setReelCaption(e.target.value.slice(0, 150))}
                    placeholder="Add a caption..."
                    rows={3}
                    style={{ width: '100%', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px 12px', color: 'var(--text)', fontSize: '14px', fontFamily: 'Inter, sans-serif', resize: 'none', outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'right', fontFamily: 'Inter, sans-serif', marginTop: '3px' }}>
                    {reelCaption.length}/150
                  </div>
                  {reelErr && <p style={{ fontSize: '12px', color: 'var(--red)', fontFamily: 'Inter, sans-serif', margin: '8px 0 0' }}>{reelErr}</p>}
                  <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                    <button
                      onClick={shareReel}
                      disabled={reelUploading}
                      style={{ flex: 1, padding: '12px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: reelUploading ? 'not-allowed' : 'pointer', fontFamily: 'Inter, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', opacity: reelUploading ? 0.7 : 1 }}
                    >
                      {reelUploading && <div style={{ width: '14px', height: '14px', borderRadius: '50%', border: '2px solid rgba(255,255,255,0.35)', borderTopColor: '#fff', animation: 'spin 0.75s linear infinite' }} />}
                      {reelUploading ? 'Uploading to Stream…' : 'Share to Feed'}
                    </button>
                    <button
                      onClick={() => { if (reelPreviewUrl) URL.revokeObjectURL(reelPreviewUrl); setReelFile(null); setReelPreviewUrl(null); setReelCaption(''); setReelErr('') }}
                      disabled={reelUploading}
                      style={{ padding: '12px 20px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '14px', cursor: reelUploading ? 'not-allowed' : 'pointer', fontFamily: 'Inter, sans-serif' }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '2px' }}>
                  {/* Upload slot — always first */}
                  <div
                    onClick={() => { setReplacingReelId(null); reelFileRef.current?.click() }}
                    style={{ aspectRatio: '1', overflow: 'hidden', background: 'var(--bg)', border: '1px dashed var(--border)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                      <path d="M9 3v12M3 9h12" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.6"/>
                    </svg>
                  </div>

                  {/* Existing reels */}
                  {reelsList.map((reel, idx) => (
                    <div
                      key={reel.id}
                      onClick={() => { setReelPlayerIndex(idx); setShowReelPlayer(true) }}
                      style={{ aspectRatio: '1', overflow: 'hidden', position: 'relative', cursor: 'pointer', background: 'var(--card)' }}
                    >
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="rgba(255,255,255,0.8)"><path d="M8 5v14l11-7z"/></svg>
                      </div>
                      {reel.thumbnail_url && (
                        <img
                          src={reel.thumbnail_url}
                          alt=""
                          loading="lazy"
                          onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
                          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      )}
                    </div>
                  ))}
                </div>
                {reelErr && <p style={{ fontSize: '12px', color: 'var(--red)', fontFamily: 'Inter, sans-serif', padding: '8px 16px 0', margin: 0 }}>{reelErr}</p>}
              </>
            )}
          </>
        )}

        {/* Saved tab */}
        {contentTab === 'saved' && (
          <SavedReelsGrid userId={user!.id} />
        )}

      </div>

      {/* Avatar sheet */}
      {showAvatarSheet && (
        <BottomSheet onClose={() => setShowAvatarSheet(false)}>
          <div style={{ padding: '8px 0 24px' }}>
            <button onClick={() => { setShowAvatarSheet(false); setShowPhotoZoomModal(true) }}
              style={{ width: '100%', padding: '16px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontSize: '15px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>View Profile</span>
            </button>
            <button onClick={() => { setShowAvatarSheet(false); setShowStoryPanel(true); setStoryTab('camera') }}
              style={{ width: '100%', padding: '16px 20px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
              <span style={{ fontSize: '15px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>Add to Story</span>
            </button>
          </div>
        </BottomSheet>
      )}

      {/* Photo zoom + edit modal */}
      {showPhotoZoomModal && (
        <div
          onClick={() => setShowPhotoZoomModal(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ background: 'var(--card)', borderRadius: '20px', padding: '24px', maxWidth: '320px', width: '90%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}
          >
            <div style={{ position: 'relative' }}>
              <div style={{ width: '160px', height: '160px', borderRadius: '50%', overflow: 'hidden', background: 'var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '3px solid var(--border)' }}>
                {avatarUrl
                  ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '56px', color: 'var(--text-muted)' }}>{profile?.display_name?.[0]?.toUpperCase() ?? '?'}</span>
                }
              </div>
              <button
                onClick={() => { setShowPhotoZoomModal(false); avatarFileRef.current?.click() }}
                style={{ position: 'absolute', bottom: '4px', right: '4px', width: '32px', height: '32px', borderRadius: '50%', background: 'var(--teal)', border: '2px solid var(--card)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                aria-label="Edit photo"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
              </button>
            </div>
            <button
              onClick={() => setShowPhotoZoomModal(false)}
              style={{ fontSize: '14px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Inter, sans-serif', padding: '4px 12px' }}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Fans sheet */}
      {showFansSheet && (
        <BottomSheet onClose={() => setShowFansSheet(false)}>
          <div style={{ padding: '8px 0 24px', maxHeight: '60vh', overflowY: 'auto' }}>
            <p style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 20px 12px' }}>Fans</p>
            {fansList.length === 0
              ? <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', padding: '20px', textAlign: 'center' }}>No fans yet</p>
              : fansList.map((r: any) => {
                const f = r.fan
                return (
                  <div key={r.fan_id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 20px', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--card)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                      {f?.avatar_url ? <img src={f.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Georgia, serif' }}>{f?.display_name?.[0] ?? '?'}</span>}
                    </div>
                    <span style={{ flex: 1, fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>{f?.display_name ?? 'Fan'}</span>
                  </div>
                )
              })
            }
          </div>
        </BottomSheet>
      )}

      {/* Following sheet */}
      {showFollowingSheet && (
        <BottomSheet onClose={() => setShowFollowingSheet(false)}>
          <div style={{ padding: '8px 0 24px', maxHeight: '60vh', overflowY: 'auto' }}>
            <p style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', margin: '0 20px 12px' }}>Following</p>
            {followingList.length === 0
              ? <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', padding: '20px', textAlign: 'center' }}>Not following anyone</p>
              : followingList.map((r: any) => {
                const c = r.creator
                return (
                  <div key={r.creator_id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 20px', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--card)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                      {c?.avatar_url ? <img src={c.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: '14px', color: 'var(--text-muted)', fontFamily: 'Georgia, serif' }}>{c?.display_name?.[0] ?? '?'}</span>}
                    </div>
                    <span style={{ flex: 1, fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>{c?.display_name ?? 'Creator'}</span>
                  </div>
                )
              })
            }
          </div>
        </BottomSheet>
      )}

      {toastEl}
      {deleteModalEl}
      {menuSheetEl}

      {/* Token Shop Sheet */}
      {showTokenShop && user && (
        <TokenShopSheet
          userId={user.id}
          tokenBalance={tokenBalance}
          buyingTokenId={buyingTokenId}
          onBuy={buyTokensFromProfile}
          onClose={() => setShowTokenShop(false)}
        />
      )}

      {/* ── Story video editor ────────────────────────────────────────────── */}
      {showStoryVideoEditor && storyEditorFile && (
        <VideoEditor
          file={storyEditorFile}
          onComplete={handleStoryEditorComplete}
          onCancel={() => { setShowStoryVideoEditor(false); setStoryEditorFile(null) }}
        />
      )}

      {/* ── Story Creator Panel ──────────────────────────────────────────── */}
      {showStoryPanel && (
        <StoryCreatorPanel
          userId={user!.id}
          tab={storyTab}
          capture={storyCapture}
          caption={storyCaption}
          uploading={storyUploading}
          err={storyErr}
          cameraFacing={cameraFacing}
          isRecording={isRecording}
          recordingSeconds={recordingSeconds}
          torchOn={torchOn}
          captureCountdown={captureCountdown}
          countingDown={countingDown}
          cameraVideoRef={cameraVideoRef}
          storyFileRef={storyFileRef}
          onTabChange={t => {
            if (t === 'library') stopCamera()
            else if (!storyCapture) void startCamera(cameraFacing)
            setStoryTab(t)
          }}
          onCameraReady={() => startCamera(cameraFacing)}
          onHoldStart={handleCaptureHoldStart}
          onHoldEnd={handleCaptureHoldEnd}
          onRetake={() => { setStoryCapture(null); void startCamera(cameraFacing); setStoryTab('camera') }}
          onFileChange={handleStoryLibraryFile}
          onCaptionChange={v => setStoryCaption(v)}
          onShare={shareStory}
          onClose={closeStoryPanel}
          onFlipCamera={flipCamera}
          onToggleTorch={toggleTorch}
          onCycleTimer={() => setCaptureCountdown(c => c === 0 ? 3 : c === 3 ? 10 : 0)}
        />
      )}

      {/* My own stories viewer */}
      {showMyStories && myStories.length > 0 && profile && (
        <StoryViewer
          stories={myStories}
          creatorName={profile.display_name ?? 'Me'}
          creatorAvatar={avatarUrl}
          creatorId={user!.id}
          isOwnStory={true}
          onClose={() => setShowMyStories(false)}
          onAllViewed={() => setShowMyStories(false)}
          onAddStory={() => { setShowMyStories(false); setShowStoryPanel(true); setStoryTab('camera') }}
        />
      )}

      {showCardViewer && (() => {
        const occupiedSlots = cardUrls.map((url, slotIndex) => ({ url, slotIndex })).filter(item => Boolean(item.url))
        return occupiedSlots.length > 0 ? (
          <MediaViewer
            items={occupiedSlots.map(item => ({ id: String(item.slotIndex), url: item.url, type: 'image' as const }))}
            initialIndex={cardViewerIndex}
            onClose={() => setShowCardViewer(false)}
            onReplace={viewerIndex => {
              const slot = occupiedSlots[viewerIndex]?.slotIndex
              if (slot === undefined) return
              setShowCardViewer(false)
              cardSlotRefs.current[slot]?.click()
            }}
            onDelete={viewerIndex => {
              const slot = occupiedSlots[viewerIndex]?.slotIndex
              if (slot !== undefined) void deleteOwnedCard(slot)
            }}
          />
        ) : null
      })()}

      {showVaultViewer && (
        <MediaViewer
          items={vaultUrls
            .map((u, si) => ({ id: String(si), url: u, type: isVideoUrl(u) ? 'video' as const : 'image' as const }))
            .filter(it => it.url)}
          initialIndex={vaultViewerIndex}
          onClose={() => setShowVaultViewer(false)}
        />
      )}

      {showReelPlayer && profile && reelsList.length > 0 && (
        <ReelPlayer
          reels={reelsList.map(r => ({
            id: r.id,
            video_url: r.video_url,
            thumbnail_url: r.thumbnail_url,
            caption: r.caption,
            creator_id: user.id,
            token_count: r.token_count,
          }))}
          initialIndex={reelPlayerIndex}
          creatorName={profile.display_name ?? 'Me'}
          creatorAvatar={avatarUrl}
          creatorId={user.id}
          onReplace={reel => {
            setShowReelPlayer(false)
            setReplacingReelId(reel.id)
            requestAnimationFrame(() => reelFileRef.current?.click())
          }}
          onDelete={reel => { void deleteOwnedReel(reel.id) }}
          onClose={() => setShowReelPlayer(false)}
        />
      )}

      {showVideoEditor && editorFile && (
        <VideoEditor
          file={editorFile}
          onComplete={handleEditorComplete}
          onCancel={handleEditorCancel}
        />
      )}
    </div>
  )
}

// ── Token Shop Sheet component ────────────────────────────────────────────────

type TokenPkg = { id: string; token_amount: number; price_cents: number; label: string | null }

function TokenShopSheet({
  userId,
  tokenBalance,
  buyingTokenId,
  onBuy,
  onClose,
}: {
  userId: string
  tokenBalance: number
  buyingTokenId: string | null
  onBuy: (pkg: TokenPkg) => void
  onClose: () => void
}) {
  const [pkgs, setPkgs] = useState<TokenPkg[]>([])
  const [pkgsLoading, setPkgsLoading] = useState(true)
  const [customAmt, setCustomAmt] = useState('')
  const [buyingCustom, setBuyingCustom] = useState(false)
  const shopStartYRef = useRef(0)

  useEffect(() => {
    ;(supabase as any)
      .from('token_packages')
      .select('id, token_amount, price_cents, label')
      .eq('is_active', true)
      .limit(6)
      .then(({ data }: any) => {
        setPkgs(data ?? [])
        setPkgsLoading(false)
      }, () => { setPkgsLoading(false) })
  }, [])

  const parsedCustom = parseInt(customAmt, 10)
  const customValid = customAmt !== '' && !isNaN(parsedCustom) && parsedCustom >= 100
  const customPriceDisplay = customValid
    ? `≈ $${(Math.round(parsedCustom * 0.014 * 100) / 100).toFixed(2)}`
    : ''

  const handleBuyCustom = async () => {
    if (buyingCustom || !customValid) return
    setBuyingCustom(true)
    try {
      const res = await authenticatedPost('/api/checkout/tokens', { customAmount: parsedCustom, returnPath: '/profile' })
      const json = await res.json()
      if (json.url) {
        goExternal(json.url)
      } else {
        setBuyingCustom(false)
      }
    } catch {
      setBuyingCustom(false)
    }
  }

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 810, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        onTouchStart={e => { shopStartYRef.current = e.touches[0].clientY }}
        onTouchMove={e => { if (e.touches[0].clientY - shopStartYRef.current > 80) onClose() }}
        style={{ width: '100%', maxWidth: '480px', background: 'var(--bg)', borderRadius: '20px 20px 0 0', padding: '24px 20px', paddingBottom: 'calc(var(--bottom-nav-h) + 4px)', maxHeight: '80dvh', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>Buy Tokens</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '24px', lineHeight: 1, padding: 0 }}>×</button>
        </div>

        {/* Balance */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 16px', background: 'var(--card)', borderRadius: '12px', border: '1px solid var(--border)', marginBottom: '16px' }}>
          <svg width="16" height="16" viewBox="0 0 16 16">
            <circle cx="8" cy="8" r="8" fill="#F59E0B"/>
            <text x="8" y="11.5" textAnchor="middle" fontSize="8" fill="#fff" fontFamily="Inter, sans-serif" fontWeight="700">$</text>
          </svg>
          <span style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>Current balance: <strong>{tokenBalance}</strong></span>
        </div>

        {/* Packages */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {pkgsLoading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '20px' }}>
              <div style={{ width: '20px', height: '20px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.75s linear infinite' }} />
            </div>
          ) : pkgs.length === 0 ? (
            <p style={{ textAlign: 'center', fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', padding: '16px 0', margin: 0 }}>No packages available</p>
          ) : (
            pkgs.map(pkg => {
              const isBuying = buyingTokenId === pkg.id
              const isDisabled = buyingTokenId !== null
              return (
                <button
                  key={pkg.id}
                  onClick={() => onBuy(pkg)}
                  disabled={isDisabled}
                  style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    padding: '14px 16px', borderRadius: '12px',
                    border: '1px solid var(--border)',
                    background: isBuying ? 'rgba(13,148,136,0.07)' : 'var(--card)',
                    cursor: isDisabled ? 'not-allowed' : 'pointer',
                    opacity: isDisabled && !isBuying ? 0.5 : 1, width: '100%',
                    transition: 'background 0.15s',
                  }}
                >
                  <span style={{ fontFamily: 'Inter, sans-serif', fontSize: '14px', color: 'var(--text)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {isBuying && <div style={{ width: '12px', height: '12px', borderRadius: '50%', border: '2px solid var(--teal)', borderTopColor: 'transparent', animation: 'spin 0.75s linear infinite', flexShrink: 0 }} />}
                    {pkg.label ?? `${pkg.token_amount} Tokens`}
                  </span>
                  <span style={{ fontFamily: 'Inter, sans-serif', fontSize: '14px', color: 'var(--teal)', fontWeight: 500 }}>
                    ${(pkg.price_cents / 100).toFixed(2)}
                  </span>
                </button>
              )
            })
          )}
        </div>

        {/* Custom amount */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '16px 0 14px' }}>
          <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>or</span>
          <div style={{ flex: 1, height: '1px', background: 'var(--border)' }} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '8px' }}>
            Custom amount
          </label>
          <input
            type="number"
            min={100}
            value={customAmt}
            onChange={e => setCustomAmt(e.target.value)}
            placeholder="Enter token amount"
            style={{ width: '100%', padding: '12px 14px', borderRadius: '10px', background: 'var(--card)', border: '1px solid var(--border)', fontSize: '14px', outline: 'none', color: 'var(--text)', fontFamily: 'Inter, sans-serif', boxSizing: 'border-box' } as React.CSSProperties}
          />
          {customPriceDisplay && (
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', marginTop: '6px' }}>
              {customPriceDisplay}
            </div>
          )}
          <button
            onClick={handleBuyCustom}
            disabled={buyingCustom || !customValid}
            style={{
              width: '100%', marginTop: '10px', padding: '12px', borderRadius: '12px', border: 'none',
              background: '#9B5CF6', color: '#fff', fontFamily: 'Inter, sans-serif', fontWeight: 500,
              fontSize: '14px', cursor: buyingCustom || !customValid ? 'not-allowed' : 'pointer',
              opacity: buyingCustom || !customValid ? 0.5 : 1,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
            }}
          >
            {buyingCustom && <div style={{ width: '12px', height: '12px', borderRadius: '50%', border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', animation: 'spin 0.75s linear infinite', flexShrink: 0 }} />}
            {buyingCustom ? 'Redirecting…' : customValid ? `Buy ${parsedCustom} tokens` : 'Buy tokens'}
          </button>
        </div>

        <button onClick={onClose} style={{ width: '100%', marginTop: '14px', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '14px', cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>
          Cancel
        </button>
      </div>
    </div>
  )
}

// ── Story Creator Panel component ─────────────────────────────────────────────

function StoryCreatorPanel({
  tab, capture, caption, uploading, err,
  cameraFacing, isRecording, recordingSeconds, torchOn, captureCountdown, countingDown,
  cameraVideoRef, storyFileRef,
  onTabChange, onCameraReady, onHoldStart, onHoldEnd, onRetake,
  onFileChange, onCaptionChange, onShare, onClose,
  onFlipCamera, onToggleTorch, onCycleTimer,
}: {
  userId: string
  tab: 'camera' | 'library'
  capture: { type: 'image' | 'video'; url: string; metadata?: VideoMetadata; file?: File } | null
  caption: string
  uploading: boolean
  err: string
  cameraFacing: 'user' | 'environment'
  isRecording: boolean
  recordingSeconds: number
  torchOn: boolean
  captureCountdown: number
  countingDown: number | null
  cameraVideoRef: RefObject<HTMLVideoElement | null>
  storyFileRef: RefObject<HTMLInputElement | null>
  onTabChange: (t: 'camera' | 'library') => void
  onCameraReady: () => void
  onHoldStart: () => void
  onHoldEnd: () => void
  onRetake: () => void
  onFileChange: (f: File) => void
  onCaptionChange: (v: string) => void
  onShare: () => void
  onClose: () => void
  onFlipCamera: () => void
  onToggleTorch: () => void
  onCycleTimer: () => void
}) {
  // Start camera when mounted on camera tab (no capture yet)
  // Auto-trigger file picker when switching to library tab
  useEffect(() => {
    if (tab === 'camera' && !capture) onCameraReady()
    if (tab === 'library' && !capture) setTimeout(() => storyFileRef.current?.click(), 100)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  const isVideo = capture ? capture.type === 'video' : false

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 800, background: '#000', display: 'flex', flexDirection: 'column' }}>

      {/* Top bar */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0,
        paddingTop: 'calc(env(safe-area-inset-top) + 12px)',
        paddingBottom: '12px',
        paddingLeft: '16px', paddingRight: '16px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        zIndex: 10,
      }}>
        {/* Tabs */}
        {!capture && (
          <div style={{ display: 'flex', gap: '2px', background: 'rgba(255,255,255,0.12)', borderRadius: '10px', padding: '3px' }}>
            {(['camera', 'library'] as const).map(t => (
              <button
                key={t}
                onClick={() => onTabChange(t)}
                style={{
                  padding: '6px 16px', borderRadius: '8px', border: 'none', cursor: 'pointer',
                  background: tab === t ? '#fff' : 'transparent',
                  color: tab === t ? '#000' : 'rgba(255,255,255,0.7)',
                  fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500,
                  transition: 'background .15s, color .15s',
                }}
              >
                {t === 'camera' ? 'Camera' : 'Library'}
              </button>
            ))}
          </div>
        )}
        {capture && <div style={{ flex: 1 }} />}
        <button
          onClick={onClose}
          style={{ background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>

      {/* Preview / camera view */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {capture ? (
          isVideo ? (
            <video src={capture.url} autoPlay loop playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <img src={capture.url} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          )
        ) : tab === 'camera' ? (
          <>
            <video
              ref={cameraVideoRef}
              autoPlay
              muted
              playsInline
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: cameraFacing === 'user' ? 'scaleX(-1)' : 'none' }}
            />
            {/* Recording indicator */}
            {isRecording && (
              <div style={{ position: 'absolute', top: '70px', left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', background: 'rgba(0,0,0,0.6)', borderRadius: '20px', padding: '6px 10px', zIndex: 5 }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444', flexShrink: 0 }} />
              </div>
            )}
            {/* Countdown overlay */}
            {countingDown !== null && (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.25)', zIndex: 6 }}>
                <span style={{ fontSize: '120px', fontFamily: 'Georgia, serif', color: '#fff', fontWeight: 300, lineHeight: 1 }}>{countingDown}</span>
              </div>
            )}
            {/* Edit icons — hidden during recording */}
            {!isRecording && (
              <div style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', display: 'flex', flexDirection: 'column', gap: '14px', zIndex: 10 }}>
                <button onClick={onFlipCamera} style={{ background: 'rgba(0,0,0,0.45)', border: 'none', borderRadius: '50%', width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', backdropFilter: 'blur(8px)' }} aria-label="Flip camera">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 4v6h6"/><path d="M23 20v-6h-6"/>
                    <path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4-4.64 4.36A9 9 0 0 1 3.51 15"/>
                  </svg>
                </button>
                <button onClick={onToggleTorch} style={{ background: torchOn ? 'rgba(251,191,36,0.35)' : 'rgba(0,0,0,0.45)', border: 'none', borderRadius: '50%', width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', backdropFilter: 'blur(8px)' }} aria-label="Toggle flash">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill={torchOn ? '#FBBF24' : 'none'} stroke={torchOn ? '#FBBF24' : '#fff'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                  </svg>
                </button>
                <button onClick={onCycleTimer} style={{ background: captureCountdown > 0 ? 'rgba(155,92,246,0.4)' : 'rgba(0,0,0,0.45)', border: 'none', borderRadius: '50%', width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', backdropFilter: 'blur(8px)' }} aria-label="Capture timer">
                  <span style={{ color: captureCountdown > 0 ? '#C4B5FD' : '#fff', fontFamily: 'Inter, sans-serif', fontWeight: 600, fontSize: '12px' }}>{captureCountdown === 0 ? 'Off' : `${captureCountdown}s`}</span>
                </button>
              </div>
            )}
          </>
        ) : (
          <div style={{ position: 'absolute', inset: 0, padding: '12px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px', alignContent: 'start', marginTop: '80px' }}>
            {Array.from({ length: 9 }).map((_, i) => (
              <div
                key={i}
                onClick={i === 0 ? () => storyFileRef.current?.click() : undefined}
                style={{
                  aspectRatio: '1',
                  borderRadius: '8px',
                  background: i === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: i === 0 ? 'pointer' : 'default',
                  border: i === 0 ? '1.5px dashed rgba(255,255,255,0.3)' : 'none',
                }}
              >
                {i === 0 && (
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round">
                    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                  </svg>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Caption overlay (when preview is showing) */}
        {capture && (
          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '16px', background: 'linear-gradient(transparent, rgba(0,0,0,0.6))' }}>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)', fontFamily: 'Inter, sans-serif', marginBottom: '4px', letterSpacing: '0.5px' }}>Caption</div>
            <input
              type="text"
              value={caption}
              onChange={e => onCaptionChange(e.target.value.slice(0, 100))}
              placeholder="Add a caption…"
              maxLength={100}
              style={{
                width: '100%', padding: '10px 14px', borderRadius: '10px',
                background: 'rgba(0,0,0,0.45)', border: '1px solid rgba(255,255,255,0.2)',
                color: '#fff', fontSize: '14px', fontFamily: 'Inter, sans-serif',
                outline: 'none', boxSizing: 'border-box',
              }}
            />
          </div>
        )}
      </div>

      {/* Hidden file input */}
      <input
        ref={storyFileRef}
        type="file"
        accept="image/*,video/mp4,video/quicktime,video/webm"
        style={{ display: 'none' }}
        onChange={e => {
          const f = e.target.files?.[0]
          if (f) onFileChange(f)
          e.target.value = ''
        }}
      />

      {/* Bottom bar */}
      <div style={{
        paddingBottom: 'calc(var(--bottom-nav-h) + 4px)',
        paddingTop: '16px', paddingLeft: '24px', paddingRight: '24px',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '32px',
        background: 'rgba(0,0,0,0.5)',
      }}>
        {capture ? (
          <>
            <button
              onClick={onRetake}
              disabled={uploading}
              style={{ padding: '12px 24px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.3)', background: 'transparent', color: '#fff', fontFamily: 'Inter, sans-serif', fontSize: '14px', cursor: uploading ? 'not-allowed' : 'pointer', opacity: uploading ? 0.5 : 1 }}
            >
              Retake
            </button>
            <button
              onClick={onShare}
              disabled={uploading}
              style={{
                padding: '12px 28px', borderRadius: '12px', border: 'none',
                background: uploading ? 'rgba(255,255,255,0.3)' : '#fff',
                color: uploading ? 'rgba(0,0,0,0.4)' : '#000',
                fontFamily: 'Inter, sans-serif', fontSize: '14px', fontWeight: 600,
                cursor: uploading ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', gap: '8px',
              }}
            >
              {uploading && (
                <div style={{ width: '14px', height: '14px', borderRadius: '50%', border: '2px solid rgba(0,0,0,0.2)', borderTopColor: '#000', animation: 'spin 0.75s linear infinite' }} />
              )}
              {uploading ? 'Sharing…' : 'Share Story'}
            </button>
          </>
        ) : tab === 'camera' ? (
          <button
            onPointerDown={e => { e.currentTarget.style.transform = 'scale(1.15)'; onHoldStart() }}
            onPointerUp={e => { e.currentTarget.style.transform = 'scale(1)'; onHoldEnd() }}
            onPointerLeave={e => { e.currentTarget.style.transform = 'scale(1)'; onHoldEnd() }}
            style={{
              width: '72px', height: '72px', borderRadius: '50%',
              border: isRecording ? '4px solid #ef4444' : '4px solid #fff',
              background: isRecording ? 'rgba(239,68,68,0.25)' : 'rgba(255,255,255,0.2)',
              cursor: 'pointer', flexShrink: 0, transition: 'transform 0.15s ease, border-color .2s, background .2s',
              userSelect: 'none' as const,
              WebkitUserSelect: 'none' as const,
              WebkitTouchCallout: 'none' as const,
              touchAction: 'none',
            }}
            aria-label="Tap for photo, hold for video"
          />
        ) : (
          <button
            onClick={() => storyFileRef.current?.click()}
            style={{ padding: '13px 32px', borderRadius: '12px', border: 'none', background: '#fff', color: '#000', fontFamily: 'Inter, sans-serif', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
          >
            Choose Photo / Video
          </button>
        )}
      </div>

      {err && (
        <div style={{ position: 'absolute', bottom: 'calc(env(safe-area-inset-bottom) + 100px)', left: '50%', transform: 'translateX(-50%)', background: 'rgba(239,68,68,0.9)', color: '#fff', padding: '8px 20px', borderRadius: '20px', fontSize: '13px', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap', zIndex: 20 }}>
          {err}
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
