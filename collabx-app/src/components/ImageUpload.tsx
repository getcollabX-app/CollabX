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

export default function ImageUpload({
  onUpload,
  currentUrl,
  size    = 'md',
  shape   = 'circle',
  label,
}: ImageUploadProps) {
  const { user } = useAuth()
  const inputRef = useRef<HTMLInputElement>(null)

  const [previewUrl, setPreviewUrl] = useState(currentUrl ?? '')
  const [isLoading,  setIsLoading]  = useState(false)
  const [isDragOver, setIsDragOver] = useState(false)
  const [isHovering, setIsHovering] = useState(false)
  const [error,      setError]      = useState('')

  // Keep preview in sync when parent updates currentUrl externally
  useEffect(() => { setPreviewUrl(currentUrl ?? '') }, [currentUrl])

  const px     = SIZE_PX[size]
  const radius = shape === 'circle' ? '50%' : '12px'

  const upload = async (file: File) => {
    if (!user)                          { setError('Not signed in'); return }
    if (!file.type.startsWith('image/')) { setError('Please select an image file'); return }

    setIsLoading(true)
    setError('')

    const path = `${user.id}/${Date.now()}-${file.name}`

    const { error: uploadErr } = await supabase.storage
      .from('avatars')
      .upload(path, file, { contentType: file.type, upsert: true })

    if (uploadErr) {
      setError(uploadErr.message)
      setIsLoading(false)
      return
    }

    const { data } = supabase.storage.from('avatars').getPublicUrl(path)
    setPreviewUrl(data.publicUrl)
    onUpload(data.publicUrl)
    setIsLoading(false)
  }

  const handleFiles = (files: FileList | null) => {
    if (files && files.length > 0) upload(files[0])
  }

  // ── derived border / background ───────────────────────────────────────────

  const borderStyle = isDragOver
    ? '1px solid rgba(255,255,255,1)'
    : previewUrl
      ? `1px solid ${isHovering ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)'}`
      : `1px dashed ${isHovering ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.2)'}`

  const bgColor = isDragOver
    ? 'rgba(255,255,255,0.05)'
    : (isHovering && !previewUrl)
      ? '#181717'
      : '#111010'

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
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" style={{ position: 'relative', zIndex: 1 }}>
            <circle cx="14" cy="14" r="11" stroke="rgba(255,255,255,0.12)" strokeWidth="2.5"/>
            <path d="M14 3a11 11 0 0 1 11 11" stroke="rgba(255,255,255,0.85)" strokeWidth="2.5" strokeLinecap="round">
              <animateTransform attributeName="transform" type="rotate" from="0 14 14" to="360 14 14" dur="0.75s" repeatCount="indefinite"/>
            </path>
          </svg>
        )}

        {/* Empty state: + icon */}
        {!previewUrl && !isLoading && (
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ position: 'relative', zIndex: 1 }}>
            <path d="M11 4v14M4 11h14" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" strokeLinecap="round"/>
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
          fontSize: '10px', fontWeight: 600, letterSpacing: '0.7px',
          textTransform: 'uppercase', color: 'rgba(242,237,230,0.5)',
          fontFamily: 'Space Grotesk, sans-serif',
        }}>
          {label}
        </span>
      )}

      {error && (
        <span style={{
          fontSize: '11px', color: '#F87171', fontFamily: 'Space Grotesk, sans-serif',
          maxWidth: px, textAlign: 'center', lineHeight: 1.4,
        }}>
          {error}
        </span>
      )}
    </div>
  )
}
