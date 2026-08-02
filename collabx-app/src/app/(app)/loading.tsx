export default function AppLoading() {
  return (
    <div aria-label="Loading page" style={{ minHeight: 'var(--app-height, 100dvh)', background: 'var(--bg)' }}>
      <div style={{ height: '56px', borderBottom: '1px solid var(--border)' }} />
      <div style={{ padding: '16px', display: 'grid', gap: '12px' }}>
        <div style={{ height: '18px', width: '38%', borderRadius: '9px', background: 'var(--card)' }} />
        <div style={{ height: '58vh', borderRadius: '16px', background: 'var(--card)', border: '1px solid var(--border)' }} />
      </div>
    </div>
  )
}
