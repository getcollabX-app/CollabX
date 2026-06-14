'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'

export default function Navbar() {
  const { user, profile, signOut } = useAuth()
  const router = useRouter()
  const [theme, setTheme] = useState('dark')

  const handleSignOut = async () => {
    await signOut()
    router.push('/')
  }

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark')
  }

  return (
    <nav style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
      height: '58px', display: 'flex', alignItems: 'center',
      justifyContent: 'space-between', padding: '0 24px',
      background: 'rgba(10,9,8,0.92)', backdropFilter: 'blur(16px)',
      borderBottom: '1px solid #2A2318',
    }}>
      {/* Logo */}
      <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
        <div style={{
          width: '28px', height: '28px', borderRadius: '7px',
          background: 'linear-gradient(135deg,#9A6E3F,#B8895A)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: 'Cormorant Garamond, serif', fontWeight: 700,
          fontSize: '13px', color: '#fff',
        }}>CX</div>
        <span style={{
          fontFamily: 'Cormorant Garamond, serif', fontWeight: 600,
          fontSize: '18px', color: '#F2EDE6',
        }}>Collab<span style={{ color: '#B8895A' }}>X</span></span>
      </Link>

      {/* Nav links - logged in only */}
      {user && (
        <div style={{ display: 'flex', gap: '2px' }}>
          {[
            { href: '/discover', label: 'Discover' },
            { href: '/live', label: 'Live' },
            { href: '/messages', label: 'Messages' },
            { href: '/bookings', label: 'Bookings' },
            { href: '/dashboard', label: 'Dashboard' },
          ].map(({ href, label }) => (
            <Link key={href} href={href} style={{
              padding: '6px 13px', borderRadius: '7px', fontSize: '13px',
              fontWeight: 500, color: '#857D73', transition: 'all .2s',
            }}
            onMouseEnter={e => {
              (e.target as HTMLElement).style.background = '#1E1915'
              ;(e.target as HTMLElement).style.color = '#F2EDE6'
            }}
            onMouseLeave={e => {
              (e.target as HTMLElement).style.background = 'transparent'
              ;(e.target as HTMLElement).style.color = '#857D73'
            }}>
              {label}
            </Link>
          ))}
        </div>
      )}

      {/* Right side */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {user ? (
          <>
            {/* Online indicator */}
            <span style={{
              fontSize: '11px', color: '#524C44',
              display: 'flex', alignItems: 'center', gap: '5px',
            }}>
              <span style={{
                width: '6px', height: '6px', borderRadius: '50%',
                background: '#4D9E78', display: 'inline-block', flexShrink: 0,
              }} />
              2,400+ online
            </span>

            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              style={{
                width: '34px', height: '34px', borderRadius: '8px',
                border: '1px solid #3A3025', background: '#1E1915',
                cursor: 'pointer', fontSize: '15px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#857D73',
              }}
            >
              {theme === 'dark' ? '🌙' : '☀️'}
            </button>

            {/* Notification bell */}
            <button style={{
              width: '34px', height: '34px', borderRadius: '8px',
              border: '1px solid #3A3025', background: '#1E1915',
              cursor: 'pointer', fontSize: '15px', position: 'relative',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#857D73',
            }}>
              🔔
              <span style={{
                position: 'absolute', top: '5px', right: '5px',
                width: '7px', height: '7px',
                background: '#B8895A', borderRadius: '50%',
                border: '1.5px solid #0A0908',
              }} />
            </button>

            {/* Avatar */}
            <Link href="/profile" style={{
              width: '32px', height: '32px', borderRadius: '50%',
              background: 'linear-gradient(135deg,#9A6E3F,#B8895A)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '13px', fontWeight: 700, color: '#fff',
              border: '2px solid #B8895A',
            }}>
              {profile?.display_name?.[0]?.toUpperCase() ?? 'U'}
            </Link>

            <button onClick={handleSignOut} style={{
              padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
              fontWeight: 600, cursor: 'pointer', border: '1px solid #3A3025',
              background: 'transparent', color: '#857D73',
            }}>
              Sign out
            </button>
          </>
        ) : (
          <>
            <Link href="/signin" style={{
              padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
              fontWeight: 600, border: '1px solid #3A3025',
              background: 'transparent', color: '#857D73',
            }}>
              Sign in
            </Link>
            <Link href="/signup" style={{
              padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
              fontWeight: 600, background: 'linear-gradient(135deg,#9A6E3F,#B8895A)',
              color: '#fff', border: 'none',
            }}>
              Join Free
            </Link>
          </>
        )}
      </div>
    </nav>
  )
}