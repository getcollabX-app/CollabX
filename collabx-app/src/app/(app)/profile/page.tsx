'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { startCheckout } from '@/lib/checkout'

// ─── Dark mode toggle ──────────────────────────────────────────────────────────

function DarkToggle() {
  const [dark, setDark] = useState(false)

  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'))
  }, [])

  const toggle = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('theme', next ? 'dark' : 'light')
  }

  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '14px 0', borderBottom: '1px solid var(--border)',
    }}>
      <div>
        <div style={{ fontSize: '14px', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif' }}>
          Dark Mode
        </div>
        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', marginTop: '1px' }}>
          Adjust appearance
        </div>
      </div>
      <button
        onClick={toggle}
        style={{
          width: '44px', height: '24px', borderRadius: '12px', border: 'none',
          cursor: 'pointer', position: 'relative', flexShrink: 0,
          background: dark ? 'var(--teal)' : 'var(--border)',
          transition: 'background .2s',
        }}
      >
        <div style={{
          width: '18px', height: '18px', borderRadius: '50%', background: '#fff',
          position: 'absolute', top: '3px', transition: 'left .2s',
          left: dark ? '23px' : '3px',
        }} />
      </button>
    </div>
  )
}

// ─── Credits section ───────────────────────────────────────────────────────────

const PRESETS = [
  { credits: 50,  cents: 500,  label: '50 credits', price: '$5' },
  { credits: 100, cents: 900,  label: '100 credits', price: '$9' },
  { credits: 200, cents: 1600, label: '200 credits', price: '$16' },
]

function CreditsSection({ userId, balance }: { userId: string; balance: number }) {
  const [selected, setSelected] = useState<number | null>(null)
  const [custom, setCustom] = useState('')
  const [buying, setBuying] = useState<string | null>(null)

  const customCredits = parseInt(custom) || 0
  const customDollars = ((customCredits * 10) / 100).toFixed(2)

  const buy = async (credits: number, cents: number, key: string) => {
    setBuying(key)
    try {
      await startCheckout({
        type: 'boost_credits',
        referenceId: userId,
        amountCents: cents,
        quantity: credits,
        description: `${credits} CollabX Credits`,
        returnPath: '/profile',
        userId,
      })
    } catch (e: any) {
      alert(e.message ?? 'Checkout failed')
      setBuying(null)
    }
  }

  return (
    <div style={{ marginBottom: '28px' }}>
      {/* Balance display */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '20px 0 24px' }}>
        <span style={{
          fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
          fontSize: '52px', color: 'var(--teal)', lineHeight: 1,
        }}>
          {balance}
        </span>
        <span style={{
          fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif',
          marginTop: '4px', textTransform: 'uppercase', letterSpacing: '0.8px',
        }}>
          credits
        </span>
      </div>

      {/* Buy Credits label */}
      <div style={{
        fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)',
        fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase',
        letterSpacing: '0.8px', marginBottom: '10px',
      }}>
        Buy Credits
      </div>

      {/* Preset buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '12px' }}>
        {PRESETS.map(p => {
          const isSel = selected === p.credits
          const isBuying = buying === String(p.credits)
          return (
            <button
              key={p.credits}
              onClick={() => { setSelected(p.credits); setCustom(''); buy(p.credits, p.cents, String(p.credits)) }}
              disabled={buying !== null}
              style={{
                padding: '12px 6px', borderRadius: '10px', cursor: 'pointer',
                background: 'var(--card)',
                border: `1px solid ${isSel ? 'var(--teal)' : 'var(--border)'}`,
                color: isSel ? 'var(--teal)' : 'var(--text)',
                fontFamily: 'Space Grotesk, sans-serif', fontSize: '11px', fontWeight: 500,
                textAlign: 'center', lineHeight: 1.5,
                opacity: buying !== null && !isBuying ? 0.4 : 1,
                transition: 'border-color .15s, color .15s, opacity .15s',
              }}
            >
              {isBuying ? '…' : (
                <>
                  <div>{p.label}</div>
                  <div style={{ color: 'var(--teal)', fontSize: '12px', fontWeight: 600 }}>{p.price}</div>
                </>
              )}
            </button>
          )
        })}
      </div>

      {/* Custom amount */}
      <div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            inputMode="numeric"
            value={custom}
            onChange={e => { setCustom(e.target.value.replace(/\D/g, '')); setSelected(null) }}
            placeholder="Enter amount"
            style={{
              flex: 1, padding: '10px 14px', borderRadius: '10px',
              background: 'var(--card)', border: '1px solid var(--border)',
              color: 'var(--text)', fontSize: '13px', fontFamily: 'Space Grotesk, sans-serif',
            }}
          />
          <button
            onClick={() => buy(customCredits, Math.round(customCredits * 10), 'custom')}
            disabled={customCredits < 1 || buying !== null}
            style={{
              padding: '10px 18px', borderRadius: '10px', border: 'none',
              background: customCredits > 0 ? 'var(--teal)' : 'var(--border)',
              color: customCredits > 0 ? '#fff' : 'var(--text-muted)',
              fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '13px',
              cursor: customCredits > 0 && buying === null ? 'pointer' : 'not-allowed',
            }}
          >
            {buying === 'custom' ? '…' : 'Buy'}
          </button>
        </div>
        {customCredits > 0 && (
          <p style={{ margin: '5px 0 0', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
            ${customDollars}
          </p>
        )}
      </div>
    </div>
  )
}

