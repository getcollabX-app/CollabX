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
        d="M12 1 13.68 5.72 17.5 2.47 16.6 7.41 21.52 6.5 18.28 10.32 23 12 18.28 13.68 21.52 17.5 16.6 16.6 17.5 21.53 13.68 18.28 12 23 10.32 18.28 6.5 21.53 7.41 16.6 2.48 17.5 5.72 13.68 1 12 5.72 10.32 2.48 6.5 7.41 7.41 6.5 2.47 10.32 5.72Z"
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
