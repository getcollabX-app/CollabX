'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

type SlotStatus = 'idle' | 'uploading' | 'done' | 'error'

const ALLOWED_IMG_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

function validateFile(file: File): string | null {
  if (file.size > 10 * 1024 * 1024) return 'Max 10MB per image'
  if (!ALLOWED_IMG_TYPES.includes(file.type)) return 'JPG, PNG, GIF or WebP only'
  return null
}

async function uploadWithRetry(bucket: string, path: string, file: File, retries = 3): Promise<string> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const { data, error } = await supabase.storage.from(bucket).upload(path, file, { upsert: true, contentType: file.type })
    if (!error && data) {
      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(data.path)
      return urlData.publicUrl
    }
    if (attempt < retries) await new Promise(r => setTimeout(r, Math.pow(3, attempt - 1) * 1000))
    else throw new Error(error?.message ?? 'Upload failed')
  }
  throw new Error('Upload failed after retries')
}

async function uploadWithTimeout(bucket: string, path: string, file: File, timeoutMs = 60000): Promise<string> {
  return Promise.race([
    uploadWithRetry(bucket, path, file),
    new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Upload timed out')), timeoutMs)),
  ])
}

async function compressImage(file: File, maxWidthPx = 1200, quality = 0.82): Promise<File> {
  if (file.type === 'image/gif') return file
  return new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, maxWidthPx / Math.max(img.naturalWidth, img.naturalHeight))
      const w = Math.round(img.naturalWidth * scale)
      const h = Math.round(img.naturalHeight * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, w, h)
      canvas.toBlob(blob => {
        if (!blob) { resolve(file); return }
        resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }))
      }, 'image/jpeg', quality)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file) }
    img.src = url
  })
}

