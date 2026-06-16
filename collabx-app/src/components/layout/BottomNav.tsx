'use client'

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

const CalendarIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2"/>
    <line x1="16" y1="2" x2="16" y2="6"/>
    <line x1="8" y1="2" x2="8" y2="6"/>
    <line x1="3" y1="10" x2="21" y2="10"/>
  </svg>
)

const UsersIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
    <circle cx="9" cy="7" r="4"/>
    <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
    <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
  </svg>
)

const UserIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
    <circle cx="12" cy="7" r="4"/>
  </svg>
)

const NAV_ITEMS = [
  { href: '/discover', label: 'Discover', icon: <CompassIcon /> },
  { href: '/bookings', label: 'Bookings', icon: <CalendarIcon /> },
  { href: '/roster',   label: 'Roster',   icon: <UsersIcon /> },
  { href: '/profile',  label: 'Me',       icon: <UserIcon /> },
]

export default function BottomNav() {
  const { user } = useAuth()
  const pathname = usePathname()

  if (!user) return null

  return (
    <nav
      className="bottom-nav"
      style={{
        position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 100,
        height: '60px',
        background: 'var(--bg)',
        borderTop: '1px solid var(--border)',
        display: 'flex', alignItems: 'stretch',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {NAV_ITEMS.map(({ href, label, icon }) => {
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
              color: active ? 'var(--teal)' : 'var(--text)',
              opacity: active ? 1 : 0.45,
              transition: 'color .15s, opacity .15s',
              textDecoration: 'none',
            }}
          >
            {icon}
            <span style={{
              fontSize: '10px',
              fontWeight: active ? 500 : 400,
              fontFamily: 'Space Grotesk, sans-serif',
              letterSpacing: '0.2px',
            }}>
              {label}
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
