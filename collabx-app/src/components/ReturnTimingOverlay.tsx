'use client'
// TEMP TIMING — remove with returnTimer.ts when lag is resolved

import { useEffect, useState } from 'react'

interface TimingDetail {
  marks: { stage: string; delta: number; meta: Record<string, unknown> | null }[]
  visToDispatched: number | null
  dispToRefetch: number | null
  visToRefetch: number | null
}

export default function ReturnTimingOverlay() {
  const [data, setData] = useState<TimingDetail | null>(null)

  useEffect(() => {
    const handler = (e: Event) => setData((e as CustomEvent<TimingDetail>).detail)
    window.addEventListener('cx-return-timing', handler)
    return () => window.removeEventListener('cx-return-timing', handler)
  }, [])

  if (!data) return null

  return (
    <div
      onClick={() => setData(null)}
      style={{
        position: 'fixed',
        top: 12,
        right: 12,
        zIndex: 99999,
        background: 'rgba(0,0,0,0.88)',
        color: '#e0e0e0',
        fontFamily: 'monospace',
        fontSize: 11,
        lineHeight: 1.6,
        padding: '8px 10px',
        borderRadius: 6,
        maxWidth: 310,
        cursor: 'pointer',
        border: '1px solid #444',
        boxShadow: '0 2px 12px rgba(0,0,0,0.6)',
      }}
    >
      <div style={{ color: '#facc15', fontWeight: 700, marginBottom: 4 }}>
        ⏱ RETURN TIMING — tap to dismiss
      </div>

      {data.marks.map(m => (
        <div key={m.stage} style={{ display: 'flex', gap: 6 }}>
          <span style={{ color: '#6ee7b7', minWidth: 60, textAlign: 'right' }}>
            +{m.delta}ms
          </span>
          <span style={{ color: '#e0e0e0' }}>{m.stage}</span>
          {m.meta && (
            <span style={{ color: '#93c5fd' }}>
              {Object.entries(m.meta).map(([k, v]) => `${k}=${v}`).join(' ')}
            </span>
          )}
        </div>
      ))}

      <div style={{
        marginTop: 6,
        paddingTop: 5,
        borderTop: '1px solid #444',
        color: '#facc15',
      }}>
        {data.visToDispatched != null && (
          <div>vis→dispatched: {data.visToDispatched}ms</div>
        )}
        {data.dispToRefetch != null && (
          <div>dispatched→done: {data.dispToRefetch}ms</div>
        )}
        {data.visToRefetch != null && (
          <div>vis→done total: {data.visToRefetch}ms</div>
        )}
        {data.visToDispatched == null && (
          <div style={{ color: '#f87171' }}>⚠ fallback path (no dispatch)</div>
        )}
      </div>
    </div>
  )
}
