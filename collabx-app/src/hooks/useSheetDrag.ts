'use client'

import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'

export function useSheetDrag(onDismiss: () => void, threshold = 80) {
  const startY = useRef<number | null>(null)
  const latestY = useRef(0)
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)

  const finish = () => {
    if (startY.current === null) return
    const shouldDismiss = latestY.current > threshold
    startY.current = null
    latestY.current = 0
    setDragging(false)
    setDragY(0)
    if (shouldDismiss) onDismiss()
  }

  return {
    dragY,
    sheetStyle: {
      transform: `translateY(${dragY}px)`,
      transition: dragging ? 'none' : 'transform 180ms ease',
    },
    handleProps: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        startY.current = event.clientY
        latestY.current = 0
        setDragging(true)
        event.currentTarget.setPointerCapture(event.pointerId)
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (startY.current === null) return
        const next = Math.max(0, event.clientY - startY.current)
        latestY.current = next
        setDragY(next)
      },
      onPointerUp: finish,
      onPointerCancel: finish,
    },
  }
}
