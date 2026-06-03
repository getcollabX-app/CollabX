'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function LiveRedirectPage() {
  const router = useRouter()

  useEffect(() => {
    router.replace('/available')
  }, [])

  return null
}
