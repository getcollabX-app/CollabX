'use client'

import { useState, useEffect } from 'react'
import { shouldShowPushPrompt, snoozePushPrompt } from '@/lib/pushPrompt'

interface PushNudgeProps {
  userId: string
  copy: string
  dark?: boolean // use light text for dark backgrounds (e.g. match overlay)
}

export default function PushNudge({ userId, copy, dark }: PushNudgeProps) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    setVisible(shouldShowPushPrompt())
  }, [])

  if (!visible) return null

  const dismiss = () => {
    snoozePushPrompt()
    setVisible(false)
  }

  const enable = async () => {
    setVisible(false)
    snoozePushPrompt()
    const { registerPush } = await import('@/lib/push')
    registerPush(userId).catch(() => {})
  }

  const bg = dark ? 'rgba(255,255,255,0.1)' : 'rgba(155,111,232,0.08)'
  const border = dark ? 'rgba(255,255,255,0.2)' : 'rgba(155,111,232,0.2)'
  const textColor = dark ? 'rgba(255,255,255,0.85)' : 'var(--text)'
  const mutedColor = dark ? 'rgba(255,255,255,0.5)' : 'var(--text-muted)'
  const btnBg = dark ? 'rgba(255,255,255,0.9)' : '#9B6FE8'
  const btnColor = dark ? '#7C3AED' : '#fff'
  const strokeColor = dark ? 'rgba(255,255,255,0.7)' : '#9B6FE8'

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '10px',
      padding: '10px 14px',
      margin: dark ? '12px 0 0' : '0 16px 12px',
      background: bg,
      border: `1px solid ${border}`,
      borderRadius: '10px',
    }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
      </svg>
      <span style={{ flex: 1, fontSize: '13px', color: textColor, fontFamily: 'Space Grotesk, sans-serif', lineHeight: 1.4 }}>
        {copy}
      </span>
      <button
        onClick={enable}
        style={{ padding: '6px 12px', borderRadius: '8px', border: 'none', background: btnBg, color: btnColor, fontSize: '12px', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, cursor: 'pointer', flexShrink: 0 }}
      >
        Turn on
      </button>
      <button
        onClick={dismiss}
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: mutedColor, padding: '2px', display: 'flex', alignItems: 'center', flexShrink: 0 }}
        aria-label="Dismiss"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </div>
  )
}
