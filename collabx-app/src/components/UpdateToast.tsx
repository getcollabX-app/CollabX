'use client'

import { useState, useEffect, useRef } from 'react'

export default function UpdateToast() {
  const [visible, setVisible] = useState(false)
  const [activating, setActivating] = useState(false)
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null)

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ registration?: ServiceWorkerRegistration }>).detail
      if (detail?.registration) registrationRef.current = detail.registration
      setVisible(true)
    }
    window.addEventListener('sw-update-available', handler)

    const onControllerChange = () => {
      if (sessionStorage.getItem('cx_sw_activation_requested') !== '1') return
      sessionStorage.removeItem('cx_sw_activation_requested')
      window.location.reload()
    }
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange)

    return () => {
      window.removeEventListener('sw-update-available', handler)
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange)
    }
  }, [])

  if (!visible) return null

  const handleRefresh = async () => {
    if (activating) return
    if ((window as Window & { __collabxUploading?: boolean }).__collabxUploading) return
    setActivating(true)
    try {
      const reg = registrationRef.current ?? await navigator.serviceWorker.getRegistration()
      if (reg?.waiting) {
        sessionStorage.setItem('cx_sw_activation_requested', '1')
        reg.waiting.postMessage({ type: 'COLLABX_ACTIVATE_UPDATE' })
      } else {
        window.location.reload()
      }
    } catch {
      setActivating(false)
    }
  }

  return (
    <div style={{
      position: 'fixed',
      bottom: 'calc(var(--bottom-nav-h) + 10px)',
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
      <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Nunito Sans, sans-serif' }}>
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
          fontFamily: 'Nunito Sans, sans-serif',
        }}
      >
        {activating ? 'Updating…' : 'Refresh'}
      </button>
    </div>
  )
}
