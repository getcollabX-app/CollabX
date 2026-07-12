'use client'

interface VerifiedBadgeProps {
  size?: number
}

export default function VerifiedBadge({ size = 18 }: VerifiedBadgeProps) {
  const r = Math.round(size * 0.278)
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: '#8B0045',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flexShrink: 0,
    }}>
      <svg width={r * 2} height={Math.round(r * 1.56)} viewBox="0 0 9 7" fill="none">
        <path d="M1 3.5L3.5 6L8 1" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </div>
  )
}
