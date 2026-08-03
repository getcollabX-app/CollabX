'use client'

import { useState, useEffect } from 'react'
import { useSheetDrag } from '@/hooks/useSheetDrag'

export default function PWAPrompt() {
  const [show, setShow] = useState(false)
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)
  const [isIOS, setIsIOS] = useState(false)
  const [showIOSSheet, setShowIOSSheet] = useState(false)
  const iosSheetDrag = useSheetDrag(() => setShowIOSSheet(false))

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.matchMedia('(display-mode: standalone)').matches) return
    if (localStorage.getItem('pwa_dismissed')) return

    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
    setIsIOS(ios)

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

  const handleGetApp = async () => {
    if (isIOS) {
      setShowIOSSheet(true)
      return
    }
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
    setShowIOSSheet(false)
  }

  if (!show) return null

  return (
    <>
      {/* Main prompt banner */}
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
              fontFamily: 'Inter, sans-serif', margin: 0, lineHeight: 1.55,
            }}>
              Get the full CollabX experience
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={handleDismiss}
            style={{
              flex: 1, padding: '10px', borderRadius: '10px',
              border: '1px solid var(--border)', background: 'transparent',
              color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif',
              fontSize: '13px', cursor: 'pointer',
            }}
          >
            Maybe later
          </button>
          <button
            onClick={handleGetApp}
            style={{
              flex: 1, padding: '10px', borderRadius: '10px', border: 'none',
              background: 'var(--teal)', color: '#fff',
              fontFamily: 'Inter, sans-serif', fontWeight: 500,
              fontSize: '13px', cursor: 'pointer',
            }}
          >
            Get App
          </button>
        </div>
      </div>

      {/* iOS instructions sheet */}
      {showIOSSheet && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 500,
            background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 'var(--bottom-nav-h)',
          }}
          onClick={() => setShowIOSSheet(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: '480px',
              background: 'var(--card)', borderRadius: '20px 20px 0 0',
              border: '1px solid var(--border)', borderBottom: 'none',
              padding: '8px 24px 24px',
              animation: 'fadeUp 0.3s ease',
              ...iosSheetDrag.sheetStyle,
            }}
          >
            <div {...iosSheetDrag.handleProps} style={{ touchAction: 'none', padding: '4px 0 16px', cursor: 'grab' }}><div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto' }} /></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <span style={{
                fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                fontSize: '20px', color: 'var(--text)',
              }}>
                Add to Home Screen
              </span>
              <button
                onClick={() => setShowIOSSheet(false)}
                style={{ background: 'none', border: 'none', fontSize: '22px', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, lineHeight: 1 }}
              >
                ×
              </button>
            </div>

            {/* Step 1 */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', marginBottom: '20px' }}>
              <div style={{
                width: '32px', height: '32px', borderRadius: '50%',
                background: 'var(--teal)', color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '14px', fontWeight: 600, flexShrink: 0,
                fontFamily: 'Inter, sans-serif',
              }}>1</div>
              <div>
                <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500, marginBottom: '6px' }}>
                  Tap the Share button
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
                    <polyline points="16 6 12 2 8 6"/>
                    <line x1="12" y1="2" x2="12" y2="15"/>
                  </svg>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
                    at the bottom of Safari
                  </span>
                </div>
              </div>
            </div>

            {/* Step 2 */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', marginBottom: '28px' }}>
              <div style={{
                width: '32px', height: '32px', borderRadius: '50%',
                background: 'var(--teal)', color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '14px', fontWeight: 600, flexShrink: 0,
                fontFamily: 'Inter, sans-serif',
              }}>2</div>
              <div>
                <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Inter, sans-serif', fontWeight: 500, marginBottom: '6px' }}>
                  Tap "Add to Home Screen"
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round">
                    <rect x="3" y="3" width="18" height="18" rx="3"/>
                    <line x1="12" y1="8" x2="12" y2="16"/>
                    <line x1="8" y1="12" x2="16" y2="12"/>
                  </svg>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif' }}>
                    scroll down in the share menu
                  </span>
                </div>
              </div>
            </div>

            <button
              onClick={handleDismiss}
              style={{
                width: '100%', padding: '13px', borderRadius: '12px', border: 'none',
                background: 'var(--teal)', color: '#fff',
                fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  )
}
