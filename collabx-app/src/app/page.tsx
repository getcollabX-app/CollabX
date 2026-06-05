'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth, AuthLoadingScreen } from '@/context/AuthContext'

export default function HomePage() {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && user) router.push('/browse')
  }, [user, loading])

  if (loading) return <AuthLoadingScreen />

  return (
    <div className="page-root" style={{ minHeight: '100vh', background: '#0A0908', color: '#F2EDE6' }}>

      {/* Header */}
      <header style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
        height: '56px', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '0 24px',
        background: 'rgba(10,9,8,0.92)', backdropFilter: 'blur(20px)',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{
            width: '26px', height: '26px', borderRadius: '6px', background: '#FFFFFF',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '12px', color: '#0A0908',
          }}>CX</div>
          <span style={{
            fontFamily: 'Cormorant Garamond, serif', fontWeight: 700,
            fontSize: '20px', color: '#F2EDE6', letterSpacing: '-0.5px',
          }}>Collab<span style={{ color: '#FFFFFF', fontStyle: 'italic' }}>X</span></span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Link href="/signin" style={{
            padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
            fontWeight: 500, border: '1px solid rgba(255,255,255,0.12)',
            background: 'transparent', color: 'rgba(255,255,255,0.7)',
          }}>Sign in</Link>
          <Link href="/signup" style={{
            padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
            fontWeight: 600, background: '#FFFFFF', color: '#0A0908',
          }}>Join Free</Link>
        </div>
      </header>

      {/* ── Hero ─────────────────────────────────────────────────── */}
      <div style={{
        minHeight: '100vh', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', textAlign: 'center',
        padding: '56px 24px 80px', position: 'relative', overflow: 'hidden',
      }}>
        <div className="hero-shimmer" style={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none' }} />
        <div style={{
          position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none',
          background: 'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(255,255,255,0.03) 0%, transparent 70%)',
        }} />

        <div className="fade-up" style={{
          display: 'inline-flex', alignItems: 'center',
          padding: '5px 14px', borderRadius: '20px',
          border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)',
          fontSize: '11px', fontWeight: 600, color: 'rgba(255,255,255,0.6)',
          letterSpacing: '1px', textTransform: 'uppercase', marginBottom: '28px',
          position: 'relative', zIndex: 1, fontFamily: 'Space Grotesk, sans-serif',
        }}>
          The Creator Booking Marketplace
        </div>

        <h1 className="fade-up-1" style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontSize: 'clamp(72px, 13vw, 140px)',
          fontWeight: 600, lineHeight: 0.92, letterSpacing: '-3px',
          marginBottom: '28px', position: 'relative', zIndex: 1, color: '#F2EDE6',
        }}>
          Book Your<br />
          <em style={{ color: '#FFFFFF', fontStyle: 'italic' }}>Fav Creators</em>
        </h1>

        <p className="fade-up-2" style={{
          fontSize: 'clamp(15px, 1.8vw, 18px)', color: 'rgba(242,237,230,0.65)',
          maxWidth: '460px', margin: '0 auto 36px', lineHeight: 1.75,
          position: 'relative', zIndex: 1, fontFamily: 'Space Grotesk, sans-serif',
        }}>
          Connect with verified adult creators for private shoots, custom
          content, and exclusive collaborations — on your terms.
        </p>

        <div className="fade-up-3" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center', position: 'relative', zIndex: 1 }}>
          <Link href="/signup" style={{
            padding: '15px 36px', borderRadius: '12px', fontSize: '15px', fontWeight: 600,
            background: '#FFFFFF', color: '#0A0908', boxShadow: '0 2px 28px rgba(255,255,255,0.14)',
            fontFamily: 'Space Grotesk, sans-serif',
          }}>Get Started Free</Link>
          <Link href="/signin" style={{
            padding: '15px 36px', borderRadius: '12px', fontSize: '15px', fontWeight: 500,
            border: '1px solid rgba(255,255,255,0.14)', background: 'transparent',
            color: 'rgba(242,237,230,0.75)', fontFamily: 'Space Grotesk, sans-serif',
          }}>Sign In</Link>
        </div>
      </div>

      {/* ── Why CollabX ──────────────────────────────────────────── */}
      <div style={{ padding: '80px 20px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{ maxWidth: '960px', margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: '48px' }}>
            <div style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>Why CollabX</div>
            <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(34px,4vw,52px)', fontWeight: 600, color: '#F2EDE6' }}>
              Built for trust.<br /><em style={{ color: 'rgba(255,255,255,0.7)' }}>Built for creators.</em>
            </h2>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '2px' }}>
            {[
              { icon: '🛡', title: 'Verified Creators', desc: 'Every creator goes through email, social, and ID verification before listing. You know exactly who you\'re booking.' },
              { icon: '🔒', title: 'Escrow Protection', desc: '20% confirms the booking. 80% held safely until both parties confirm the shoot happened. No disputes. No stress.' },
              { icon: '👻', title: 'Ghost Chat', desc: 'Need privacy? Activate Ghost Session — messages are never saved, never logged, and vanish the moment the session ends.', ghost: true },
            ].map(({ icon, title, desc, ghost }, i) => (
              <div key={title} className={`fade-up-${i + 1}`} style={{
                padding: '36px 32px', background: '#111010',
                border: `1px solid ${ghost ? 'rgba(155,111,232,0.18)' : 'rgba(255,255,255,0.06)'}`,
              }}>
                <div style={{ fontSize: '28px', marginBottom: '16px' }}>{icon}</div>
                <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '22px', fontWeight: 600, color: '#F2EDE6', marginBottom: '10px' }}>{title}</div>
                <div style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', lineHeight: 1.75, fontFamily: 'Space Grotesk, sans-serif' }}>{desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── How it works ─────────────────────────────────────────── */}
      <div style={{ padding: '80px 20px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{ maxWidth: '900px', margin: '0 auto', textAlign: 'center' }}>
          <div style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '10px', fontFamily: 'Space Grotesk, sans-serif' }}>How It Works</div>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(32px,4vw,50px)', marginBottom: '48px', color: '#F2EDE6', fontWeight: 600 }}>
            From browse to booked<br /><em style={{ color: 'rgba(255,255,255,0.7)' }}>in under 5 minutes</em>
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '2px' }}>
            {[
              { n: '01', title: 'Create Profile', desc: 'Sign up and set up your profile in minutes. Creators list services and rates. Fans browse immediately.' },
              { n: '02', title: 'Get Discovered', desc: 'Verified creators appear in browse. Fans filter by location, category, and availability.' },
              { n: '03', title: 'Get Booked', desc: 'Book and pay with escrow protection. 20% secures it. 80% releases after the shoot. Both sides win.' },
            ].map(({ n, title, desc }, i) => (
              <div key={n} className={`fade-up-${i + 1}`} style={{
                padding: '32px 24px', background: '#111010',
                border: '1px solid rgba(255,255,255,0.06)', textAlign: 'left',
              }}>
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
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(38px,5vw,64px)', fontWeight: 600, color: '#F2EDE6', marginBottom: '16px', lineHeight: 0.95 }}>
            List for free.<br /><em style={{ color: 'rgba(255,255,255,0.7)' }}>Get booked.</em>
          </h2>
          <p style={{ fontSize: '15px', color: 'rgba(242,237,230,0.65)', marginBottom: '32px', lineHeight: 1.75, fontFamily: 'Space Grotesk, sans-serif' }}>
            Set your rates, define your services, and start accepting bookings. CollabX handles payments and trust — so you can focus on your work.
          </p>
          <Link href="/signup" style={{
            display: 'inline-block', padding: '15px 40px', borderRadius: '12px',
            fontSize: '15px', fontWeight: 600, background: '#FFFFFF', color: '#0A0908',
            fontFamily: 'Space Grotesk, sans-serif', boxShadow: '0 2px 28px rgba(255,255,255,0.12)',
          }}>
            Join as a Creator — It&apos;s Free
          </Link>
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

      {/* ── Final CTA ────────────────────────────────────────────── */}
      <div style={{ padding: '80px 20px', textAlign: 'center', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(32px,5vw,56px)', marginBottom: '14px', color: '#F2EDE6', fontWeight: 600 }}>Ready to start?</h2>
        <p style={{ color: 'rgba(242,237,230,0.65)', fontSize: '15px', marginBottom: '28px', maxWidth: '360px', margin: '0 auto 28px', lineHeight: 1.7, fontFamily: 'Space Grotesk, sans-serif' }}>
          Free to join. Pay only when you book.
        </p>
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/signup" style={{ padding: '14px 32px', borderRadius: '12px', fontSize: '14px', fontWeight: 600, background: '#FFFFFF', color: '#0A0908', fontFamily: 'Space Grotesk, sans-serif' }}>Join Free</Link>
          <Link href="/signin" style={{ padding: '14px 32px', borderRadius: '12px', fontSize: '14px', fontWeight: 500, border: '1px solid rgba(255,255,255,0.14)', background: 'transparent', color: 'rgba(242,237,230,0.75)', fontFamily: 'Space Grotesk, sans-serif' }}>Sign In</Link>
        </div>
      </div>

      {/* ── Footer ───────────────────────────────────────────────── */}
      <footer style={{ borderTop: '1px solid rgba(255,255,255,0.06)', padding: '48px 20px 32px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr', gap: '32px', paddingBottom: '36px' }}>
          <div>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '22px', fontWeight: 700, color: '#F2EDE6', marginBottom: '10px', letterSpacing: '-0.5px' }}>
              Collab<span style={{ color: '#FFFFFF', fontStyle: 'italic' }}>X</span>
            </div>
            <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.55)', lineHeight: 1.7, maxWidth: '220px', marginBottom: '14px', fontFamily: 'Space Grotesk, sans-serif' }}>
              The professional booking marketplace for creators, fans, and studios.
            </p>
          </div>
          {[
            { title: 'Platform', links: ['Browse Creators', 'How It Works', 'Pricing', 'Escrow Explained'] },
            { title: 'Creators', links: ['Creator Sign Up', 'Get Verified', 'Creator Guide', 'Payout Info'] },
            { title: 'Trust & Safety', links: ['Safety Center', 'Privacy Policy', 'Terms of Service', '18 U.S.C. §2257'] },
            { title: 'Support', links: ['Help Center', 'Contact Us', 'Report an Issue', 'Dispute Center'] },
          ].map(({ title, links }) => (
            <div key={title}>
              <div style={{ fontSize: '10px', fontWeight: 700, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '14px', fontFamily: 'Space Grotesk, sans-serif' }}>{title}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                {links.map(link => <a key={link} href="#" style={{ fontSize: '12px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>{link}</a>)}
              </div>
            </div>
          ))}
        </div>
        <div style={{ maxWidth: '1100px', margin: '0 auto', paddingTop: '20px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <span style={{ fontSize: '11px', color: 'rgba(242,237,230,0.35)', fontFamily: 'Space Grotesk, sans-serif' }}>© 2025 CollabX Inc. All rights reserved. · For adults 18+ only</span>
          <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
            {['Privacy', 'Terms', 'Cookies', '§2257'].map(link => <a key={link} href="#" style={{ fontSize: '11px', color: 'rgba(242,237,230,0.35)', fontFamily: 'Space Grotesk, sans-serif' }}>{link}</a>)}
            <a href="/studio" style={{ fontSize: '11px', color: 'rgba(242,237,230,0.5)', borderLeft: '1px solid rgba(255,255,255,0.08)', paddingLeft: '20px', fontFamily: 'Space Grotesk, sans-serif' }}>Studio &amp; Brand Access →</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