export default function ManageCardsPage() {
  const router = useRouter()
  const { user, loading } = useAuth()
  const [cardUrls, setCardUrls] = useState<string[]>(Array(6).fill(''))
  const [cardStatus, setCardStatus] = useState<SlotStatus[]>(Array(6).fill('idle' as SlotStatus))
  const [cardErr, setCardErr] = useState<string[]>(Array(6).fill(''))
  const [pageLoading, setPageLoading] = useState(() => {
    try {
      const cached = sessionStorage.getItem('cx_cards_cache')
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Date.now() - parsed.savedAt < 10 * 60 * 1000 && Array.isArray(parsed.cardUrls) && parsed.cardUrls.length > 0) return false
      }
    } catch {}
    return true
  })
  const [toast, setToast] = useState<string | null>(null)
  const [optionsSlot, setOptionsSlot] = useState<number | null>(null)
  const cardUrlsRef = useRef<string[]>(Array(6).fill(''))
  const fileInputRefs = useRef<(HTMLInputElement | null)[]>(Array(6).fill(null))
  const hasHydratedFromCacheRef = useRef(false)

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading, router])

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem('cx_cards_cache')
      if (cached) {
        const p = JSON.parse(cached)
        const ageMs = Date.now() - p.savedAt
        if (ageMs < 10 * 60 * 1000 && Array.isArray(p.cardUrls)) {
          const arr = [...p.cardUrls]
          while (arr.length < 6) arr.push('')
          cardUrlsRef.current = arr
          setCardUrls(arr)
          setCardStatus(arr.map(u => (u ? 'done' : 'idle') as SlotStatus))
          setPageLoading(false)
          hasHydratedFromCacheRef.current = true
        }
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (user) fetchCards()
  }, [user?.id])

  const fetchCards = async () => {
    if (!user) return
    const { data } = await supabase.from('profiles').select('discovery_card_urls').eq('id', user.id).single()
    const raw = (data as any)?.discovery_card_urls ?? []
    const arr = Array.isArray(raw) ? [...raw] : []
    while (arr.length < 6) arr.push('')
    cardUrlsRef.current = arr
    setCardUrls([...arr])
    setCardStatus(arr.map(u => (u ? 'done' : 'idle') as SlotStatus))
    setPageLoading(false)
    try {
      sessionStorage.setItem('cx_cards_cache', JSON.stringify({ cardUrls: arr, savedAt: Date.now() }))
    } catch {}
  }

  const showToastMsg = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2500)
  }

  const handleFileChange = (i: number) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    const err = validateFile(file)
    if (err) {
      setCardErr(prev => { const n = [...prev]; n[i] = err; return n })
      return
    }

    if (file.type === 'image/gif') {
      showToastMsg('GIF uploads may be slow — please wait')
    }

    setCardStatus(s => { const n = [...s]; n[i] = 'uploading'; return n })
    setCardErr(prev => { const n = [...prev]; n[i] = ''; return n })
    setOptionsSlot(null)

    try {
      const toUpload = await compressImage(file, 1200, 0.82)
      const path = `${user!.id}/cards/${Date.now()}-${toUpload.name}`
      const url = await uploadWithTimeout('content', path, toUpload, 60000)

      const next = [...cardUrlsRef.current]
      next[i] = url
      cardUrlsRef.current = next
      setCardUrls([...next])

      await supabase.from('profiles').update({ discovery_card_urls: next.filter(Boolean) } as any).eq('id', user!.id)

      setCardStatus(s => { const n = [...s]; n[i] = 'done'; return n })
      showToastMsg('Card saved!')
    } catch (e: any) {
      setCardStatus(s => { const n = [...s]; n[i] = 'error'; return n })
      setCardErr(prev => { const n = [...prev]; n[i] = e.message ?? 'Upload failed'; return n })
    }
  }

  const handleRemove = async (i: number) => {
    const next = [...cardUrlsRef.current]
    next[i] = ''
    cardUrlsRef.current = next
    setCardUrls([...next])
    setCardStatus(s => { const n = [...s]; n[i] = 'idle'; return n })
    setOptionsSlot(null)
    await supabase.from('profiles').update({ discovery_card_urls: next.filter(Boolean) } as any).eq('id', user!.id)
    showToastMsg('Card removed')
  }

  if (loading || !user) return null
  if (pageLoading) return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: '28px', height: '28px', borderRadius: '50%', border: '2px solid var(--border)', borderTopColor: 'var(--teal)', animation: 'spin 0.8s linear infinite' }} />
    </div>
  )

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', fontFamily: 'Space Grotesk, sans-serif' }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>

      {/* Top bar */}
      <div style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50,
        height: '56px', background: 'var(--bg)', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        paddingTop: 'env(safe-area-inset-top)',
      }}>
        <button onClick={() => router.back()} style={{
          position: 'absolute', left: '12px', background: 'none', border: 'none',
          color: 'var(--text)', cursor: 'pointer', padding: '8px', fontSize: '20px',
          display: 'flex', alignItems: 'center',
        }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>
        <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: '18px', color: 'var(--text)', fontWeight: 300 }}>
          Discovery Cards
        </span>
      </div>

      {/* Content */}
      <div style={{ paddingTop: '72px', paddingBottom: '32px', maxWidth: '480px', margin: '0 auto', padding: '72px 16px 80px' }}>
        <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px', lineHeight: 1.5 }}>
          Tap a slot to add photos fans see when browsing your profile. Up to 6 cards, 10MB each.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
          {cardUrls.map((url, i) => (
            <div key={i}>
              <div
                onClick={() => {
                  if (cardStatus[i] === 'uploading') return
                  if (url) setOptionsSlot(i)
                  else fileInputRefs.current[i]?.click()
                }}
                style={{
                  aspectRatio: '3/4',
                  borderRadius: '10px',
                  background: 'var(--card)',
                  border: `1px solid ${cardStatus[i] === 'error' ? 'var(--red)' : 'var(--border)'}`,
                  position: 'relative',
                  overflow: 'hidden',
                  cursor: cardStatus[i] === 'uploading' ? 'default' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'opacity 0.15s',
                }}
              >
                {url && (
                  <img
                    src={url}
                    alt=""
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                )}

                {cardStatus[i] === 'uploading' && (
                  <div style={{
                    position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', animation: 'spin 0.8s linear infinite' }} />
                  </div>
                )}

                {cardStatus[i] === 'done' && url && (
                  <div style={{
                    position: 'absolute', top: '6px', right: '6px',
                    width: '20px', height: '20px', borderRadius: '50%',
                    background: 'var(--green)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  </div>
                )}

                {!url && cardStatus[i] !== 'uploading' && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', color: 'var(--text-muted)' }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                      <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                    </svg>
                    <span style={{ fontSize: '11px' }}>Add photo</span>
                  </div>
                )}

                <input
                  ref={el => { fileInputRefs.current[i] = el }}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleFileChange(i)}
                />
              </div>

              {cardErr[i] ? (
                <p style={{ fontSize: '11px', color: 'var(--red)', marginTop: '4px', lineHeight: 1.3 }}>{cardErr[i]}</p>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {/* Options bottom sheet */}
      {optionsSlot !== null && (
        <>
          <div
            onClick={() => setOptionsSlot(null)}
            style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,0.4)' }}
          />
          <div style={{
            position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 90,
            background: 'var(--card)', borderRadius: '20px 20px 0 0',
            padding: '12px 0 calc(24px + env(safe-area-inset-bottom))',
            boxShadow: '0 -8px 32px rgba(0,0,0,0.3)',
          }}>
            <div style={{ width: '36px', height: '4px', borderRadius: '2px', background: 'var(--border)', margin: '0 auto 16px' }} />
            <button
              onClick={() => {
                const i = optionsSlot!
                fileInputRefs.current[i]?.click()
                setOptionsSlot(null)
              }}
              style={{
                display: 'block', width: '100%', padding: '16px 24px',
                background: 'none', border: 'none', cursor: 'pointer',
                textAlign: 'left', borderBottom: '1px solid var(--border)',
                color: 'var(--text)', fontSize: '15px', fontFamily: 'Space Grotesk, sans-serif',
              }}
            >
              Replace photo
            </button>
            <button
              onClick={() => handleRemove(optionsSlot!)}
              style={{
                display: 'block', width: '100%', padding: '16px 24px',
                background: 'none', border: 'none', cursor: 'pointer',
                textAlign: 'left', color: 'var(--red)', fontSize: '15px',
                fontFamily: 'Space Grotesk, sans-serif',
              }}
            >
              Remove
            </button>
          </div>
        </>
      )}

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', bottom: 'calc(80px + env(safe-area-inset-bottom))', left: '50%',
          transform: 'translateX(-50%)', zIndex: 200,
          background: 'rgba(30,30,40,0.95)', color: '#fff',
          padding: '10px 20px', borderRadius: '20px',
          fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif',
          whiteSpace: 'nowrap', pointerEvents: 'none',
          boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
        }}>
          {toast}
        </div>
      )}
    </div>
  )
}
