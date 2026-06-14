'use client'

import { useState, useEffect } from 'react'

export default function PWAPrompt() {
  const [show, setShow] = useState(false)
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.matchMedia('(display-mode: standalone)').matches) return
    if (localStorage.getItem('pwa_dismissed')) return

    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)

    const timer = setTimeout(() => {
      if (!localStorage.getItem('pwa_dismissed')) setShow(true)
    }, 30000)

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      clearTimeout(timer)
    }
  }, [])

  const handleAdd = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') {
        localStorage.setItem('pwa_dismissed', '1')
        setShow(false)
      }
      setDeferredPrompt(null)
    }
  }

  const handleDismiss = () => {
    localStorage.setItem('pwa_dismissed', '1')
    setShow(false)
  }

  if (!show) return null

  return (
    <div style={{
      position: 'fixed', bottom: '76px', left: '12px', right: '12px', zIndex: 400,
      background: 'var(--card)', border: '1px solid var(--border)',
      borderRadius: '16px', padding: '16px',
      boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
      animation: 'fadeUp 0.35s ease',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' }}>
        <img
          src="/icon-192.png"
          alt=""
          style={{ width: '40px', height: '40px', borderRadius: '10px', flexShrink: 0 }}
        />
        <div>
          <div style={{
            fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
            fontSize: '16px', color: 'var(--text)', marginBottom: '4px',
          }}>
            CollabX
          </div>
          <p style={{
            fontSize: '12px', color: 'var(--text-muted)',
            fontFamily: 'Space Grotesk, sans-serif', margin: 0, lineHeight: 1.55,
          }}>
            Add CollabX to your home screen for the full experience
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          onClick={handleDismiss}
          style={{
            flex: 1, padding: '10px', borderRadius: '10px',
            border: '1px solid var(--border)', background: 'transparent',
            color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif',
            fontSize: '13px', cursor: 'pointer',
          }}
        >
          Maybe later
        </button>
        <button
          onClick={handleAdd}
          style={{
            flex: 1, padding: '10px', borderRadius: '10px', border: 'none',
            background: 'var(--teal)', color: '#fff',
            fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500,
            fontSize: '13px', cursor: 'pointer',
          }}
        >
          Add to Home Screen
        </button>
      </div>
    </div>
  )
}
