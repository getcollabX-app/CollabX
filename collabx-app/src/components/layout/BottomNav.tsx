'use client'

import { useState, useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

declare global { interface Window { __collabxUploading?: boolean } }

const CompassIcon = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round">
    <circle cx="12" cy="12" r="9"/>
    <polygon points="12,5 13.5,10.5 12,12 10.5,10.5"
      fill="currentColor" stroke="none"/>
    <polygon points="12,19 10.5,13.5 12,12 13.5,13.5"
      fill="currentColor" stroke="none" opacity="0.4"/>
    <polygon points="5,12 10.5,10.5 12,12 10.5,13.5"
      fill="currentColor" stroke="none"/>
    <polygon points="19,12 13.5,13.5 12,12 13.5,10.5"
      fill="currentColor" stroke="none" opacity="0.4"/>
  </svg>
)

const ChatIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
  </svg>
)

const FeedIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/>
    <rect x="13" y="3" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/>
    <rect x="3" y="13" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/>
    <rect x="13" y="13" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/>
  </svg>
)

const LikesIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
  </svg>
)

const UserIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
    <circle cx="12" cy="7" r="4"/>
  </svg>
)

const NAV_ITEMS = [
  { href: '/discover',  label: 'Discover',    icon: <CompassIcon /> },
  { href: '/likes',     label: 'Likes You',   icon: <LikesIcon /> },
  { href: '/feed',      label: 'Feed',        icon: <FeedIcon /> },
  { href: '/chat',      label: 'Chat',        icon: <ChatIcon /> },
  { href: '/profile',   label: 'Me',          icon: <UserIcon /> },
]

const PROTECTED = new Set(['/likes', '/feed', '/chat', '/profile'])
const HIDDEN_PREFIXES = ['/signin', '/signup', '/creator/setup', '/studio/signup', '/payment']

