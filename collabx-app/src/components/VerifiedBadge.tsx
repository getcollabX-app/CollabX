'use client'

interface VerifiedBadgeProps {
  size?: number
}

export default function VerifiedBadge({ size = 22 }: VerifiedBadgeProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-label="Verified" style={{ flexShrink: 0 }}>
      {/* 12-point scalloped star badge — gold #f5c518 */}
      <path
        fill="#f5c518"
        d="M12 2.25c1.1 0 1.83 1.18 2.88 1.53 1.08.35 2.34-.22 3.22.42.89.65.74 2.01 1.39 2.9.64.88 2 1.16 2.34 2.2.33 1.01-.6 2.04-.6 3.2s.93 2.19.6 3.2c-.34 1.04-1.7 1.32-2.34 2.2-.65.89-.5 2.25-1.39 2.9-.88.64-2.14.07-3.22.42-1.05.35-1.78 1.53-2.88 1.53s-1.83-1.18-2.88-1.53c-1.08-.35-2.34.22-3.22-.42-.89-.65-.74-2.01-1.39-2.9-.64-.88-2-1.16-2.34-2.2-.33-1.01.6-2.04.6-3.2s-.93-2.19-.6-3.2c.34-1.04 1.7-1.32 2.34-2.2.65-.89.5-2.25 1.39-2.9.88-.64 2.14-.07 3.22-.42C10.17 3.43 10.9 2.25 12 2.25Z"
      />
      <path
        d="M8 12.5 10.5 15 16 9"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}
