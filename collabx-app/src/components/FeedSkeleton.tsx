'use client'

export default function FeedSkeleton() {
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', display: 'flex', flexDirection: 'column', zIndex: 1 }}>
      {/* Video fill area */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {/* Was rgba(255,255,255,0.06) — nearly invisible against #000, read as a
            plain black/broken screen instead of a loading state. */}
        <div className="skeleton" style={{ position: 'absolute', inset: 0, borderRadius: 0, background: 'rgba(255,255,255,0.16)' }} />

        {/* Center spinner — the flat panel above doesn't read as "loading" on its own */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 30, height: 30, borderRadius: '50%', border: '2.5px solid rgba(255,255,255,0.18)', borderTopColor: 'rgba(255,255,255,0.65)', animation: 'spin 0.8s linear infinite' }} />
        </div>

        {/* Right sidebar action icons */}
        <div style={{ position: 'absolute', right: 14, bottom: 'calc(24px + env(safe-area-inset-bottom) + 60px)', display: 'flex', flexDirection: 'column', gap: 22, alignItems: 'center' }}>
          {[0, 1, 2, 3].map(i => (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div className="skeleton" style={{ width: 42, height: 42, borderRadius: '50%', background: 'rgba(255,255,255,0.2)' }} />
              <div className="skeleton" style={{ width: 28, height: 10, borderRadius: 5, background: 'rgba(255,255,255,0.16)' }} />
            </div>
          ))}
        </div>

        {/* Creator info at bottom-left */}
        <div style={{ position: 'absolute', bottom: 'calc(20px + env(safe-area-inset-bottom) + 60px)', left: 14, right: 80 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <div className="skeleton" style={{ width: 38, height: 38, borderRadius: '50%', flexShrink: 0, background: 'rgba(255,255,255,0.2)' }} />
            <div className="skeleton" style={{ width: 110, height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.2)' }} />
          </div>
          <div className="skeleton" style={{ width: '78%', height: 12, borderRadius: 6, marginBottom: 6, background: 'rgba(255,255,255,0.16)' }} />
          <div className="skeleton" style={{ width: '55%', height: 12, borderRadius: 6, background: 'rgba(255,255,255,0.16)' }} />
        </div>

        {/* Progress bar at very bottom of video */}
        <div style={{ position: 'absolute', bottom: 'calc(env(safe-area-inset-bottom) + 60px)', left: 0, right: 0, height: 3, background: 'rgba(255,255,255,0.15)' }}>
          <div style={{ width: '35%', height: '100%', background: 'rgba(255,255,255,0.4)', borderRadius: 2 }} />
        </div>
      </div>

      {/* Nav spacer */}
      <div style={{ height: 'calc(60px + env(safe-area-inset-bottom))', flexShrink: 0, background: 'var(--bg)' }} />
    </div>
  )
}
