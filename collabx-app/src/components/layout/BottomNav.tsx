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

// Protected hrefs require auth — tapping them while logged out shows a login prompt
const PROTECTED = new Set(['/likes', '/feed', '/chat', '/profile'])

// Paths where the nav should not appear at all (auth flows, setup wizard, payment)
const HIDDEN_PREFIXES = ['/signin', '/signup', '/creator/setup', '/studio/signup', '/payment']

export default function BottomNav() {
  const { user, profile } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const [showPrompt, setShowPrompt] = useState(false)
  const [showUploadWarning, setShowUploadWarning] = useState(false)
  const [chatDot, setChatDot] = useState(false)
  // TEMP DIAG
  const [diagVp, setDiagVp] = useState<{ vvp: number | null; inner: number; client: number } | null>(null) // TEMP DIAG

  // Clear the bfcache-reload guard on every fresh page load so it can never loop
  useEffect(() => {
    sessionStorage.removeItem('cx_bfcache_reload_guard')
  }, [])

  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      // TEMP DIAG — capture viewport dimensions on every pageshow (incl. Stripe return)
      const vvp = window.visualViewport?.height ?? null
      const inner = window.innerHeight
      const client = document.documentElement.clientHeight
      console.log('[BottomNav] pageshow persisted=' + e.persisted,
        'visualViewport.height=' + (vvp ?? 'n/a'),
        'innerHeight=' + inner,
        'clientHeight=' + client,
      ) // TEMP DIAG
      if (e.persisted) {
        setDiagVp({ vvp, inner, client }) // TEMP DIAG
        // Corrupt bfcache geometry: iOS restores stale window metrics after an
        // external redirect (e.g. Stripe). Reload once to get correct dimensions.
        if (inner < window.screen.height * 0.6) {
          if (!sessionStorage.getItem('cx_bfcache_reload_guard')) {
            sessionStorage.setItem('cx_bfcache_reload_guard', '1')
            window.location.reload()
            return
          }
        }
        // Geometry looks sane — nothing to do
      }
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [])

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
    router.push(href)
  }

  const isHidden = HIDDEN_PREFIXES.some(p => pathname === p || pathname.startsWith(p + '/'))
  if (isHidden) return null

  return (
    <>
      {/* TEMP DIAG — viewport overlay on bfcache restore */}
      {diagVp && (
        <div
          onClick={() => setDiagVp(null)}
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999,
            background: 'rgba(0,0,0,0.82)',
            padding: '10px 14px 12px',
            cursor: 'pointer',
          }}
        >
          <pre style={{
            margin: 0, fontFamily: 'monospace', fontSize: '11px',
            color: '#4ade80', lineHeight: 1.6, whiteSpace: 'pre',
          }}>{[
            `[TEMP DIAG] pageshow persisted=true`,
            `vvp.h   = ${diagVp.vvp ?? 'n/a'}`,
            `inner   = ${diagVp.inner}`,
            `client  = ${diagVp.client}`,
            `inner-vvp  = ${diagVp.vvp != null ? diagVp.inner - diagVp.vvp : 'n/a'}`,
            `client-vvp = ${diagVp.vvp != null ? diagVp.client - diagVp.vvp : 'n/a'}`,
            `tap to dismiss`,
          ].join('\n')}</pre>
        </div>
      )}

      {/* Upload warning modal */}
      {showUploadWarning && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: 'var(--card)', borderRadius: '16px', padding: '28px 24px', width: '100%', maxWidth: '320px', border: '1px solid var(--border)' }}>
            <h3 style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)', marginBottom: '10px' }}>Upload in progress</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.6, marginBottom: '24px' }}>A file is still uploading. Please wait until it finishes before leaving this page.</p>
            <button onClick={() => setShowUploadWarning(false)} style={{ width: '100%', padding: '12px', borderRadius: '10px', border: 'none', background: 'var(--teal)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}>OK</button>
          </div>
        </div>
      )}

      {/* Login prompt — slides up above the nav bar */}
      {!user && showPrompt && (
        <>
          {/* Transparent backdrop to dismiss */}
          <div
            onClick={() => setShowPrompt(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 99 }}
          />
          <div style={{
            position: 'fixed',
            bottom: 'calc(60px + env(safe-area-inset-bottom) + 8px)',
            left: '16px', right: '16px',
            zIndex: 101,
            background: 'var(--card)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            padding: '14px 18px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
            boxShadow: '0 -4px 32px rgba(0,0,0,0.18)',
          }}>
            <span style={{
              fontSize: '13px', color: 'var(--text)',
              fontFamily: 'Space Grotesk, sans-serif',
            }}>
              Sign in to access this
            </span>
            <button
              onClick={() => { setShowPrompt(false); router.push('/signin') }}
              style={{
                padding: '8px 18px', borderRadius: '10px', border: 'none',
                background: 'var(--teal)', color: '#fff',
                fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500,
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
          height: '60px',
          background: 'var(--bg)',
          borderTop: '1px solid var(--border)',
          display: 'flex', alignItems: 'stretch',
          paddingBottom: 'env(safe-area-inset-bottom)',
          transform: 'translateZ(0)',
        }}
      >
        {NAV_ITEMS.map(({ href, label, icon }) => {
          const active = pathname === href || (href !== '/' && pathname.startsWith(href) && href.length > 1)
          const isProtected = PROTECTED.has(href)

          // Logged-out user tapping a protected tab: show the login prompt
          if (!user && isProtected) {
            return (
              <button
                key={href}
                onClick={() => setShowPrompt(true)}
                style={{
                  flex: 1,
                  display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center',
                  gap: '3px',
                  color: 'var(--text)', opacity: 0.45,
                  background: 'none', border: 'none', cursor: 'pointer',
                  padding: 0,
                }}
              >
                <div style={{ position: 'relative' }}>
                  {icon}
                  {href === '/chat' && chatDot && (
                    <div style={{ position: 'absolute', top: '-1px', right: '-3px', width: '8px', height: '8px', borderRadius: '50%', background: 'var(--teal)', border: '1.5px solid var(--bg)' }} />
                  )}
                </div>
                <span style={{
                  fontSize: '10px', fontWeight: 400,
                  fontFamily: 'Space Grotesk, sans-serif', letterSpacing: '0.2px',
                }}>
                  {label}
                </span>
              </button>
            )
          }

          return (
            <button
              key={href}
              onClick={() => navigate(href)}
              style={{
                flex: 1,
                display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center',
                gap: '3px',
                color: active ? 'var(--teal)' : 'var(--text)',
                opacity: active ? 1 : 0.45,
                transition: 'color .15s, opacity .15s',
                background: 'none', border: 'none', cursor: 'pointer', padding: 0,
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
                fontFamily: 'Space Grotesk, sans-serif',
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
