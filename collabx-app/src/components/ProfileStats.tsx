'use client'

export type ProfileStat = { label: string; value: number }

export default function ProfileStats({
  stats,
  style,
}: {
  stats: ProfileStat[]
  style?: React.CSSProperties
}) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-around', ...style }}>
      {stats.map(s => (
        <div key={s.label} style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, fontSize: '20px', color: 'var(--text)' }}>{s.value}</div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>{s.label}</div>
        </div>
      ))}
    </div>
  )
}
