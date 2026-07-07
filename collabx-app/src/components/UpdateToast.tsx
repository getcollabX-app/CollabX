'use client'

import { useState, useEffect } from 'react'

export default function UpdateToast() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const handler = () => setVisible(true)
    window.addEventListener('sw-update-available', handler)
    return () => window.removeEventListener('sw-update-available', handler)
  }, [])

  if (!visible) return null

  const handleRefresh = () => {
    navigator.serviceWorker.getRegistration().then(reg => {
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' })
      } else {
        window.location.reload()
      }
    }).catch(() => window.location.reload())
  }

  return (
    <div style={{
      position: 'fixed',
      bottom: 'calc(70px + env(safe-area-inset-bottom))',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: 9999,
      background: 'var(--card)',
      border: '1px solid #9B6FE8',
      borderRadius: '12px',
      padding: '10px 14px',
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      boxShadow: '0 4px 24px rgba(0,0,0,0.25)',
      whiteSpace: 'nowrap',
    }}>
      <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>
        Update available
      </span>
      <button
        onClick={handleRefresh}
        style={{
          padding: '5px 12px',
          borderRadius: '8px',
          border: 'none',
          background: '#9B6FE8',
          color: '#fff',
          fontSize: '12px',
          fontWeight: 500,
          cursor: 'pointer',
          fontFamily: 'Space Grotesk, sans-serif',
        }}
      >
        Refresh
      </button>
    </div>
  )
}
