'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'

const icons = {
  browse: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
    </svg>
  ),
  discover: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 3z"/>
    </svg>
  ),
  available: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>
    </svg>
  ),
  roster: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
    </svg>
  ),
  bookings: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
    </svg>
  ),
  dash: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
    </svg>
  ),
  me: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
    </svg>
  ),
}

export default function SideNav() {
  const { user, profile } = useAuth()
  const pathname = usePathname()

  // Keep a body class in sync so CSS can scope sidebar-dependent layout offsets
  useEffect(() => {
    if (user) {
      document.body.classList.add('sidebar-visible')
    } else {
      document.body.classList.remove('sidebar-visible')
    }
  }, [user])

  if (!user) return null

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  const navItems = [
    { href: '/browse',    label: 'Browse',    icon: icons.browse,    show: true },
    { href: '/discover',  label: 'Discover',  icon: icons.discover,  show: true },
    { href: '/available', label: 'Available', icon: icons.available, show: true },
    { href: '/roster',    label: 'Roster',    icon: icons.roster,    show: true },
    { href: '/bookings',  label: 'Bookings',  icon: icons.bookings,  show: isCreator },
    { href: '/dashboard', label: 'Dash',      icon: icons.dash,      show: isCreator },
    { href: '/profile',   label: 'Me',        icon: icons.me,        show: true },
  ].filter(item => item.show)

  return (
    <>
      {/* ── Desktop top bar ──────────────────────────────────────── */}
      <header
        className="desktop-topbar"
        style={{
          position: 'fixed', top: 0, left: 0, right: 0, height: '56px', zIndex: 100,
          background: 'rgba(10,9,8,0.94)', backdropFilter: 'blur(20px)',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0 24px',
        }}
      >
        {/* Logo */}
        <Link href="/browse" style={{ display: 'flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}>
          <div style={{
            width: '26px', height: '26px', borderRadius: '6px', background: '#FFFFFF',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '12px', color: '#0A0908',
          }}>CX</div>
          <span style={{
            fontFamily: 'Cormorant Garamond, serif', fontWeight: 700,
            fontSize: '20px', color: '#F2EDE6', letterSpacing: '-0.5px',
          }}>
            Collab<span style={{ color: '#FFFFFF', fontStyle: 'italic' }}>X</span>
          </span>
        </Link>

        {/* Account avatar */}
        <Link
          href="/profile"
          style={{
            width: '32px', height: '32px', borderRadius: '50%', flexShrink: 0,
            background: 'rgba(255,255,255,0.09)', border: '1.5px solid rgba(255,255,255,0.14)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '13px', fontWeight: 700, color: '#F2EDE6',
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
          background: '#0A0908', borderRight: '1px solid rgba(255,255,255,0.07)',
          display: 'flex', flexDirection: 'column', paddingTop: '8px',
          overflowY: 'auto',
        }}
      >
        {navItems.map(({ href, label, icon }) => {
          const active = pathname === href || (href !== '/' && pathname.startsWith(href) && href.length > 1)
          return (
            <Link
              key={href}
              href={href}
              style={{
                display: 'flex', alignItems: 'center', gap: '11px',
                padding: '10px 16px', textDecoration: 'none',
                borderLeft: `3px solid ${active ? '#FFFFFF' : 'transparent'}`,
                background: active ? 'rgba(255,255,255,0.06)' : 'transparent',
                color: active ? '#FFFFFF' : 'rgba(242,237,230,0.45)',
                fontSize: '13px', fontWeight: active ? 600 : 400,
                fontFamily: 'Space Grotesk, sans-serif',
                transition: 'color .15s, background .15s',
              }}
            >
              <span style={{ flexShrink: 0, opacity: active ? 1 : 0.7 }}>{icon}</span>
              {label}
            </Link>
          )
        })}
      </nav>
    </>
  )
}
