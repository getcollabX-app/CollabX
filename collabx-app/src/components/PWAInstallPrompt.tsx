'use client'
import { useEffect, useState } from 'react'

export default function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)
  const [showAndroid, setShowAndroid] = useState(false)
  const [showIos, setShowIos] = useState(false)
  const [iosStep, setIosStep] = useState<1 | 2>(1)

  useEffect(() => {
    const dismissed = localStorage.getItem('pwa-prompt-dismissed')
    if (dismissed) return

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true

    if (isStandalone) return

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)
    if (isIos) {
      setTimeout(() => setShowIos(true), 3000)
      return
    }

    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e)
      setShowAndroid(true)
    }
    window.addEventListener('beforeinstallprompt', handler as any)
    return () => window.removeEventListener('beforeinstallprompt', handler as any)
  }, [])

  const dismiss = () => {
    localStorage.setItem('pwa-prompt-dismissed', '1')
    setShowAndroid(false)
    setShowIos(false)
  }

  const handleInstall = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') setShowAndroid(false)
    setDeferredPrompt(null)
  }

  if (showIos) return (
    <>
      <div onClick={dismiss} style={{ position: 'fixed', inset: 0, zIndex: 998 }} />
      <div style={{
        position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 12px)',
        left: '16px', right: '16px', zIndex: 999,
        background: 'var(--card)', border: '1px solid rgba(155,92,246,0.4)',
        borderRadius: '16px', padding: '16px',
        boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <img src="/icon-192.png" alt="CollabX" style={{ width: '36px', height: '36px', borderRadius: '9px', flexShrink: 0 }} />
            <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>
              Works best as an app — get it in 3 seconds
            </span>
          </div>
          <button onClick={dismiss} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '4px', flexShrink: 0 }}>×</button>
        </div>

        {iosStep === 1 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              flex: 1, padding: '12px', background: 'var(--bg)', borderRadius: '10px',
              border: '1px solid var(--border)', textAlign: 'center',
            }}>
              <div style={{ fontSize: '22px', marginBottom: '4px' }}>□↑</div>
              <div style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
                Tap Share
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>
                at the bottom of Safari
              </div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
              <polyline points="9 18 15 12 9 6"/>
            </svg>
            <button
              onClick={() => setIosStep(2)}
              style={{
                flex: 1, padding: '12px', background: 'var(--bg)', borderRadius: '10px',
                border: '1px solid rgba(155,92,246,0.3)', textAlign: 'center',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: '22px', marginBottom: '4px' }}>⊞</div>
              <div style={{ fontSize: '12px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
                Add to Home Screen
              </div>
              <div style={{ fontSize: '11px', color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>
                tap to confirm →
              </div>
            </button>
          </div>
        ) : (
          <div style={{
            padding: '14px', background: 'var(--bg)', borderRadius: '10px',
            border: '1px solid rgba(155,92,246,0.3)', textAlign: 'center',
          }}>
            <div style={{ fontSize: '20px', marginBottom: '6px' }}>✓</div>
            <div style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500 }}>
              Tap <strong>Add</strong> in the top-right of Safari to install
            </div>
            <button onClick={dismiss} style={{
              marginTop: '10px', padding: '8px 20px', borderRadius: '8px',
              border: 'none', background: 'var(--teal)', color: '#fff',
              fontSize: '13px', fontWeight: 500, cursor: 'pointer',
              fontFamily: 'Space Grotesk, sans-serif',
            }}>Done</button>
          </div>
        )}
      </div>
    </>
  )

  if (!showAndroid) return null

  return (
    <div style={{
      position: 'fixed', bottom: 'calc(var(--bottom-nav-h) + 12px)', left: '16px', right: '16px',
      background: 'var(--card)', border: '1px solid rgba(155,92,246,0.4)',
      borderRadius: '16px', padding: '16px', zIndex: 999,
      display: 'flex', alignItems: 'center', gap: '12px',
      boxShadow: '0 8px 32px rgba(0,0,0,0.4)'
    }}>
      <img src="/icon-192.png" alt="CollabX" style={{ width: '48px', height: '48px', borderRadius: '12px', flexShrink: 0 }} />
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>
          Add CollabX to Home Screen
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '2px' }}>
          Get the full app experience
        </div>
      </div>
      <button onClick={dismiss} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '4px', flexShrink: 0 }}>×</button>
      <button onClick={handleInstall} style={{ background: 'var(--teal)', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 14px', fontSize: '13px', fontWeight: 500, cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap', flexShrink: 0 }}>
        Install
      </button>
    </div>
  )
}
