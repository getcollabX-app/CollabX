'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'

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
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
  </svg>
)

const FeedIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
    <rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/>
    <rect x="13" y="3" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/>
    <rect x="3" y="13" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/>
    <rect x="13" y="13" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.9"/>
  </svg>
)

const CalendarIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2"/>
    <line x1="16" y1="2" x2="16" y2="6"/>
    <line x1="8" y1="2" x2="8" y2="6"/>
    <line x1="3" y1="10" x2="21" y2="10"/>
  </svg>
)

const UserIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
    <circle cx="12" cy="7" r="4"/>
  </svg>
)

const DashIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="1"/>
    <rect x="14" y="3" width="7" height="7" rx="1"/>
    <rect x="14" y="14" width="7" height="7" rx="1"/>
    <rect x="3" y="14" width="7" height="7" rx="1"/>
  </svg>
)

const BuildingIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <rect x="3" y="3" width="18" height="18" rx="2"/>
    <path d="M3 9h18"/>
    <path d="M9 21V9"/>
  </svg>
)

type NavItem = { href: string; label: string; icon: React.ReactNode }

export default function SideNav() {
  const { user, profile } = useAuth()
  const pathname = usePathname()

  useEffect(() => {
    document.body.classList.toggle('sidebar-visible', !!user)
  }, [user])

  if (!user) return (
    <aside className="sidenav-loggedout" style={{
      width: '220px', height: '100vh', position: 'fixed', left: 0, top: 0,
      background: 'var(--card)', borderRight: '1px solid var(--border)',
      flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', gap: '12px', zIndex: 100, padding: '20px',
      boxSizing: 'border-box',
    }}>
      <img src="/fox-logo.png" alt="CollabX" style={{ width: '40px', borderRadius: '10px', marginBottom: '8px' }} />
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', textAlign: 'center', lineHeight: 1.5 }}>
        Sign in to discover and book creators
      </p>
      <a href="/signin" style={{ padding: '10px 24px', borderRadius: '99px', background: 'var(--teal)', color: '#fff', fontSize: '13px', fontWeight: 500, fontFamily: 'Space Grotesk, sans-serif', textDecoration: 'none', width: '100%', textAlign: 'center', boxSizing: 'border-box', display: 'block' }}>
        Sign In
      </a>
      <a href="/signup" style={{ padding: '10px 24px', borderRadius: '99px', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif', textDecoration: 'none', width: '100%', textAlign: 'center', boxSizing: 'border-box', display: 'block' }}>
        Join as Creator
      </a>
    </aside>
  )

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'
  const isStudioOrBrand = profile?.user_type === 'studio' || profile?.user_type === 'brand'

  const navItems: NavItem[] = [
    { href: '/discover',  label: 'Discover',  icon: <CompassIcon size={20} /> },
    ...(isStudioOrBrand ? [{ href: '/studio', label: 'Studio', icon: <BuildingIcon /> }] : []),
    { href: '/feed',      label: 'Feed',      icon: <FeedIcon /> },
    { href: '/bookings',  label: 'Bookings',  icon: <CalendarIcon /> },
    { href: '/chat',      label: 'Chat',      icon: <ChatIcon /> },
    { href: '/profile',   label: 'Me',        icon: <UserIcon /> },
    ...(isCreator ? [{ href: '/dashboard', label: 'Dashboard', icon: <DashIcon /> }] : []),
  ]

  const isActive = (href: string) =>
    pathname === href || (href !== '/' && pathname.startsWith(href) && href.length > 1)

  return (
    <>
      {/* ── Desktop top bar ──────────────────────────────────────── */}
      <header
        className="desktop-topbar"
        style={{
          position: 'fixed', top: 0, left: 0, right: 0, height: '56px', zIndex: 100,
          background: 'var(--card)',
          backdropFilter: 'blur(20px)',
          borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0 24px',
          color: 'var(--text)',
        }}
      >
        <Link href="/discover" style={{ display: 'flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}>
          <img src="/fox-logo.png" width="28" height="28"
            style={{ objectFit: 'contain' }} alt="CollabX" />
          <span style={{
            fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
            fontSize: '18px', color: 'var(--text)', letterSpacing: '-0.3px',
          }}>
            Collab<span style={{ color: 'var(--teal)' }}>X</span>
          </span>
        </Link>

        <Link
          href="/profile"
          style={{
            width: '32px', height: '32px', borderRadius: '50%', flexShrink: 0,
            background: 'var(--bg)', border: '1.5px solid var(--border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '13px', fontWeight: 500, color: 'var(--text)',
            textDecoration: 'none', transition: 'border-color .15s',
          }}
          title={profile?.display_name ?? 'Profile'}
        >
          {profile?.display_name?.[0]?.toUpperCase() ?? 'U'}
        </Link>
      </header>

      {/* ── Left sidebar ─────────────────────────────────────────── */}
      <nav
        className="side-nav"
        style={{
          position: 'fixed', top: '56px', left: 0, bottom: 0, width: '220px', zIndex: 90,
          background: 'var(--card)', borderRight: '1px solid var(--border)',
          display: 'flex', flexDirection: 'column', paddingTop: '8px',
          overflowY: 'auto', color: 'var(--text)',
        }}
      >
        {navItems.map(({ href, label, icon }) => {
          const active = isActive(href)
          return (
            <Link
              key={href}
              href={href}
              style={{
                display: 'flex', alignItems: 'center', gap: '11px',
                padding: '10px 16px', textDecoration: 'none',
                borderLeft: `3px solid ${active ? 'var(--teal)' : 'transparent'}`,
                background: active ? 'rgba(13,148,136,0.07)' : 'transparent',
                color: active ? 'var(--teal)' : 'var(--text)',
                opacity: active ? 1 : 0.55,
                fontSize: '13px', fontWeight: active ? 500 : 400,
                fontFamily: 'Space Grotesk, sans-serif',
                transition: 'color .15s, background .15s, opacity .15s',
              }}
            >
              <span style={{ flexShrink: 0 }}>{icon}</span>
              {label}
            </Link>
          )
        })}
      </nav>
    </>
  )
}
