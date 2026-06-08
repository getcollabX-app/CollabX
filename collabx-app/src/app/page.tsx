'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

const BG_GRADIENTS = [
  'linear-gradient(135deg,#1A1A2E,#16213E)',
  'linear-gradient(135deg,#1A1A1A,#2D1B2E)',
  'linear-gradient(135deg,#0D1B2A,#1B2838)',
  'linear-gradient(135deg,#1A0A0A,#2E1414)',
  'linear-gradient(135deg,#0A1A0A,#142E14)',
  'linear-gradient(135deg,#1A1A0A,#2E2E14)',
  'linear-gradient(135deg,#1A0A1A,#2E142E)',
  'linear-gradient(135deg,#0A1A1A,#14282E)',
]

export default function HomePage() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const [creators, setCreators] = useState<any[]>([])
  const [loadingCreators, setLoadingCreators] = useState(true)

  useEffect(() => {
    if (!loading && user) router.push('/browse')
  }, [user, loading])

  useEffect(() => {
    fetchCreators()
  }, [])

  const fetchCreators = async () => {
    const { data } = await supabase
      .from('creator_listings')
      .select('*, profile:profiles(*)')
      .eq('visible', true)
      .limit(24)
    if (data) setCreators(data)
    setLoadingCreators(false)
  }

  const goSignup = () => router.push('/signup')

  if (loading) return <AuthLoadingScreen />

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908', color: '#F2EDE6' }}>

      {/* ── Frosted glass top bar ─────────────────────────────── */}
      <header style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
        height: '56px', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '0 24px',
        background: 'rgba(10,9,8,0.88)', backdropFilter: 'blur(20px)',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
      }}>
        {/* Left: tagline */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '24px', height: '24px', borderRadius: '6px', background: '#FFFFFF',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '11px', color: '#0A0908',
            }}>CX</div>
            <span style={{ fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '18px', color: '#F2EDE6', letterSpacing: '-0.4px' }}>
              Collab<span style={{ color: '#FFFFFF', fontStyle: 'italic' }}>X</span>
            </span>
          </div>
          <span style={{ fontSize: '12px', color: 'rgba(242,237,230,0.45)', fontFamily: 'Space Grotesk, sans-serif', display: 'none' }} className="tagline-desktop">
            Discover and book verified creators
          </span>
        </div>

        {/* Right: auth buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Link href="/signin" style={{
            padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
            fontWeight: 500, border: '1px solid rgba(255,255,255,0.12)',
            background: 'transparent', color: 'rgba(255,255,255,0.7)',
          }}>Sign In</Link>
          <Link href="/signup" style={{
            padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
            fontWeight: 600, background: '#FFFFFF', color: '#0A0908',
          }}>Join Free</Link>
        </div>
      </header>

      {/* ── Hero: creator grid ────────────────────────────────── */}
      <div style={{ paddingTop: '80px', paddingBottom: '16px' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '0 16px' }}>

          {/* Headline */}
          <div style={{ textAlign: 'center', marginBottom: '36px' }}>
            <div style={{
              display: 'inline-flex', alignItems: 'center', padding: '5px 14px',
              borderRadius: '20px', border: '1px solid rgba(255,255,255,0.12)',
              background: 'rgba(255,255,255,0.04)', fontSize: '10px', fontWeight: 600,
              color: 'rgba(255,255,255,0.55)', letterSpacing: '1.2px', textTransform: 'uppercase',
              marginBottom: '20px', fontFamily: 'Space Grotesk, sans-serif',
            }}>
              The Creator Booking Marketplace
            </div>
            <h1 style={{
              fontFamily: 'Cormorant Garamond, serif',
              fontSize: 'clamp(44px,8vw,96px)',
              fontWeight: 600, lineHeight: 0.95, letterSpacing: '-2px',
              color: '#F2EDE6', marginBottom: '18px',
            }}>
              Book Your<br />
              <em style={{ color: '#FFFFFF', fontStyle: 'italic' }}>Fav Creators</em>
            </h1>
            <p style={{
              fontSize: 'clamp(14px,1.6vw,16px)', color: 'rgba(242,237,230,0.6)',
              maxWidth: '400px', margin: '0 auto 28px', lineHeight: 1.7,
              fontFamily: 'Space Grotesk, sans-serif',
            }}>
              Connect with verified adult creators for private shoots,
              custom content, and exclusive collaborations.
            </p>
            <button
              onClick={goSignup}
              style={{
                padding: '13px 32px', borderRadius: '12px', fontSize: '14px', fontWeight: 600,
                background: '#FFFFFF', color: '#0A0908', border: 'none', cursor: 'pointer',
                fontFamily: 'Space Grotesk, sans-serif',
                boxShadow: '0 2px 24px rgba(255,255,255,0.12)',
              }}
            >
              Get Started Free
            </button>
          </div>

          {/* Creator grid */}
          {loadingCreators ? (
            <div className="browse-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '8px' }}>
              {[...Array(12)].map((_, i) => (
                <div key={i} style={{ borderRadius: '12px', overflow: 'hidden' }}>
                  <div className="skeleton" style={{ aspectRatio: '3/4' }} />
                </div>
              ))}
            </div>
          ) : creators.length > 0 ? (
            <div style={{ position: 'relative' }}>
              <div className="browse-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '8px' }}>
                {creators.map((creator, idx) => {
                  const p = creator.profile
                  const bg = BG_GRADIENTS[idx % BG_GRADIENTS.length]
                  const isVerified = p?.user_type === 'verified_creator'

                  return (
                    <div
                      key={creator.id}
                      className="card-lift"
                      onClick={goSignup}
                      style={{ borderRadius: '12px', overflow: 'hidden', background: '#111010', cursor: 'pointer', border: '1px solid rgba(255,255,255,0.07)' }}
                    >
                      {/* Cover */}
                      <div style={{ aspectRatio: '3/4', position: 'relative', background: bg, overflow: 'hidden' }}>
                        {/* Initials watermark - always visible */}
                        <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-60%)', fontFamily: 'Cormorant Garamond, serif', fontSize: '64px', fontWeight: 600, color: 'rgba(255,255,255,0.06)', userSelect: 'none', pointerEvents: 'none' }}>
                          {p?.display_name?.[0]?.toUpperCase() ?? '?'}
                        </div>

                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '55%', background: 'linear-gradient(to top, rgba(10,9,8,0.96) 0%, rgba(10,9,8,0.5) 55%, transparent 100%)' }} />

                        {/* Name + rate — blurred for logged-out */}
                        <div style={{ position: 'absolute', bottom: '10px', left: '12px', right: '12px', filter: 'blur(5px)', userSelect: 'none' }}>
                          <div style={{ fontSize: '13px', fontWeight: 700, color: '#FFFFFF', marginBottom: '1px', fontFamily: 'Space Grotesk, sans-serif' }}>
                            {p?.display_name ?? 'Creator'}
                          </div>
                          {p?.base_rate && (
                            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.8)', fontFamily: 'Space Grotesk, sans-serif' }}>
                              ${p.base_rate}/session
                            </div>
                          )}
                        </div>

                        {/* Badges — always visible */}
                        <div style={{ position: 'absolute', top: '8px', left: '8px', display: 'flex', gap: '4px' }}>
                          {isVerified && (
                            <span style={{ background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(8px)', color: '#FFFFFF', fontSize: '9px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.2)', fontFamily: 'Space Grotesk, sans-serif' }}>
                              Verified
                            </span>
                          )}
                          {creator.accept_bookings && (
                            <span style={{ display: 'flex', alignItems: 'center', gap: '3px', background: 'rgba(74,222,128,0.15)', backdropFilter: 'blur(8px)', color: '#4ADE80', fontSize: '9px', fontWeight: 700, padding: '2px 7px', borderRadius: '20px', border: '1px solid rgba(74,222,128,0.25)', fontFamily: 'Space Grotesk, sans-serif' }}>
                              <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#4ADE80', display: 'inline-block' }} />
                              Available
                            </span>
                          )}
                        </div>

                        {/* Lock icon overlay */}
                        <div style={{ position: 'absolute', top: '8px', right: '8px', width: '26px', height: '26px', borderRadius: '50%', background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                          </svg>
                        </div>
                      </div>

                      {/* Footer — location blurred */}
                      <div style={{ padding: '10px 12px 12px' }}>
                        <div style={{ fontSize: '11px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif', filter: 'blur(4px)', userSelect: 'none' }}>
                          {p?.location ?? p?.city ?? 'Location'}
                          {p?.travel_willing && ' · Travels'}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Sign-up gradient overlay at bottom of grid */}
              <div style={{
                position: 'absolute', bottom: 0, left: 0, right: 0, height: '200px',
                background: 'linear-gradient(to top, #0A0908 0%, #0A0908 20%, transparent 100%)',
                display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
                paddingBottom: '24px', pointerEvents: 'none',
              }}>
                <button
                  onClick={goSignup}
                  style={{
                    padding: '13px 36px', borderRadius: '12px', fontSize: '14px', fontWeight: 600,
                    background: '#FFFFFF', color: '#0A0908', border: 'none', cursor: 'pointer',
                    fontFamily: 'Space Grotesk, sans-serif', pointerEvents: 'all',
                    boxShadow: '0 4px 32px rgba(0,0,0,0.6)',
                  }}
                >
                  Sign up to see profiles — it&apos;s free
                </button>
              </div>
            </div>
          ) : (
            /* Empty state — no creators yet */
            <div style={{ textAlign: 'center', padding: '60px 20px' }}>
              <p style={{ fontSize: '15px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif', marginBottom: '20px' }}>
                Be one of the first creators on CollabX.
              </p>
              <Link href="/signup" style={{ padding: '12px 28px', borderRadius: '10px', background: '#FFFFFF', color: '#0A0908', fontSize: '13px', fontWeight: 600, fontFamily: 'Space Grotesk, sans-serif' }}>
                List for free →
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* ── Why CollabX ──────────────────────────────────────────── */}
      <div style={{ padding: '80px 20px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{ maxWidth: '960px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: '48px' }}>
            <div style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>Why CollabX</div>
            <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(32px,4vw,52px)', fontWeight: 600, color: '#F2EDE6' }}>
              Built for trust.<br /><em style={{ color: 'rgba(255,255,255,0.7)' }}>Built for creators.</em>
            </h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '2px' }}>
            {[
              { icon: '🛡', title: 'Verified Creators', desc: 'Every creator goes through email, social, and ID verification before listing. You know exactly who you\'re booking.' },
              { icon: '🔒', title: 'Escrow Protection', desc: '20% confirms the booking. 80% held safely until both parties confirm the shoot happened. No disputes. No stress.' },
              { icon: '👻', title: 'Ghost Chat', desc: 'Need privacy? Activate Ghost Session — messages are never saved, never logged, and vanish the moment the session ends.', ghost: true },
            ].map(({ icon, title, desc, ghost }, i) => (
              <div key={title} className={`fade-up-${i + 1}`} style={{ padding: '36px 32px', background: '#111010', border: `1px solid ${ghost ? 'rgba(155,111,232,0.18)' : 'rgba(255,255,255,0.06)'}` }}>
                <div style={{ fontSize: '28px', marginBottom: '16px' }}>{icon}</div>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '22px', fontWeight: 600, color: '#F2EDE6', marginBottom: '10px' }}>{title}</div>
                <div style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', lineHeight: 1.75, fontFamily: 'Space Grotesk, sans-serif' }}>{desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── How It Works ─────────────────────────────────────────── */}
      <div style={{ padding: '80px 20px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{ maxWidth: '900px', margin: '0 auto', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>How It Works</div>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(30px,4vw,50px)', marginBottom: '48px', color: '#F2EDE6', fontWeight: 600 }}>
            From browse to booked<br /><em style={{ color: 'rgba(255,255,255,0.7)' }}>in under 5 minutes</em>
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '2px' }}>
            {[
              { n: '01', title: 'Create Profile', desc: 'Sign up and set up your profile in minutes. Creators list services and rates. Fans browse immediately.' },
              { n: '02', title: 'Get Discovered', desc: 'Verified creators appear in browse. Fans filter by location, category, and availability.' },
              { n: '03', title: 'Get Booked', desc: 'Book and pay with escrow protection. 20% secures it. 80% releases after the shoot. Both sides win.' },
            ].map(({ n, title, desc }, i) => (
              <div key={n} className={`fade-up-${i + 1}`} style={{ padding: '32px 24px', background: '#111010', border: '1px solid rgba(255,255,255,0.06)', textAlign: 'left' }}>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '44px', fontWeight: 300, color: 'rgba(255,255,255,0.1)', marginBottom: '18px', lineHeight: 1 }}>{n}</div>
                <div style={{ fontSize: '15px', fontWeight: 600, marginBottom: '8px', color: '#F2EDE6', fontFamily: 'Space Grotesk, sans-serif' }}>{title}</div>
                <div style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', lineHeight: 1.7, fontFamily: 'Space Grotesk, sans-serif' }}>{desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Creator CTA ──────────────────────────────────────────── */}
      <div style={{ padding: '80px 20px', borderTop: '1px solid rgba(255,255,255,0.06)', background: 'linear-gradient(180deg,#0A0908 0%,#111010 100%)' }}>
        <div style={{ maxWidth: '640px', margin: '0 auto', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '12px', fontFamily: 'Space Grotesk, sans-serif' }}>Are you a creator?</div>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(36px,5vw,64px)', fontWeight: 600, color: '#F2EDE6', marginBottom: '16px', lineHeight: 0.95 }}>
            List for free.<br /><em style={{ color: 'rgba(255,255,255,0.7)' }}>Get booked.</em>
          </h2>
          <p style={{ fontSize: '15px', color: 'rgba(242,237,230,0.65)', marginBottom: '32px', lineHeight: 1.75, fontFamily: 'Space Grotesk, sans-serif' }}>
            Set your rates, define your services, and start accepting bookings. CollabX handles payments and trust — so you can focus on your work.
          </p>
          <button
            onClick={goSignup}
            style={{
              padding: '15px 40px', borderRadius: '12px', fontSize: '15px', fontWeight: 600,
              background: '#FFFFFF', color: '#0A0908', border: 'none', cursor: 'pointer',
              fontFamily: 'Space Grotesk, sans-serif', boxShadow: '0 2px 28px rgba(255,255,255,0.12)',
            }}
          >
            Join as a Creator — It&apos;s Free
          </button>
          <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.45)', marginTop: '14px', fontFamily: 'Space Grotesk, sans-serif' }}>
            No upfront cost · 8% commission only when you earn
          </p>
        </div>
      </div>

      {/* ── Marquee ticker ───────────────────────────────────────── */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.05)', padding: '12px 0', overflow: 'hidden' }}>
        <div className="ticker-track">
          {[...Array(2)].map((_, r) => (
            <span key={r} style={{ display: 'flex', gap: '0' }}>
              {['Verified Creators', 'Escrow Protected', 'Ghost Chat', 'Global Bookings', 'Instant Payouts', 'Zero Bots', 'Private & Secure'].map(item => (
                <span key={item} style={{ display: 'inline-flex', alignItems: 'center', gap: '16px', padding: '0 32px', fontSize: '11px', fontWeight: 500, color: 'rgba(255,255,255,0.22)', letterSpacing: '1.2px', textTransform: 'uppercase', fontFamily: 'Space Grotesk, sans-serif', whiteSpace: 'nowrap' }}>
                  <span style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'inline-block', flexShrink: 0 }} />
                  {item}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* ── Footer ───────────────────────────────────────────────── */}
      <footer style={{ borderTop: '1px solid rgba(255,255,255,0.06)', padding: '32px 20px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '18px', fontWeight: 700, color: '#F2EDE6', letterSpacing: '-0.4px' }}>
            Collab<span style={{ color: '#FFFFFF', fontStyle: 'italic' }}>X</span>
          </span>
          <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
            {['Privacy', 'Terms', 'Cookies', '§2257'].map(link => (
              <a key={link} href="#" style={{ fontSize: '11px', color: 'rgba(242,237,230,0.35)', fontFamily: 'Space Grotesk, sans-serif' }}>{link}</a>
            ))}
            <a href="/studio" style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', borderLeft: '1px solid rgba(255,255,255,0.08)', paddingLeft: '20px', fontFamily: 'Space Grotesk, sans-serif' }}>Studio &amp; Brand Access →</a>
          </div>
          <span style={{ fontSize: '11px', color: 'rgba(242,237,230,0.25)', fontFamily: 'Space Grotesk, sans-serif' }}>© 2025 CollabX Inc. · 18+ only</span>
        </div>
      </footer>
    </div>
  )
}
