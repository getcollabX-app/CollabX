'use client'
import { useEffect, useState } from 'react'

export default function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)
  const [platform, setPlatform] = useState<'ios' | 'android' | null>(null)
  const [showBanner, setShowBanner] = useState(false)
  const [showOverlay, setShowOverlay] = useState(false)
  const [iosStep, setIosStep] = useState<1 | 2>(1)

  useEffect(() => {
    if (localStorage.getItem('pwa-prompt-dismissed')) return

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true
    if (isStandalone) return

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)
    if (isIos) {
      setPlatform('ios')
      setTimeout(() => setShowBanner(true), 3000)
      return
    }

    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e)
      setPlatform('android')
      setShowBanner(true)
    }
    window.addEventListener('beforeinstallprompt', handler as any)
    return () => window.removeEventListener('beforeinstallprompt', handler as any)
  }, [])

  const dismiss = () => {
    localStorage.setItem('pwa-prompt-dismissed', '1')
    setShowBanner(false)
    setShowOverlay(false)
  }

  const handleBannerTap = async () => {
    if (platform === 'android' && deferredPrompt) {
      deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') dismiss()
      else setDeferredPrompt(null)
    } else if (platform === 'ios') {
      setIosStep(1)
      setShowOverlay(true)
    }
  }

  if (!showBanner) return null

  return (
    <>
      {/* Small persistent banner */}
      {!showOverlay && (
        <div style={{
          position: 'fixed',
          bottom: 'calc(var(--bottom-nav-h) + 10px)',
          left: '16px', right: '16px',
          zIndex: 999,
          background: 'var(--card)',
          border: '1px solid rgba(155,92,246,0.4)',
          borderRadius: '12px',
          padding: '10px 14px',
          display: 'flex', alignItems: 'center', gap: '10px',
          boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
          cursor: 'pointer',
        }}
          onClick={handleBannerTap}
        >
          <img src="/icon-192.png" alt="" style={{ width: '30px', height: '30px', borderRadius: '7px', flexShrink: 0 }} />
          <span style={{ flex: 1, fontSize: '13px', fontWeight: 500, color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>
            Works best as an app — get it in 3 seconds
          </span>
          <button
            onClick={e => { e.stopPropagation(); dismiss() }}
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '0 2px', flexShrink: 0, lineHeight: 1 }}
          >×</button>
        </div>
      )}

      {/* iOS step overlay */}
      {showOverlay && platform === 'ios' && (
        <>
          <div onClick={() => setShowOverlay(false)} style={{ position: 'fixed', inset: 0, zIndex: 998 }} />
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
      )}
    </>
  )
}
