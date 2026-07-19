'use client'

import { useEffect, useRef, useState } from 'react'
import { getClientGeneration } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

interface DiagState {
  hb: number
  delta: number
  innerH: number
  vv: string
  dvh: number
  mainH: string
  scroll: string
  taps: number
  gen: number
}

export default function ViewportDiag() {
  const dvhRef = useRef<HTMLDivElement>(null)
  const [s, setS] = useState<DiagState>({
    hb: 0, delta: 0, innerH: 0, vv: 'n/a',
    dvh: 0, mainH: '?', scroll: '?', taps: 0, gen: 0,
  })
  const tapsRef = useRef(0)
  const lastTickRef = useRef(Date.now())
  const hbRef = useRef(0)
  const { loading, user } = useAuth()

  useEffect(() => {
    function snap(label: string) {
      const now = Date.now()
      const delta = now - lastTickRef.current
      lastTickRef.current = now
      hbRef.current += 1

      const dvh = dvhRef.current?.getBoundingClientRect().height ?? 0
      const mc = document.querySelector('.main-content') as HTMLElement | null
      const mainH = mc ? String(Math.round(mc.getBoundingClientRect().height)) : '?'
      const scroll = mc ? (mc.scrollHeight > mc.clientHeight ? 'yes' : 'NO') : '?'
      const vv = window.visualViewport ? String(Math.round(window.visualViewport.height)) : 'n/a'
      const gen = getClientGeneration()
      const innerH = Math.round(window.innerHeight)
      const hb = hbRef.current
      const taps = tapsRef.current

      const line = `[VDIAG] ${label} t=${now} hb=${hb} Δ=${delta}ms innerH=${innerH} vv=${vv} dvh=${Math.round(dvh)} mainH=${mainH} scroll=${scroll} taps=${taps} gen=${gen}`
      console.log(line)

      setS({ hb, delta, innerH, vv, dvh: Math.round(dvh), mainH, scroll, taps, gen })
    }

    const interval = setInterval(() => snap('tick'), 250)

    function onTap() { tapsRef.current += 1 }
    function onVis() { snap('vis:' + document.visibilityState) }
    function onPageshow(e: PageTransitionEvent) { snap('pageshow:persisted=' + e.persisted) }
    function onResize() { snap('resize') }

    window.addEventListener('pointerdown', onTap, { capture: true, passive: true })
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pageshow', onPageshow)
    window.addEventListener('resize', onResize)

    snap('mount')

    return () => {
      clearInterval(interval)
      window.removeEventListener('pointerdown', onTap, { capture: true })
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pageshow', onPageshow)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <>
      {/* Hidden div measured for dvh */}
      <div ref={dvhRef} style={{ position: 'fixed', top: 0, left: 0, width: 0, height: '100dvh', pointerEvents: 'none', visibility: 'hidden' }} />

      <div style={{
        position: 'fixed',
        top: 6,
        right: 6,
        zIndex: 999999,
        pointerEvents: 'none',
        background: 'rgba(0,0,0,0.72)',
        color: '#a0ffb0',
        fontFamily: 'monospace',
        fontSize: 10,
        lineHeight: 1.45,
        padding: '4px 6px',
        borderRadius: 4,
        whiteSpace: 'nowrap',
        userSelect: 'none',
      }}>
        <div>hb:{s.hb} Δ:{s.delta}ms</div>
        <div>innerH:{s.innerH} vv:{s.vv}</div>
        <div>dvh:{s.dvh} mainH:{s.mainH}</div>
        <div>taps:{s.taps} gen:{s.gen}</div>
        <div style={{ color: loading ? '#ffaa44' : user ? '#a0ffb0' : '#ff6666' }}>
          auth:{loading ? 'loading' : user ? 'ok' : 'NULL'}
        </div>
      </div>
    </>
  )
}
