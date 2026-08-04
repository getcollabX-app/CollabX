'use client'

import { useEffect, useState } from 'react'
import { useSheetDrag } from '@/hooks/useSheetDrag'

// Persistent "Get the App" affordance, visible only when running in a normal
// browser tab (not already installed). Distinct from PWAInstallPrompt, which is
// a timed auto-popup banner — this is a standing button someone can tap whenever
// they notice it, not something that appears once and gets dismissed forever.
export default function GetAppButton() {
  const [visible, setVisible] = useState(false)
  const [platform, setPlatform] = useState<'ios' | 'android' | 'other'>('other')
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)
  const [showModal, setShowModal] = useState(false)
  const sheetDrag = useSheetDrag(() => setShowModal(false))

  useEffect(() => {
    if (typeof window === 'undefined') return
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true
    if (isStandalone) return

    const ua = navigator.userAgent
    if (/iphone|ipad|ipod/i.test(ua)) setPlatform('ios')
    else if (/android/i.test(ua)) setPlatform('android')

    setVisible(true)

    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  const handleTap = async () => {
    if (platform === 'android' && deferredPrompt) {
      deferredPrompt.prompt()
      await deferredPrompt.userChoice
      setDeferredPrompt(null)
      return
    }
    setShowModal(true)
  }

  if (!visible) return null

  return (
    <>
      <button
        onClick={handleTap}
        style={{
          position: 'fixed',
          // Clear of PWAInstallPrompt's auto-popup banner, which spans the full
          // width just above the nav (left:16/right:16) for its first ~30s —
          // sitting this far above it avoids the two visually colliding.
          bottom: 'calc(var(--bottom-nav-h) + 150px)',
          right: '14px',
          zIndex: 350,
          display: 'flex', alignItems: 'center', gap: '7px',
          padding: '10px 16px',
          borderRadius: '999px',
          border: '1px solid rgba(155,111,232,0.4)',
          background: 'var(--card)',
          color: 'var(--text)',
          fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 500,
          cursor: 'pointer',
          boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
        }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9B6FE8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>
        </svg>
        Get the App
      </button>

      {showModal && (
        <div
          onClick={() => setShowModal(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: '480px',
              background: 'var(--card)', borderRadius: '20px 20px 0 0',
              border: '1px solid var(--border)', borderBottom: 'none',
              padding: '8px 24px calc(24px + env(safe-area-inset-bottom))',
              ...sheetDrag.sheetStyle,
            }}
          >
            <div {...sheetDrag.handleProps} style={{ touchAction: 'none', padding: '4px 0 16px', cursor: 'grab' }}>
              <div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto' }} />
            </div>

            <div style={{ textAlign: 'center', marginBottom: '22px' }}>
              <img src="/icon-192.png" alt="" style={{ width: '48px', height: '48px', borderRadius: '12px', marginBottom: '12px' }} />
              <p style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '19px', color: 'var(--text)', margin: '0 0 8px' }}>
                Get the CollabX app
              </p>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', lineHeight: 1.5, margin: 0 }}>
                We're an 18+ platform, so Apple won't list us in the App Store 🔞 — but you can still add the real app to your home screen in 2 taps.
              </p>
            </div>

            {platform === 'ios' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px', background: 'var(--bg)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                  <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: 'var(--teal)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', fontWeight: 600, flexShrink: 0, fontFamily: 'Inter, sans-serif' }}>1</div>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>
                  </svg>
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>Tap <strong>Share</strong> in Safari's toolbar</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px', background: 'var(--bg)', borderRadius: '12px', border: '1px solid var(--border)' }}>
                  <div style={{ width: '30px', height: '30px', borderRadius: '50%', background: 'var(--teal)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', fontWeight: 600, flexShrink: 0, fontFamily: 'Inter, sans-serif' }}>2</div>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                    <rect x="3" y="3" width="18" height="18" rx="4"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>
                  </svg>
                  <span style={{ fontSize: '13px', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>Scroll down and tap <strong>Add to Home Screen</strong></span>
                </div>
              </div>
            ) : platform === 'android' ? (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textAlign: 'center', margin: '0 0 20px' }}>
                Open the browser menu and tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>).
              </p>
            ) : (
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', textAlign: 'center', margin: '0 0 20px' }}>
                Open this site on your phone to install it — look for <strong>Add to Home Screen</strong> or <strong>Install app</strong> in your browser's menu.
              </p>
            )}

            <button
              onClick={() => setShowModal(false)}
              style={{ width: '100%', padding: '13px', borderRadius: '12px', border: 'none', background: 'var(--teal)', color: '#fff', fontFamily: 'Inter, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  )
}
