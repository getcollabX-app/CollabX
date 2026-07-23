'use client'

import { useState } from 'react'

const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
]
const DAY_HEADS = ['Su','Mo','Tu','We','Th','Fr','Sa']

function isoToDisplay(iso: string): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${m}/${d}/${y.slice(2)}`
}

interface CalendarPickerProps {
  value: string        // yyyy-mm-dd or ''
  onChange: (v: string) => void
  onClose: () => void
}

export function CalendarPicker({ value, onChange, onClose }: CalendarPickerProps) {
  const today = new Date()
  const todayY = today.getFullYear()
  const todayM = today.getMonth()
  const todayD = today.getDate()

  const init = value ? new Date(value + 'T00:00:00') : today
  const [viewYear, setViewYear] = useState(init.getFullYear())
  const [viewMonth, setViewMonth] = useState(init.getMonth())

  const years = Array.from({ length: 6 }, (_, i) => todayY + i)

  const firstDow = new Date(viewYear, viewMonth, 1).getDay()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = Array(firstDow).fill(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)
  while (cells.length % 7 !== 0) cells.push(null)

  const selParts = value ? value.split('-').map(Number) : null

  const isPast = (d: number) =>
    new Date(viewYear, viewMonth, d) < new Date(todayY, todayM, todayD)

  const isSel = (d: number) =>
    selParts != null &&
    selParts[0] === viewYear && selParts[1] - 1 === viewMonth && selParts[2] === d

  const isToday = (d: number) =>
    viewYear === todayY && viewMonth === todayM && d === todayD

  const pick = (d: number) => {
    if (isPast(d)) return
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(d).padStart(2, '0')
    onChange(`${viewYear}-${mm}-${dd}`)
    onClose()
  }

  const prev = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1) }
    else setViewMonth(m => m - 1)
  }
  const next = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1) }
    else setViewMonth(m => m + 1)
  }

  return (
    <div style={{
      background: 'var(--card)', borderRadius: '14px',
      border: '1px solid var(--border)',
      padding: '14px 12px 12px',
      boxShadow: '0 8px 32px rgba(0,0,0,0.22)',
    }}>
      {/* Month / Year selectors */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
        <button
          onClick={prev}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '20px', lineHeight: 1, padding: '0 2px', flexShrink: 0 }}
        >‹</button>

        <select
          value={viewMonth}
          onChange={e => setViewMonth(Number(e.target.value))}
          style={{ flex: 1, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '8px', padding: '5px 8px', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', color: 'var(--text)', cursor: 'pointer' }}
        >
          {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>

        <select
          value={viewYear}
          onChange={e => setViewYear(Number(e.target.value))}
          style={{ width: '72px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '8px', padding: '5px 6px', fontSize: '13px', fontFamily: 'Nunito Sans, sans-serif', color: 'var(--text)', cursor: 'pointer' }}
        >
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>

        <button
          onClick={next}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: '20px', lineHeight: 1, padding: '0 2px', flexShrink: 0 }}
        >›</button>
      </div>

      {/* Day-of-week headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: '4px' }}>
        {DAY_HEADS.map(h => (
          <div key={h} style={{ textAlign: 'center', fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', fontFamily: 'Nunito Sans, sans-serif', padding: '2px 0' }}>{h}</div>
        ))}
      </div>

      {/* Date cells */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
        {cells.map((day, idx) => {
          if (!day) return <div key={idx} />
          const past = isPast(day)
          const sel  = isSel(day)
          const tod  = isToday(day)
          return (
            <button
              key={idx}
              onClick={() => pick(day)}
              style={{
                padding: '7px 0', borderRadius: '8px', border: 'none',
                background: sel ? '#9B6FE8' : tod ? 'rgba(155,111,232,0.14)' : 'none',
                color: sel ? '#fff' : past ? 'var(--border)' : 'var(--text)',
                fontSize: '12px', fontFamily: 'Nunito Sans, sans-serif',
                fontWeight: sel ? 600 : 400,
                cursor: past ? 'default' : 'pointer',
                opacity: past ? 0.45 : 1,
              }}
            >{day}</button>
          )
        })}
      </div>
    </div>
  )
}

interface DateFieldProps {
  value: string           // yyyy-mm-dd or ''
  onChange: (v: string) => void
  placeholder?: string
}

export function DateField({ value, onChange, placeholder = 'mm/dd/yy' }: DateFieldProps) {
  const [open, setOpen] = useState(false)

  return (
    <div style={{ position: 'relative' }}>
      <div
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '11px 14px', borderRadius: '10px',
          background: 'var(--bg)', border: `1px solid ${open ? '#9B6FE8' : 'var(--border)'}`,
          cursor: 'pointer', userSelect: 'none',
        }}
      >
        <span style={{ fontSize: '14px', fontFamily: 'Nunito Sans, sans-serif', color: value ? 'var(--text)' : 'var(--text-muted)' }}>
          {value ? isoToDisplay(value) : placeholder}
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
          <line x1="16" y1="2" x2="16" y2="6"/>
          <line x1="8" y1="2" x2="8" y2="6"/>
          <line x1="3" y1="10" x2="21" y2="10"/>
        </svg>
      </div>

      {open && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 49 }}
            onClick={() => setOpen(false)}
          />
          <div style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 50 }}>
            <CalendarPicker value={value} onChange={onChange} onClose={() => setOpen(false)} />
          </div>
        </>
      )}
    </div>
  )
}
