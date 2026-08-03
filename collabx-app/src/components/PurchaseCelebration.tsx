'use client'

export type ConfirmedPurchase = { type: string; quantity: number | null; productCode: string | null }

export default function PurchaseCelebration({ purchase, onClose }: { purchase: ConfirmedPurchase | null; onClose: () => void }) {
  if (!purchase) return null
  const gold = purchase.type === 'gold'
  const title = gold ? 'Welcome to Gold' : purchase.type === 'boosts' ? 'Boosts added' : 'Superlikes added'
  const detail = gold
    ? 'Your next 30 days of Gold are active.'
    : `${purchase.quantity ?? 0} ${purchase.type === 'boosts' ? 'Boosts' : 'Superlikes'} are ready to use.`
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: gold ? 'radial-gradient(circle at 50% 30%, #7A5710 0%, #211707 42%, rgba(0,0,0,.96) 100%)' : 'rgba(0,0,0,.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div onClick={event => event.stopPropagation()} style={{ width: '100%', maxWidth: '360px', borderRadius: '24px', padding: '28px 22px', textAlign: 'center', background: gold ? 'linear-gradient(145deg,#FFF0A8,#E2B83E 48%,#A87509)' : 'var(--card)', color: gold ? '#251703' : 'var(--text)', boxShadow: gold ? '0 0 55px rgba(255,204,72,.48)' : '0 18px 50px rgba(0,0,0,.4)' }}>
        <div style={{ width: '68px', height: '68px', margin: '0 auto 16px', borderRadius: '50%', background: gold ? 'rgba(255,255,255,.45)' : 'rgba(155,92,246,.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '34px' }}>{gold ? '★' : purchase.type === 'boosts' ? 'ϟ' : '★'}</div>
        <h2 style={{ margin: '0 0 8px', fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 400, fontSize: '28px' }}>{title}</h2>
        <p style={{ margin: '0 0 18px', fontFamily: 'Inter, sans-serif', fontSize: '14px', lineHeight: 1.5, opacity: .8 }}>{detail}</p>
        {gold && <div style={{ textAlign: 'left', padding: '14px', borderRadius: '14px', background: 'rgba(255,255,255,.28)', fontFamily: 'Inter, sans-serif', fontSize: '13px', lineHeight: 1.9 }}><div>✓ 15 Superlikes every week</div><div>✓ 5 thirty-minute Boosts every week</div><div>✓ Travel location controls</div><div>✓ See incoming Like identities</div></div>}
        <button onClick={onClose} style={{ width: '100%', marginTop: '20px', padding: '13px', border: 'none', borderRadius: '12px', background: gold ? '#2B1B03' : 'var(--teal)', color: '#fff', fontFamily: 'Inter, sans-serif', fontWeight: 700, cursor: 'pointer' }}>Start exploring</button>
      </div>
    </div>
  )
}
