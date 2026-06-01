'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/context/AuthContext'

export default function HomePage() {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && user) router.push('/browse')
  }, [user, loading])

  if (loading) return null

  return (
    <div style={{ minHeight: '100vh', background: '#0A0908', color: '#F2EDE6' }}>

      {/* Nav */}
      <nav style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
        height: '58px', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '0 24px',
        background: 'rgba(10,9,8,0.92)', backdropFilter: 'blur(16px)',
        borderBottom: '1px solid #2A2318',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
          <div style={{
            width: '28px', height: '28px', borderRadius: '7px',
            background: 'linear-gradient(135deg,#9A6E3F,#B8895A)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '13px', color: '#fff',
          }}>CX</div>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontWeight: 600, fontSize: '18px', color: '#F2EDE6' }}>
            Collab<span style={{ color: '#B8895A' }}>X</span>
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Link href="/signin" style={{
            padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
            fontWeight: 600, border: '1px solid #3A3025',
            background: 'transparent', color: '#857D73',
          }}>Sign in</Link>
          <Link href="/signup" style={{
            padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
            fontWeight: 600, background: 'linear-gradient(135deg,#9A6E3F,#B8895A)',
            color: '#fff', border: 'none',
          }}>Join Free</Link>
        </div>
      </nav>

      {/* Hero */}
      <div style={{
        minHeight: '88vh', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', textAlign: 'center',
        padding: '80px 24px 40px', position: 'relative', overflow: 'hidden',
      }}>
        {/* Glow */}
        <div style={{
          position: 'absolute', inset: 0, zIndex: 0,
          background: 'radial-gradient(ellipse 60% 50% at 50% 40%, rgba(184,137,90,0.07) 0%, transparent 70%), radial-gradient(ellipse 40% 30% at 80% 80%, rgba(77,158,120,0.04) 0%, transparent 60%)',
          pointerEvents: 'none',
        }} />

        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: '7px',
          padding: '5px 14px', borderRadius: '20px',
          border: '1px solid rgba(184,137,90,0.25)', background: 'rgba(184,137,90,0.06)',
          fontSize: '11px', fontWeight: 600, color: '#B8895A',
          letterSpacing: '0.6px', textTransform: 'uppercase', marginBottom: '22px',
          position: 'relative', zIndex: 1,
        }}>
          ✦ The Creator Booking Marketplace
        </div>

        <h1 style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontSize: 'clamp(52px, 9vw, 96px)',
          fontWeight: 600, lineHeight: 1.02, letterSpacing: '-1.5px',
          marginBottom: '18px', position: 'relative', zIndex: 1,
        }}>
          Book Your<br />
          <em style={{ color: '#B8895A', fontStyle: 'italic' }}>Fav Creators</em>
        </h1>

        <p style={{
          fontSize: 'clamp(14px, 1.8vw, 17px)', color: '#C0B8AE',
          maxWidth: '500px', margin: '0 auto 32px', lineHeight: 1.7,
          position: 'relative', zIndex: 1,
        }}>
          Connect with verified adult creators for private shoots, custom content,
          and exclusive collaborations — safely, privately, on your terms.
        </p>

        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center', position: 'relative', zIndex: 1 }}>
          <Link href="/signup" style={{
            padding: '13px 28px', borderRadius: '12px', fontSize: '15px', fontWeight: 600,
            background: 'linear-gradient(135deg,#9A6E3F,#B8895A)', color: '#fff',
            boxShadow: '0 4px 20px rgba(184,137,90,0.3)',
          }}>
            Get Started Free
          </Link>
          <Link href="/signin" style={{
            padding: '13px 28px', borderRadius: '12px', fontSize: '15px', fontWeight: 600,
            border: '1px solid #3A3025', background: 'transparent', color: '#C0B8AE',
          }}>
            Sign In
          </Link>
        </div>

        {/* Trust pills */}
        <div style={{
          display: 'flex', gap: '18px', marginTop: '30px', flexWrap: 'wrap',
          justifyContent: 'center', position: 'relative', zIndex: 1,
        }}>
          {['🔒 End-to-end encrypted', '💰 Escrow protected', '✦ Verified creators', '👻 Ghost Chat', '🤖 Zero bots'].map(item => (
            <span key={item} style={{ fontSize: '12px', color: '#524C44', display: 'flex', alignItems: 'center', gap: '5px' }}>
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* Guarantee band */}
      <div style={{ borderTop: '1px solid #2A2318', borderBottom: '1px solid #2A2318', background: '#111009', padding: '24px 20px' }}>
        <div style={{ maxWidth: '900px', margin: '0 auto', display: 'flex', justifyContent: 'space-around', flexWrap: 'wrap', gap: '20px' }}>
          {[
            { icon: '🛡️', title: 'Escrow Protected', sub: 'Funds held until shoot verified' },
            { icon: '⚡', title: '~1 Hour Payout', sub: 'Fast release after check-in' },
            { icon: '🔒', title: 'E2E Encrypted', sub: 'All messages encrypted' },
            { icon: '✅', title: '18+ Verified', sub: 'Every user age-verified' },
            { icon: '🤖', title: 'Zero Bots', sub: 'Phone + email verified accounts' },
          ].map(({ icon, title, sub }) => (
            <div key={title} style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
              <div style={{
                width: '40px', height: '40px', borderRadius: '10px', flexShrink: 0,
                background: 'rgba(77,158,120,0.1)', border: '1px solid rgba(77,158,120,0.2)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px',
              }}>{icon}</div>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '1px', color: '#F2EDE6' }}>{title}</div>
                <div style={{ fontSize: '11px', color: '#857D73' }}>{sub}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* How it works */}
      <div style={{ padding: '60px 20px', maxWidth: '900px', margin: '0 auto', textAlign: 'center' }}>
        <div style={{ fontSize: '11px', fontWeight: 600, color: '#B8895A', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: '8px' }}>How It Works</div>
        <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(28px,4vw,42px)', marginBottom: '8px', color: '#F2EDE6' }}>Simple as It Gets</h2>
        <p style={{ color: '#857D73', fontSize: '14px', marginBottom: '40px' }}>From discovery to booking in under 5 minutes.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '20px' }}>
          {[
            { n: '1', title: 'Browse & Discover', desc: 'Explore verified creators filtered by city, content type, and rate.' },
            { n: '2', title: 'Message & Negotiate', desc: 'Chat directly. Use Ghost Mode for sensitive conversations. Submit a bid.' },
            { n: '3', title: 'Book & Pay Securely', desc: 'Full payment upfront — 20% confirms the booking, 80% held in escrow.' },
            { n: '4', title: 'Shoot & Release', desc: 'Both parties check in after the shoot. Creator receives payout within ~1 hour.' },
          ].map(({ n, title, desc }) => (
            <div key={n} style={{ padding: '20px', textAlign: 'center' }}>
              <div style={{
                width: '44px', height: '44px', borderRadius: '50%',
                background: 'linear-gradient(135deg,#9A6E3F,#B8895A)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: 'Cormorant Garamond, serif', fontSize: '18px', fontWeight: 600, color: '#fff',
                margin: '0 auto 13px',
              }}>{n}</div>
              <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '6px', color: '#F2EDE6' }}>{title}</div>
              <div style={{ fontSize: '12px', color: '#857D73', lineHeight: 1.55 }}>{desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div style={{
        padding: '60px 20px', textAlign: 'center',
        background: 'linear-gradient(135deg,#161210,#111009)',
        borderTop: '1px solid #2A2318',
      }}>
        <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(28px,5vw,50px)', marginBottom: '12px', color: '#F2EDE6' }}>
          Ready to Book Your Fav Creator?
        </h2>
        <p style={{ color: '#857D73', fontSize: '13px', marginBottom: '26px', maxWidth: '420px', margin: '0 auto 26px' }}>
          Join creators, fans, and studios on CollabX. Free to join — pay only when you book.
        </p>
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/signup" style={{
            padding: '13px 28px', borderRadius: '12px', fontSize: '15px', fontWeight: 600,
            background: 'linear-gradient(135deg,#9A6E3F,#B8895A)', color: '#fff',
          }}>Join Free</Link>
          <Link href="/signin" style={{
            padding: '13px 28px', borderRadius: '12px', fontSize: '15px', fontWeight: 600,
            border: '1px solid #3A3025', background: 'transparent', color: '#C0B8AE',
          }}>Sign In</Link>
        </div>
      </div>

      {/* Footer */}
      <footer style={{ borderTop: '1px solid #2A2318', background: '#111009', padding: '40px 20px 0' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr', gap: '32px', paddingBottom: '36px' }}>
          <div>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '20px', fontWeight: 600, color: '#F2EDE6', marginBottom: '10px' }}>
              Collab<span style={{ color: '#B8895A' }}>X</span>
            </div>
            <p style={{ fontSize: '12px', color: '#857D73', lineHeight: 1.65, maxWidth: '220px', marginBottom: '14px' }}>
              The professional booking marketplace for adult creators, fans, and studios.
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              {['𝕏', '📸', '🔴'].map((icon, i) => (
                <div key={i} style={{
                  width: '32px', height: '32px', borderRadius: '8px',
                  background: '#1E1915', border: '1px solid #2A2318',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', cursor: 'pointer',
                }}>{icon}</div>
              ))}
            </div>
          </div>
          {[
            { title: 'Platform', links: ['Browse Creators', 'Live Streams', 'How It Works', 'Pricing', 'Escrow Explained'] },
            { title: 'Creators', links: ['Creator Sign Up', 'Get Verified', 'Creator Guide', 'Payout Info', 'Studio Access'] },
            { title: 'Trust & Safety', links: ['Safety Center', 'Privacy Policy', 'Terms of Service', '18 U.S.C. §2257', 'DMCA Policy'] },
            { title: 'Support', links: ['Help Center', 'Contact Us', 'Report an Issue', 'Dispute Center', 'Blog'] },
          ].map(({ title, links }) => (
            <div key={title}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#F2EDE6', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: '12px' }}>{title}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                {links.map(link => (
                  <a key={link} href="#" style={{ fontSize: '12px', color: '#857D73' }}>{link}</a>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div style={{
          maxWidth: '1100px', margin: '0 auto', padding: '16px 0',
          borderTop: '1px solid #2A2318', display: 'flex',
          alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px',
        }}>
          <span style={{ fontSize: '11px', color: '#524C44' }}>© 2025 CollabX Inc. All rights reserved. · For adults 18+ only</span>
          <div style={{ display: 'flex', gap: '14px' }}>
            {['Privacy', 'Terms', 'Cookies', '§2257'].map(link => (
              <a key={link} href="#" style={{ fontSize: '11px', color: '#524C44' }}>{link}</a>
            ))}
          </div>
        </div>
      </footer>
    </div>
  )
}