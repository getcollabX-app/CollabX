'use client'

import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

export interface ImageUploadProps {
  onUpload: (url: string) => void
  currentUrl?: string
  size?: 'sm' | 'md' | 'lg'
  shape?: 'circle' | 'square'
  label?: string
}

const SIZE_PX: Record<NonNullable<ImageUploadProps['size']>, number> = {
  sm: 80,
  md: 120,
  lg: 200,
}

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

async function uploadWithRetry(bucket: string, path: string, file: File, retries = 3): Promise<string> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(path, file, { upsert: true, contentType: file.type })
    if (!error && data) {
      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(data.path)
      return urlData.publicUrl
    }
    if (attempt < retries) {
      await new Promise(r => setTimeout(r, 1000 * attempt))
    } else {
      throw new Error(error?.message ?? 'Upload failed')
    }
  }
  throw new Error('Upload failed after retries')
}

export default function ImageUpload({
  onUpload,
  currentUrl,
  size    = 'md',
  shape   = 'circle',
  label,
}: ImageUploadProps) {
  const { user } = useAuth()
  const inputRef   = useRef<HTMLInputElement>(null)
  const lastFileRef = useRef<File | null>(null)

  const [previewUrl, setPreviewUrl] = useState(currentUrl ?? '')
  const [isLoading,  setIsLoading]  = useState(false)
  const [isDragOver, setIsDragOver] = useState(false)
  const [isHovering, setIsHovering] = useState(false)
  const [error,      setError]      = useState('')

  useEffect(() => { setPreviewUrl(currentUrl ?? '') }, [currentUrl])

  const px     = SIZE_PX[size]
  const radius = shape === 'circle' ? '50%' : '12px'

  const upload = async (file: File) => {
    if (!user) { setError('Not signed in'); return }
    if (file.size > 10 * 1024 * 1024) { setError('Max 10MB per image'); return }
    if (!ALLOWED_TYPES.includes(file.type)) { setError('JPG, PNG, GIF or WebP only'); return }

    lastFileRef.current = file
    setIsLoading(true)
    setError('')

    try {
      const path = `${user.id}/${Date.now()}-${file.name}`
      const uploadPromise = uploadWithRetry('avatars', path, file)
      const timeoutPromise = new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Upload timed out')), 30000)
      )
      const publicUrl = await Promise.race([uploadPromise, timeoutPromise])
      setPreviewUrl(publicUrl)
      onUpload(publicUrl)
    } catch (e: any) {
      setError(e.message ?? 'Upload failed')
    } finally {
      setIsLoading(false)
    }
  }

  const retry = () => { if (lastFileRef.current) upload(lastFileRef.current) }

  const handleFiles = (files: FileList | null) => {
    if (files && files.length > 0) upload(files[0])
  }

  // ── derived border / background ───────────────────────────────────────────

  const borderStyle = isDragOver
    ? '1px solid var(--teal)'
    : previewUrl
      ? `1px solid var(--border)`
      : `1px dashed var(--border)`

  const bgColor = isDragOver
    ? 'rgba(13,148,136,0.06)'
    : 'var(--card)'

  // ── render ────────────────────────────────────────────────────────────────

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
      <div
        style={{
          width: px, height: px, borderRadius: radius,
          border: borderStyle, background: previewUrl ? 'transparent' : bgColor,
          cursor: 'pointer', position: 'relative', overflow: 'hidden', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          transition: 'border-color .15s, background .15s',
        }}
        onClick={() => inputRef.current?.click()}
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => setIsHovering(false)}
        onDragOver={e  => { e.preventDefault(); setIsDragOver(true) }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={e => {
          e.preventDefault()
          setIsDragOver(false)
          handleFiles(e.dataTransfer.files)
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={e => { handleFiles(e.target.files); e.target.value = '' }}
        />

        {/* Preview image */}
        {previewUrl && !isLoading && (
          <img
            src={previewUrl}
            alt=""
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
        )}

        {/* Loading spinner */}
        {isLoading && (
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" style={{ position: 'relative', zIndex: 1, animation: 'spin 1s linear infinite' }}>
            <circle cx="14" cy="14" r="11" stroke="var(--border)" strokeWidth="2.5"/>
            <path d="M14 3a11 11 0 0 1 11 11" stroke="var(--teal)" strokeWidth="2.5" strokeLinecap="round"/>
          </svg>
        )}

        {/* Empty state: + icon */}
        {!previewUrl && !isLoading && (
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ position: 'relative', zIndex: 1 }}>
            <path d="M11 4v14M4 11h14" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" opacity="0.6"/>
          </svg>
        )}

        {/* Edit pencil overlay — shown on preview */}
        {previewUrl && !isLoading && (
          <div style={{
            position: 'absolute',
            bottom: shape === 'circle' ? '8px' : '6px',
            right:  shape === 'circle' ? '4px' : '6px',
            width: '22px', height: '22px', borderRadius: '50%',
            background: 'rgba(10,9,8,0.72)', backdropFilter: 'blur(4px)',
            border: '1px solid rgba(255,255,255,0.18)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 2, opacity: isHovering ? 1 : 0.75, transition: 'opacity .15s',
          }}>
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
              <path d="M8.5 1.5L10.5 3.5L4 10H2V8L8.5 1.5Z" stroke="white" strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round"/>
            </svg>
          </div>
        )}
      </div>

      {label && (
        <span style={{
          fontSize: '10px', fontWeight: 500, letterSpacing: '0.7px',
          textTransform: 'uppercase', color: 'var(--text-muted)',
          fontFamily: 'Space Grotesk, sans-serif',
        }}>
          {label}
        </span>
      )}

      {error && (
        <div style={{ maxWidth: px, textAlign: 'center' }}>
          <span style={{
            fontSize: '11px', color: 'var(--red)', fontFamily: 'Space Grotesk, sans-serif',
            lineHeight: 1.4, display: 'block', marginBottom: '4px',
          }}>
            {error}
          </span>
          {lastFileRef.current && (
            <button
              onClick={retry}
              style={{
                fontSize: '11px', color: 'var(--red)', background: 'none', border: 'none',
                cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif',
                textDecoration: 'underline', textUnderlineOffset: '2px', padding: 0,
              }}
            >
              ↺ Retry
            </button>
          )}
        </div>
      )}
    </div>
  )
}
