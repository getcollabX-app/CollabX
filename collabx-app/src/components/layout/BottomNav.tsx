'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'

// SVG icon set — inline, consistent stroke style
const icons = {
  browse: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
    </svg>
  ),
  available: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>
    </svg>
  ),
  chat: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
    </svg>
  ),
  bookings: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
    </svg>
  ),
  dash: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
    </svg>
  ),
  me: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
    </svg>
  ),
  discover: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 3z"/>
    </svg>
  ),
  analytics: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>
    </svg>
  ),
  roster: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
    </svg>
  ),
  account: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"/>
    </svg>
  ),
}

type NavItem = { href: string; label: string; icon: React.ReactNode }

const FAN_TABS: NavItem[] = [
  { href: '/browse', label: 'Browse', icon: icons.browse },
  { href: '/discover', label: 'Discover', icon: icons.discover },
  { href: '/available', label: 'Available', icon: icons.available },
  { href: '/roster', label: 'Roster', icon: icons.roster },
  { href: '/profile', label: 'Me', icon: icons.me },
]

const CREATOR_TABS: NavItem[] = [
  { href: '/browse', label: 'Browse', icon: icons.browse },
  { href: '/discover', label: 'Discover', icon: icons.discover },
  { href: '/available', label: 'Available', icon: icons.available },
  { href: '/roster', label: 'Roster', icon: icons.roster },
  { href: '/bookings', label: 'Bookings', icon: icons.bookings },
  { href: '/dashboard', label: 'Dash', icon: icons.dash },
]

const STUDIO_TABS: NavItem[] = [
  { href: '/discover', label: 'Discover', icon: icons.discover },
  { href: '/dashboard', label: 'Analytics', icon: icons.analytics },
  { href: '/bookings', label: 'Roster', icon: icons.roster },
  { href: '/profile', label: 'Account', icon: icons.account },
]

export default function BottomNav() {
  const { user, profile } = useAuth()
  const pathname = usePathname()

  if (!user) return null

  const userType = profile?.user_type
  const isCreator = userType === 'creator' || userType === 'verified_creator'
  const isStudio = userType === 'studio' || userType === 'brand'

  const tabs = isStudio ? STUDIO_TABS : isCreator ? CREATOR_TABS : FAN_TABS

  return (
    <nav className="bottom-nav" style={{
      position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 100,
      height: '64px',
      background: 'rgba(10,9,8,0.92)',
      backdropFilter: 'blur(28px) saturate(180%)',
      borderTop: '1px solid rgba(255,255,255,0.07)',
      display: 'flex', alignItems: 'stretch',
      paddingBottom: 'env(safe-area-inset-bottom)',
    }}>
      {tabs.map(({ href, label, icon }) => {
        const active = pathname === href || (href !== '/' && pathname.startsWith(href) && href.length > 1)
        return (
          <Link
            key={href}
            href={href}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              color: active ? '#FFFFFF' : 'rgba(255,255,255,0.4)',
              transition: 'color .15s',
              position: 'relative',
              textDecoration: 'none',
            }}
          >
            {/* Pill active indicator */}
            {active && (
              <span style={{
                position: 'absolute',
                top: '6px',
                width: '44px',
                height: '30px',
                background: 'rgba(255,255,255,0.1)',
                borderRadius: '15px',
                zIndex: 0,
              }} />
            )}
            {/* Dot indicator below label */}
            {active && (
              <span style={{
                position: 'absolute',
                bottom: '5px',
                width: '4px',
                height: '4px',
                borderRadius: '50%',
                background: '#FFFFFF',
                zIndex: 1,
              }} />
            )}
            <span style={{ opacity: active ? 1 : 0.75, position: 'relative', zIndex: 1 }}>
              {/* Slightly larger icon via wrapper scale */}
              <span style={{ display: 'block', transform: 'scale(1.1)', transformOrigin: 'center' }}>
                {icon}
              </span>
            </span>
            <span style={{
              fontSize: '9px',
              fontWeight: active ? 700 : 400,
              letterSpacing: '0.3px',
              fontFamily: 'Space Grotesk, sans-serif',
              position: 'relative', zIndex: 1,
            }}>
              {label}
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
