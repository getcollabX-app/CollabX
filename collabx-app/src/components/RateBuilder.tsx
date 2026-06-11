'use client'

import { useEffect, useRef, useState } from 'react'

export interface Rate {
  amount: number
  unit: string   // 'hr' | 'session' | 'day' | arbitrary custom string
  label: string  // '/hr' | '/session' | '/day' | '/custom-value'
}

interface PendingRow {
  amount: string
  unit: string
  customLabel: string
}

interface Props {
  rates: Rate[]
  onChange: (rates: Rate[]) => void
}

const UNITS = [
  { key: 'hr',      display: '/hr' },
  { key: 'session', display: '/session' },
  { key: 'day',     display: '/day' },
  { key: 'custom',  display: 'custom' },
] as const

const base: React.CSSProperties = {
  padding: '10px 13px', borderRadius: '9px',
  background: '#181717', border: '1px solid rgba(255,255,255,0.08)',
  fontSize: '13px', outline: 'none', color: '#F2EDE6',
  fontFamily: 'Space Grotesk, sans-serif',
}

const EMPTY_ROW: PendingRow = { amount: '', unit: 'session', customLabel: '' }

/** Convert pending rows to committed Rate objects (skip incomplete/duplicate rows). */
function rowsToRates(rows: PendingRow[]): Rate[] {
  const seen = new Set<string>()
  const result: Rate[] = []
  for (const row of rows) {
    const unit = row.unit === 'custom'
      ? (row.customLabel.trim().replace(/^\//, '') || 'custom')
      : row.unit
    const num = parseFloat(row.amount)
    if (!row.amount || isNaN(num) || num <= 0) continue
    if (seen.has(unit)) continue  // silently skip duplicate units
    seen.add(unit)
    result.push({ amount: num, unit, label: `/${unit}` })
  }
  return result
}

export default function RateBuilder({ rates, onChange }: Props) {
  const initializedRef = useRef(false)
  const [rows, setRows] = useState<PendingRow[]>([{ ...EMPTY_ROW }])

  // Sync from rates prop when parent loads existing data (e.g. profile page)
  useEffect(() => {
    if (rates.length > 0 && !initializedRef.current) {
      initializedRef.current = true
      setRows(rates.map(r => ({ amount: String(r.amount), unit: r.unit, customLabel: '' })))
    }
  }, [rates])

  const updateRow = (i: number, patch: Partial<PendingRow>) => {
    const next = rows.map((r, idx) => idx === i ? { ...r, ...patch } : r)
    setRows(next)
    onChange(rowsToRates(next))
  }

  const addRow = () => {
    const next = [...rows, { ...EMPTY_ROW }]
    setRows(next)
    onChange(rowsToRates(next))
  }

  const removeRow = (i: number) => {
    const next = rows.filter((_, idx) => idx !== i)
    const safe = next.length > 0 ? next : [{ ...EMPTY_ROW }]
    setRows(safe)
    onChange(rowsToRates(safe))
  }

  return (
    <div>
      {rows.map((row, i) => (
        <div key={i} style={{ marginBottom: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>

            {/* Dollar + amount */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ fontSize: '14px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>$</span>
              <input
                type="number"
                inputMode="numeric"
                value={row.amount}
                onChange={e => updateRow(i, { amount: e.target.value })}
                placeholder="500"
                min="0"
                // Hide native browser spinner arrows
                className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                style={{ ...base, width: '88px' }}
              />
            </div>

            {/* Segmented unit selector */}
            <div style={{
              display: 'inline-flex', borderRadius: '9px',
              background: '#181717', border: '1px solid rgba(255,255,255,0.08)',
              overflow: 'hidden',
            }}>
              {UNITS.map((u, ui) => (
                <button
                  key={u.key}
                  type="button"
                  onClick={() => updateRow(i, { unit: u.key })}
                  style={{
                    padding: '10px 11px',
                    border: 'none',
                    borderRight: ui < UNITS.length - 1 ? '1px solid rgba(255,255,255,0.07)' : 'none',
                    cursor: 'pointer',
                    fontSize: '11px', fontWeight: 600,
                    fontFamily: 'Space Grotesk, sans-serif',
                    background: row.unit === u.key ? '#FFFFFF' : 'transparent',
                    color: row.unit === u.key ? '#0A0908' : 'rgba(242,237,230,0.5)',
                    transition: 'background .15s, color .15s',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {u.display}
                </button>
              ))}
            </div>

            {/* Custom label input */}
            {row.unit === 'custom' && (
              <input
                type="text"
                value={row.customLabel}
                onChange={e => updateRow(i, { customLabel: e.target.value })}
                placeholder="/weekend"
                style={{ ...base, width: '100px' }}
              />
            )}

            {/* Remove row — only shown when more than one row exists */}
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => removeRow(i)}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: 'rgba(242,237,230,0.35)', fontSize: '18px', lineHeight: 1,
                  padding: '4px', display: 'flex', alignItems: 'center',
                }}
              >×</button>
            )}
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={addRow}
        style={{
          marginTop: '2px',
          padding: '9px 16px', borderRadius: '9px',
          border: '1px solid rgba(255,255,255,0.12)',
          background: 'transparent', color: 'rgba(242,237,230,0.8)',
          fontSize: '12px', fontWeight: 500,
          cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
        }}
      >
        Add another rate +
      </button>
    </div>
  )
}
