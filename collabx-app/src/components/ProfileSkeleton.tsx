'use client'

export default function ProfileSkeleton() {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'var(--bg)', display: 'flex', flexDirection: 'column', zIndex: 1 }}>
      {/* Header bar */}
      <div style={{ height: 52, flexShrink: 0, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px' }}>
        <div className="skeleton" style={{ width: 90, height: 15, borderRadius: 7 }} />
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="skeleton" style={{ width: 28, height: 28, borderRadius: '50%' }} />
          <div className="skeleton" style={{ width: 28, height: 28, borderRadius: '50%' }} />
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'hidden' }}>
        {/* Avatar + name row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '20px 16px 10px' }}>
          <div className="skeleton" style={{ width: 76, height: 76, borderRadius: '50%', flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ width: 130, height: 18, borderRadius: 9, marginBottom: 10 }} />
            <div className="skeleton" style={{ width: 85, height: 12, borderRadius: 6, marginBottom: 6 }} />
            <div className="skeleton" style={{ width: 65, height: 12, borderRadius: 6 }} />
          </div>
        </div>

        {/* Bio lines */}
        <div style={{ padding: '0 16px 14px' }}>
          <div className="skeleton" style={{ width: '88%', height: 12, borderRadius: 6, marginBottom: 7 }} />
          <div className="skeleton" style={{ width: '68%', height: 12, borderRadius: 6 }} />
        </div>

        {/* Stats row */}
        <div style={{ display: 'flex', gap: 28, padding: '0 16px 18px' }}>
          {[0, 1, 2].map(i => (
            <div key={i}>
              <div className="skeleton" style={{ width: 34, height: 17, borderRadius: 8, marginBottom: 4 }} />
              <div className="skeleton" style={{ width: 50, height: 10, borderRadius: 5 }} />
            </div>
          ))}
        </div>

        {/* Edit button skeleton */}
        <div style={{ padding: '0 16px 16px' }}>
          <div className="skeleton" style={{ height: 38, borderRadius: 12 }} />
        </div>

        {/* Photo grid 3-column */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 2 }}>
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => (
            <div key={i} className="skeleton" style={{ aspectRatio: '1', borderRadius: 0 }} />
          ))}
        </div>
      </div>

      {/* Nav spacer */}
      <div style={{ height: 'calc(60px + env(safe-area-inset-bottom))', flexShrink: 0 }} />
    </div>
  )
}
