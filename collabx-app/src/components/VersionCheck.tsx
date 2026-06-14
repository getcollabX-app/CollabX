'use client'
import { useEffect } from 'react'
import { APP_VERSION } from '@/lib/version'

export default function VersionCheck() {
  useEffect(() => {
    const stored = localStorage.getItem('cx_version')
    if (stored && stored !== APP_VERSION) {
      localStorage.setItem('cx_version', APP_VERSION)
      window.location.reload()
    } else if (!stored) {
      localStorage.setItem('cx_version', APP_VERSION)
    }
  }, [])
  return null
}
