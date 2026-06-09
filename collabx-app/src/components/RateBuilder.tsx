'use client'

import { useState } from 'react'

export interface Rate {
  amount: number
  unit: string   // 'hr' | 'session' | 'day' | arbitrary custom string
  label: string  // '/hr' | '/session' | '/day' | '/custom-value'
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

export default function RateBuilder({ rates, onChange }: Props) {
  const [amount, setAmount]           = useState('')
  const [unitKey, setUnitKey]         = useState<string>('session')
  const [customLabel, setCustomLabel] = useState('')
  const [conflict, setConflict]       = useState<{ existing: Rate; pending: Rate } | null>(null)

  const resolveUnit = () =>
    unitKey === 'custom'
      ? (customLabel.trim().replace(/^\//, '') || 'custom')
      : unitKey

  const resetEntry = () => { setAmount(''); setCustomLabel('') }

  const handleAdd = () => {
    const num = parseFloat(amount)
    if (!amount || isNaN(num) || num <= 0) return
    const unit    = resolveUnit()
    const label   = `/${unit}`
    const pending: Rate = { amount: num, unit, label }
    const existing = rates.find(r => r.unit === unit)
    if (existing) { setConflict({ existing, pending }); return }
    onChange([...rates, pending])
    resetEntry()
  }

  const handleConfirmReplace = () => {
    if (!conflict) return
    onChange([...rates.filter(r => r.unit !== conflict.pending.unit), conflict.pending])
    setConflict(null)
    resetEntry()
  }

  const removeRate = (unit: string) => onChange(rates.filter(r => r.unit !== unit))

  return (
    <div>
      {/* Committed rate pills */}
      {rates.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '16px' }}>
          {rates.map(r => (
            <span key={r.unit} style={{
              display: 'inline-flex', alignItems: 'center', gap: '5px',
              padding: '5px 8px 5px 12px', borderRadius: '20px',
              background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)',
              fontSize: '12px', color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif',
            }}>
              ${r.amount}{r.label}
              <button
                type="button"
                onClick={() => removeRate(r.unit)}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: 'rgba(242,237,230,0.45)', fontSize: '16px', lineHeight: 1,
                  padding: '0 2px', display: 'flex', alignItems: 'center',
                }}
              >×</button>
            </span>
          ))}
        </div>
      )}

      {/* Entry row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <span style={{ fontSize: '14px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>$</span>
          <input
            type="number"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            placeholder="500"
            min="0"
            style={{ ...base, width: '88px' }}
          />
        </div>

        {/* Segmented unit selector */}
        <div style={{
          display: 'inline-flex', borderRadius: '9px',
          background: '#181717', border: '1px solid rgba(255,255,255,0.08)',
          overflow: 'hidden',
        }}>
          {UNITS.map((u, i) => (
            <button
              key={u.key}
              type="button"
              onClick={() => setUnitKey(u.key)}
              style={{
                padding: '10px 11px',
                border: 'none',
                borderRight: i < UNITS.length - 1 ? '1px solid rgba(255,255,255,0.07)' : 'none',
                cursor: 'pointer',
                fontSize: '11px', fontWeight: 600,
                fontFamily: 'Space Grotesk, sans-serif',
                background: unitKey === u.key ? '#FFFFFF' : 'transparent',
                color: unitKey === u.key ? '#0A0908' : 'rgba(242,237,230,0.5)',
                transition: 'background .15s, color .15s',
                whiteSpace: 'nowrap',
              }}
            >
              {u.display}
            </button>
          ))}
        </div>

        {/* Custom label input */}
        {unitKey === 'custom' && (
          <input
            type="text"
            value={customLabel}
            onChange={e => setCustomLabel(e.target.value)}
            placeholder="/weekend"
            style={{ ...base, width: '100px' }}
          />
        )}
      </div>

      <button
        type="button"
        onClick={handleAdd}
        style={{
          marginTop: '10px',
          padding: '9px 16px', borderRadius: '9px',
          border: '1px solid rgba(255,255,255,0.12)',
          background: 'transparent', color: 'rgba(242,237,230,0.8)',
          fontSize: '12px', fontWeight: 500,
          cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
        }}
      >
        Add another rate +
      </button>

      {/* Conflict warning */}
      {conflict && (
        <div style={{
          marginTop: '12px', padding: '12px 14px', borderRadius: '9px',
          background: 'rgba(248,113,113,0.06)', border: '1px solid rgba(248,113,113,0.2)',
        }}>
          <p style={{
            fontSize: '12px', color: '#F87171', marginBottom: '10px',
            fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.55,
          }}>
            You already have a {conflict.existing.label} rate of ${conflict.existing.amount}. Adding this will replace it.
          </p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" onClick={handleConfirmReplace} style={{
              padding: '6px 14px', borderRadius: '7px', border: 'none',
              background: '#F87171', color: '#fff',
              fontSize: '12px', fontWeight: 600,
              cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
            }}>Confirm Replace</button>
            <button type="button" onClick={() => setConflict(null)} style={{
              padding: '6px 14px', borderRadius: '7px',
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'transparent', color: 'rgba(242,237,230,0.65)',
              fontSize: '12px', cursor: 'pointer',
              fontFamily: 'Space Grotesk, sans-serif',
            }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