// ─── Avatar upload ─────────────────────────────────────────────────────────────

function AvatarUpload({ userId, avatarUrl, displayName, onUpload }: {
  userId: string
  avatarUrl: string | null
  displayName: string | null
  onUpload: (url: string) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [hover, setHover] = useState(false)

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const ext = file.name.split('.').pop() ?? 'jpg'
      const path = `${userId}/avatar.${ext}`
      const { error: upErr } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true })
      if (upErr) throw upErr
      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path)
      const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`
      await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', userId)
      onUpload(publicUrl)
    } catch (e: any) {
      console.error('avatar upload error:', e)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div style={{ position: 'relative', width: '72px', height: '72px', flexShrink: 0 }}>
      <div
        onClick={() => !uploading && fileRef.current?.click()}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          width: '72px', height: '72px', borderRadius: '50%',
          background: 'var(--card)', border: '2px solid var(--border)',
          overflow: 'hidden', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          position: 'relative',
        }}
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <span style={{
            fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
            fontSize: '26px', color: 'var(--text-muted)',
          }}>
            {displayName?.[0]?.toUpperCase() ?? '?'}
          </span>
        )}
        <div style={{
          position: 'absolute', inset: 0,
          background: 'rgba(0,0,0,0.45)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          opacity: hover || uploading ? 1 : 0,
          transition: 'opacity .15s',
        }}>
          <span style={{ fontSize: '11px', color: '#fff', fontFamily: 'Space Grotesk, sans-serif' }}>
            {uploading ? '…' : 'Edit'}
          </span>
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{ display: 'none' }} />
    </div>
  )
}

// ─── Main page ─────────────────────────────────────────────────────────────────

export default function MyProfilePage() {
  const { user, profile, loading, refreshProfile } = useAuth()
  const router = useRouter()

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)

  // Creator stats
  const [monthEarnings, setMonthEarnings]   = useState(0)
  const [monthBookings, setMonthBookings]   = useState(0)
  const [rosterCount,   setRosterCount]     = useState(0)
  const [statsLoading,  setStatsLoading]    = useState(true)

  // Delete modal
  const [showDeleteModal, setShowDeleteModal]       = useState(false)
  const [deleteConfirmText, setDeleteConfirmText]   = useState('')
  const [deleteLoading, setDeleteLoading]           = useState(false)
  const [deleteError, setDeleteError]               = useState('')

  const isCreator = profile?.user_type === 'creator' || profile?.user_type === 'verified_creator'

  useEffect(() => {
    if (!loading && !user) router.push('/signin')
  }, [user, loading])

  useEffect(() => {
    if (profile) setAvatarUrl(profile.avatar_url ?? null)
  }, [profile])

  useEffect(() => {
    if (user && !loading) {
      if (isCreator) fetchCreatorStats()
      else setStatsLoading(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, loading, isCreator])

  const fetchCreatorStats = async () => {
    if (!user) return
    const startOfMonth = new Date()
    startOfMonth.setDate(1)
    startOfMonth.setHours(0, 0, 0, 0)

    const [{ data: bookings }, { count: rCount }] = await Promise.all([
      supabase
        .from('bookings')
        .select('total_amount')
        .eq('creator_id', user.id)
        .eq('status', 'completed')
        .gte('created_at', startOfMonth.toISOString()),
      supabase
        .from('roster')
        .select('fan_id', { count: 'exact', head: true })
        .eq('creator_id', user.id)
        .in('status', ['trial', 'subscribed']),
    ])

    const total = bookings?.reduce((s: number, b: any) => s + (b.total_amount ?? 0), 0) ?? 0
    setMonthEarnings(total)
    setMonthBookings(bookings?.length ?? 0)
    setRosterCount(rCount ?? 0)
    setStatsLoading(false)
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    if (typeof window !== 'undefined') {
      Object.keys(localStorage)
        .filter(k => k.startsWith('collabx'))
        .forEach(k => localStorage.removeItem(k))
    }
    router.push('/')
  }

  if (loading || !user) return <AuthLoadingScreen />

  if (!profile) return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '14px', color: 'var(--text-muted)', marginBottom: '16px' }}>
          Setting up your profile…
        </p>
        <button
          onClick={() => refreshProfile()}
          style={{ padding: '9px 20px', borderRadius: '9px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer', fontFamily: 'Space Grotesk, sans-serif' }}
        >
          Retry
        </button>
      </div>
    </div>
  )

  const credits = (profile as any).boost_credits ?? 0
  const memberSince = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : '—'

  // Visibility score: paid bookings (×3, cap 60) + has credits (20) + roster (cap 20)
  const visibilityScore = !statsLoading
    ? Math.min(100, Math.min(monthBookings * 3, 60) + (credits > 0 ? 20 : 0) + Math.min(rosterCount, 20))
    : 0

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', paddingBottom: '80px' }}>
      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '24px 16px 0' }}>

        {/* Identity row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '28px' }}>
          <AvatarUpload
            userId={user.id}
            avatarUrl={avatarUrl}
            displayName={profile.display_name}
            onUpload={url => { setAvatarUrl(url); refreshProfile() }}
          />
          <div>
            <h1 style={{
              fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
              fontSize: '20px', color: 'var(--text)', margin: '0 0 4px',
            }}>
              {profile.display_name ?? 'User'}
            </h1>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', margin: 0 }}>
              Member since {memberSince}
            </p>
          </div>
        </div>

        {/* ── CREATOR ONLY ─────────────────────────────────────────────────── */}
        {isCreator && !statsLoading && (
          <>
            {/* Earnings box — teal gradient border */}
            <div style={{
              background: 'linear-gradient(135deg, var(--teal), #2dd4bf, var(--teal))',
              padding: '1.5px', borderRadius: '17.5px', marginBottom: '12px',
            }}>
              <div style={{
                background: 'var(--card)', borderRadius: '16px',
                padding: '20px', textAlign: 'center',
              }}>
                <span style={{
                  fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
                  fontSize: '42px', color: 'var(--teal)', lineHeight: 1, display: 'block',
                }}>
                  ${monthEarnings.toLocaleString()}
                </span>
                <span style={{
                  fontSize: '11px', color: 'var(--text-muted)',
                  fontFamily: 'Space Grotesk, sans-serif',
                  textTransform: 'uppercase', letterSpacing: '0.8px',
                  display: 'block', marginTop: '4px',
                }}>
                  earned this month
                </span>
                <span style={{
                  fontSize: '12px', color: 'var(--text-muted)',
                  fontFamily: 'Space Grotesk, sans-serif', display: 'block', marginTop: '8px',
                }}>
                  {monthBookings} booking{monthBookings !== 1 ? 's' : ''} · {rosterCount} roster member{rosterCount !== 1 ? 's' : ''}
                </span>
              </div>
            </div>

            {/* Visibility score */}
            <div style={{
              background: 'var(--card)', border: '1px solid var(--border)',
              borderRadius: '14px', padding: '16px', marginBottom: '12px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{
                  fontSize: '10px', fontWeight: 500, color: 'var(--text-muted)',
                  fontFamily: 'Space Grotesk, sans-serif', textTransform: 'uppercase', letterSpacing: '0.8px',
                }}>
                  Visibility Score
                </span>
                <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--teal)', fontFamily: 'Space Grotesk, sans-serif' }}>
                  {visibilityScore}/100
                </span>
              </div>
              <div style={{ height: '6px', background: 'var(--border)', borderRadius: '3px', overflow: 'hidden', marginBottom: '8px' }}>
                <div style={{
                  height: '100%', borderRadius: '3px', background: 'var(--teal)',
                  width: `${visibilityScore}%`,
                  transition: 'width 0.7s cubic-bezier(0.34,1.56,0.64,1)',
                }} />
              </div>
              <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif' }}>
                More bookings through CollabX = higher visibility
              </p>
            </div>

            {/* Dashboard + Edit Profile */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '24px' }}>
              <button
                onClick={() => router.push('/dashboard')}
                style={{
                  flex: 1, padding: '12px', borderRadius: '12px', border: 'none',
                  background: 'var(--teal)', color: '#fff',
                  fontFamily: 'Space Grotesk, sans-serif', fontWeight: 500, fontSize: '14px', cursor: 'pointer',
                }}
              >
                Dashboard
              </button>
              <button
                onClick={() => router.push('/creator/profile')}
                style={{
                  flex: 1, padding: '12px', borderRadius: '12px',
                  border: '1px solid var(--border)', background: 'transparent',
                  color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif',
                  fontWeight: 500, fontSize: '14px', cursor: 'pointer',
                }}
              >
                Edit Profile
              </button>
            </div>
          </>
        )}

        {/* ── CREDITS (all users) ──────────────────────────────────────────── */}
        <CreditsSection userId={user.id} balance={credits} />

        {/* ── SETTINGS ─────────────────────────────────────────────────────── */}
        <div style={{ borderTop: '1px solid var(--border)' }}>
          <DarkToggle />
          <div style={{ padding: '14px 0', borderBottom: '1px solid var(--border)' }}>
            <button
              onClick={handleSignOut}
              style={{
                width: '100%', padding: '12px', borderRadius: '10px',
                border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.05)',
                color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif',
                fontWeight: 500, fontSize: '14px', cursor: 'pointer',
              }}
            >
              Sign Out
            </button>
          </div>
          <div style={{ padding: '14px 0' }}>
            <button
              onClick={() => { setShowDeleteModal(true); setDeleteConfirmText(''); setDeleteError('') }}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'Space Grotesk, sans-serif', padding: 0,
              }}
            >
              Delete Account
            </button>
          </div>
        </div>

      </div>

      {/* Delete modal */}
      {showDeleteModal && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
        }}>
          <div style={{
            width: '100%', maxWidth: '400px',
            background: 'var(--card)', borderRadius: '16px',
            border: '1px solid rgba(239,68,68,0.2)', padding: '28px',
          }}>
            <h3 style={{
              fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300,
              fontSize: '22px', color: 'var(--text)', marginBottom: '8px',
            }}>
              Delete your account?
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px', lineHeight: 1.65, fontFamily: 'Space Grotesk, sans-serif' }}>
              This permanently deletes your account and all data. Cannot be undone.
            </p>
            {deleteError && (
              <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '8px', padding: '9px 12px', marginBottom: '14px', fontSize: '13px', color: '#ef4444', fontFamily: 'Space Grotesk, sans-serif' }}>
                {deleteError}
              </div>
            )}
            <label style={{
              display: 'block', fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)',
              marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.8px',
              fontFamily: 'Space Grotesk, sans-serif',
            }}>
              Type DELETE to confirm
            </label>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={e => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              style={{
                width: '100%', padding: '11px 14px', borderRadius: '10px',
                background: 'var(--bg)', border: '1px solid var(--border)',
                fontSize: '14px', color: 'var(--text)',
                fontFamily: 'Space Grotesk, sans-serif', marginBottom: '16px',
              }}
            />
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => setShowDeleteModal(false)}
                style={{
                  flex: 1, padding: '11px', borderRadius: '10px',
                  border: '1px solid var(--border)', background: 'transparent',
                  color: 'var(--text-muted)', fontSize: '13px', cursor: 'pointer',
                  fontFamily: 'Space Grotesk, sans-serif',
                }}
              >
                Cancel
              </button>
              <button
                disabled={deleteConfirmText !== 'DELETE' || deleteLoading}
                onClick={async () => {
                  if (deleteConfirmText !== 'DELETE') return
                  setDeleteLoading(true)
                  setDeleteError('')
                  try {
                    const { data: { session } } = await supabase.auth.getSession()
                    const res = await fetch('/api/account/delete', {
                      method: 'DELETE',
                      headers: { Authorization: `Bearer ${session?.access_token}` },
                    })
                    if (!res.ok) {
                      const { error } = await res.json()
                      setDeleteError(error ?? 'Something went wrong')
                      setDeleteLoading(false)
                      return
                    }
                    await supabase.auth.signOut()
                    router.push('/')
                  } catch {
                    setDeleteError('Network error. Please try again.')
                    setDeleteLoading(false)
                  }
                }}
                style={{
                  flex: 1, padding: '11px', borderRadius: '10px', border: 'none',
                  background: deleteConfirmText === 'DELETE' ? '#ef4444' : 'rgba(239,68,68,0.15)',
                  color: deleteConfirmText === 'DELETE' ? '#fff' : 'rgba(239,68,68,0.35)',
                  fontSize: '13px', fontWeight: 500,
                  cursor: deleteConfirmText === 'DELETE' && !deleteLoading ? 'pointer' : 'not-allowed',
                  opacity: deleteLoading ? 0.6 : 1, fontFamily: 'Space Grotesk, sans-serif',
                }}
              >
                {deleteLoading ? 'Deleting…' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
