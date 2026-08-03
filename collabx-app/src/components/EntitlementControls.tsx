'use client'

import { useRef, useState } from 'react'
import { authenticatedPost } from '@/lib/authenticatedApi'
import { goExternal } from '@/lib/externalRedirect'
import { supabase } from '@/lib/supabase'
import type { EntitlementSummary } from '@/hooks/useEntitlements'

type Mode = 'superlikes' | 'boosts' | null
type Props = { summary: EntitlementSummary; mode: Mode; setMode: (mode: Mode) => void; reload: () => Promise<unknown>; returnPath: '/discover' | '/feed' | '/me/dashboard'; dark?: boolean; onMessage?: (message: string) => void }

const SUPERLIKES = [
  { code: 'superlikes_4', label: '4 Superlikes', price: '$1.99' },
  { code: 'superlikes_10', label: '10 Superlikes', price: '$5.00' },
  { code: 'superlikes_25', label: '25 Superlikes', price: '$10.00' },
]
const BOOSTS = [
  { code: 'boost_30_1', label: '1 × 30 minutes', price: '$1.99' },
  { code: 'boost_60_2', label: '2 × 1 hour', price: '$5.00' },
  { code: 'boost_120_5', label: '5 × 2 hours', price: '$15.00' },
]

export default function EntitlementControls({ summary, mode, setMode, reload, returnPath, dark, onMessage }: Props) {
  const [busy, setBusy] = useState<string | null>(null)
  const dragStartY = useRef<number | null>(null)
  const [dragY, setDragY] = useState(0)
  const color = dark ? '#fff' : 'var(--text)'
  const surface = dark ? 'rgba(8,6,12,0.96)' : 'var(--bg)'
  const finishDrag = () => {
    if (dragStartY.current === null) return
    dragStartY.current = null
    if (dragY > 80) setMode(null)
    setDragY(0)
  }

  const checkout = async (code: string) => {
    if (busy) return
    setBusy(code)
    try {
      const response = await authenticatedPost('/api/checkout/products', { productCode: code, returnPath })
      const body = await response.json()
      if (body.url) goExternal(body.url)
      else onMessage?.(body.error ?? 'Checkout failed')
    } catch { onMessage?.('Checkout failed') }
    finally { setBusy(null) }
  }

  const activate = async (minutes: number) => {
    if (busy || summary.active_boost) return
    setBusy(`activate-${minutes}`)
    const { error } = await (supabase as any).rpc('activate_profile_boost', { p_duration_minutes: minutes })
    if (error) onMessage?.(String(error.message).toLowerCase().includes('active') ? 'A boost is already active' : 'Could not activate boost')
    else { onMessage?.('Boost activated'); await reload() }
    setBusy(null)
  }

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <button onClick={() => setMode('superlikes')} aria-label="Superlikes" style={{ display: 'flex', alignItems: 'center', gap: '4px', border: 'none', borderRadius: '999px', padding: '5px 8px', background: dark ? 'rgba(0,0,0,0.35)' : 'var(--card)', color: '#EAB308', cursor: 'pointer', fontWeight: 700, fontSize: '11px' }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.4 6.3-.9L12 2.8Z"/></svg>{summary.superlikes}
        </button>
        <button onClick={() => setMode('boosts')} aria-label="Boosts" style={{ display: 'flex', alignItems: 'center', gap: '4px', border: 'none', borderRadius: '999px', padding: '5px 8px', background: dark ? 'rgba(0,0,0,0.35)' : 'var(--card)', color: '#A855F7', cursor: 'pointer', fontWeight: 700, fontSize: '11px' }}>
          <svg width="14" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M13.4 2 4.8 13h6.1L10.6 22 19.2 11h-6.1L13.4 2Z"/></svg>{summary.boosts}
        </button>
      </div>
      {mode && (
        <div onClick={() => setMode(null)} style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(0,0,0,0.58)', display: 'flex', alignItems: 'flex-end', paddingBottom: 'var(--bottom-nav-h)' }}>
          <div onClick={event => event.stopPropagation()} style={{ width: '100%', maxHeight: 'calc(82dvh - var(--bottom-nav-h))', overflowY: 'auto', background: surface, color, borderRadius: '22px 22px 0 0', padding: '10px 18px 24px', boxShadow: '0 -12px 40px rgba(0,0,0,0.35)', transform: `translateY(${dragY}px)`, transition: dragStartY.current === null ? 'transform 180ms ease' : 'none' }}>
            <div
              onPointerDown={event => { dragStartY.current = event.clientY; event.currentTarget.setPointerCapture(event.pointerId) }}
              onPointerMove={event => { if (dragStartY.current !== null) setDragY(Math.max(0, event.clientY - dragStartY.current)) }}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
              style={{ width: '100%', padding: '2px 0 12px', touchAction: 'none', cursor: 'grab' }}
            ><div style={{ width: '38px', height: '4px', borderRadius: '99px', background: 'var(--border)', margin: '0 auto' }} /></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}><h2 style={{ margin: 0, fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 400, fontSize: '21px' }}>{mode === 'superlikes' ? 'Superlikes' : 'Boost arsenal'}</h2><button onClick={() => setMode(null)} style={{ border: 'none', background: 'none', color, fontSize: '24px', cursor: 'pointer' }}>×</button></div>
            {mode === 'boosts' && summary.active_boost && <div style={{ padding: '12px', marginBottom: '12px', borderRadius: '12px', background: 'rgba(168,85,247,0.14)', color: '#C084FC', fontSize: '13px' }}>Boost active until {new Date(summary.active_boost.ends_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>}
            {mode === 'boosts' && summary.boost_arsenal.map(item => <button key={item.minutes} onClick={() => activate(item.minutes)} disabled={Boolean(busy || summary.active_boost || item.quantity<1)} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: '13px', marginBottom: '8px', borderRadius: '12px', border: '1px solid rgba(168,85,247,0.28)', background: 'transparent', color, cursor: busy ? 'wait' : 'pointer', opacity: summary.active_boost || item.quantity<1 ? 0.5 : 1 }}><span>{item.minutes} minute boost</span><strong>× {item.quantity}</strong></button>)}
            <p style={{ margin: '18px 0 8px', fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.7px' }}>{mode === 'superlikes' ? 'Buy more' : 'Add boosts'}</p>
            {(mode === 'superlikes' ? SUPERLIKES : BOOSTS).map(item => <button key={item.code} onClick={() => checkout(item.code)} disabled={Boolean(busy)} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: '13px', marginBottom: '8px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--card)', color, cursor: busy ? 'wait' : 'pointer', opacity: busy && busy!==item.code ? .55 : 1 }}><span>{item.label}</span><strong>{busy===item.code ? 'Redirecting…' : item.price}</strong></button>)}
            {summary.gold_active && summary.gold_active_until && <p style={{ margin: '14px 0 0', fontSize: '12px', color: '#D4A72C', textAlign: 'center' }}>Gold active through {new Date(summary.gold_active_until).toLocaleDateString()}</p>}
            <button onClick={() => checkout('gold_30d')} disabled={Boolean(busy)} style={{ width: '100%', padding: '14px', marginTop: '10px', border: '1px solid #FFE083', borderRadius: '12px', background: 'linear-gradient(135deg, #FFE16A 0%, #F5C518 48%, #E6A817 100%)', boxShadow: '0 5px 18px rgba(245,197,24,0.28)', color: '#211600', fontWeight: 800, cursor: busy ? 'wait' : 'pointer' }}>{summary.gold_active ? 'Extend Gold 30 days · $7.99' : 'Gold · 15 weekly Superlikes + 5 weekly Boosts · $7.99'}</button>
          </div>
        </div>
      )}
    </>
  )
}