export default function BottomNav() {
  const { user } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const [showPrompt, setShowPrompt] = useState(false)
  const [showUploadWarning, setShowUploadWarning] = useState(false)
  const [chatDot, setChatDot] = useState(false)
  const [pressedHref, setPressedHref] = useState<string | null>(null)
  const [hiddenForExternalNav, setHiddenForExternalNav] = useState(false)

  // See externalRedirect.ts — hide immediately so the OS's own transitional
  // chrome (shown when a standalone PWA leaves its origin, e.g. to Stripe)
  // has nothing left to visually collide with.
  useEffect(() => {
    const hide = () => setHiddenForExternalNav(true)
    // If the outbound navigation never actually happens (browser blocked it,
    // user backgrounded before it committed) or this page comes back via
    // bfcache, the nav must not stay hidden forever.
    const show = () => setHiddenForExternalNav(false)
    window.addEventListener('cx-external-nav', hide)
    window.addEventListener('pageshow', show)
    window.addEventListener('focus', show)
    return () => {
      window.removeEventListener('cx-external-nav', hide)
      window.removeEventListener('pageshow', show)
      window.removeEventListener('focus', show)
    }
  }, [])


  // Prefetch all nav routes so first tap is as fast as a return tap
  useEffect(() => {
    NAV_ITEMS.forEach(({ href }) => router.prefetch(href))
  }, [router])

  useEffect(() => {
    if (!user?.id) { setChatDot(false); return }
    const checkChatDot = async () => {
      try {
        const { count } = await supabase
          .from('stories')
          .select('id', { count: 'exact', head: true })
          .gt('expires_at', new Date().toISOString())
          .eq('is_archived', false)
        setChatDot((count ?? 0) > 0)
      } catch { /* non-blocking */ }
    }
    checkChatDot()
    const interval = setInterval(checkChatDot, 60000)
    return () => clearInterval(interval)
  }, [user?.id])

  const navigate = (href: string) => {
    if (window.__collabxUploading) { setShowUploadWarning(true); return }
    const entry = String(Date.now())
    try { sessionStorage.setItem(`cx_tab_entry:${href}`, entry) } catch {}
    window.dispatchEvent(new CustomEvent('cx-tab-entry', { detail: { href, entry } }))
    router.replace(href)
  }

  const handlePress = (href: string) => {
    setPressedHref(href)
    setTimeout(() => setPressedHref(null), 120)
    navigate(href)
  }

  const isHidden = HIDDEN_PREFIXES.some(p => pathname === p || pathname.startsWith(p + '/'))
  if (isHidden) return null

  return (
    <>
      {/* Upload warning modal */}
      {showUploadWarning && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'var(--card)', borderRadius: '16px', padding: '28px 24px', width: '100%', maxWidth: '320px', border: '1px solid var(--border)' }}>
            <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '10px' }}>Upload in progress</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.6, marginBottom: '24px' }}>A file is still uploading. Please wait until it finishes before leaving this page.</p>
            <button onClick={() => setShowUploadWarning(false)} style={{ width: '100%', padding: '12px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>OK</button>
          </div>
        </div>
      )}

      {/* Login prompt — slides up above the nav bar */}
      {!user && showPrompt && (
        <>
          <div
            onClick={() => setShowPrompt(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 99 }}
          />
          <div style={{
            position: 'fixed',
            bottom: 'calc(var(--nav-height) + 8px)',
            left: '16px', right: '16px',
            zIndex: 101,
            background: 'var(--card)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            padding: '14px 18px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
            boxShadow: '0 -4px 32px rgba(0,0,0,0.18)',
          }}>
            <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>
              Sign in to access this
            </span>
            <button
              onClick={() => { setShowPrompt(false); router.push('/signin') }}
              style={{
                padding: '8px 18px', borderRadius: '10px', border: 'none',
                background: 'var(--teal)', color: '#fff',
                fontFamily: 'Inter, sans-serif', fontWeight: 500,
                fontSize: '13px', cursor: 'pointer', flexShrink: 0,
              }}
            >
              Sign In
            </button>
          </div>
        </>
      )}

      <nav
        className="bottom-nav"
        style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 100,
          height: 'var(--nav-height)',
          background: 'var(--bg)',
          borderTop: '1px solid var(--border)',
          display: 'flex', alignItems: 'flex-start',
          paddingBottom: 'var(--safe-bottom)',
          transform: 'translateZ(0)',
          touchAction: 'manipulation',
          WebkitTapHighlightColor: 'transparent',
          opacity: hiddenForExternalNav ? 0 : 1,
          pointerEvents: hiddenForExternalNav ? 'none' : 'auto',
        }}
      >
        {NAV_ITEMS.map(({ href, label, icon }) => {
          const active = pathname === href || (href !== '/' && pathname.startsWith(href) && href.length > 1)
          const isProtected = PROTECTED.has(href)
          const pressed = pressedHref === href

          if (!user && isProtected) {
            return (
              <button
                key={href}
                onClick={() => setShowPrompt(true)}
                style={{
                  flex: 1,
                  height: '60px',
                  display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center',
                  gap: '3px',
                  color: 'var(--text)', opacity: 0.45,
                  background: 'none', border: 'none', cursor: 'pointer',
                  padding: 0, touchAction: 'manipulation',
                }}
              >
                <div style={{ position: 'relative' }}>
                  {icon}
                  {href === '/chat' && chatDot && (
                    <div style={{ position: 'absolute', top: '-1px', right: '-3px', width: '8px', height: '8px', borderRadius: '50%', background: 'var(--teal)', border: '1.5px solid var(--bg)' }} />
                  )}
                </div>
                <span style={{ fontSize: '10px', fontWeight: 400, fontFamily: 'Inter, sans-serif', letterSpacing: '0.2px' }}>
                  {label}
                </span>
              </button>
            )
          }

          return (
            <button
              key={href}
              onClick={() => handlePress(href)}
              style={{
                flex: 1,
                height: '60px',
                display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center',
                gap: '3px',
                color: active || pressed ? 'var(--teal)' : 'var(--text)',
                opacity: pressed ? 0.7 : active ? 1 : 0.45,
                background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                touchAction: 'manipulation',
              }}
            >
              <div style={{ position: 'relative' }}>
                {icon}
                {href === '/chat' && chatDot && (
                  <div style={{ position: 'absolute', top: '-1px', right: '-3px', width: '8px', height: '8px', borderRadius: '50%', background: 'var(--teal)', border: '1.5px solid var(--bg)' }} />
                )}
              </div>
              <span style={{
                fontSize: '10px',
                fontWeight: active ? 500 : 400,
                fontFamily: 'Inter, sans-serif',
                letterSpacing: '0.2px',
              }}>
                {label}
              </span>
            </button>
          )
        })}
      </nav>
    </>
  )
}
