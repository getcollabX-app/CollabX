'use client'

import { useState, useEffect } from 'react'

export default function UpdateBanner() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'SW_UPDATED') setShow(true)
    }
    const onControllerChange = () => setShow(true)

    navigator.serviceWorker.addEventListener('message', onMessage)
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)

    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage)
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
    }
  }, [])

  if (!show) return null

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 500,
      paddingLeft: '14px', paddingRight: '16px', paddingTop: '10px', paddingBottom: '10px',
      borderLeft: '3px solid var(--teal)',
      background: 'rgba(13,148,136,0.07)',
      backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
    }}>
      <p style={{
        fontSize: '13px', color: 'var(--text)',
        fontFamily: 'Space Grotesk, sans-serif', margin: 0,
      }}>
        CollabX has been updated
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: '6px 14px', borderRadius: '8px', border: 'none',
            background: 'var(--teal)', color: '#fff',
            fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500,
            fontSize: '12px', cursor: 'pointer',
          }}
        >
          Refresh
        </button>
        <button
          onClick={() => setShow(false)}
          style={{
            background: 'none', border: 'none', color: 'var(--text-muted)',
            cursor: 'pointer', fontSize: '18px', padding: 0, lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>
    </div>
  )
}
