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

      {/* Header — logo only */}
      <header style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
        height: '56px', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '0 24px',
        background: 'rgba(10,9,8,0.9)', backdropFilter: 'blur(20px)',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
          <div style={{
            width: '28px', height: '28px', borderRadius: '7px',
            background: '#FFFFFF',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: 'Cormorant Garamond, serif', fontWeight: 700,
            fontSize: '13px', color: '#0A0908',
          }}>CX</div>
          <span style={{
            fontFamily: 'Cormorant Garamond, serif', fontWeight: 600,
            fontSize: '18px', color: '#F2EDE6',
          }}>Collab<span style={{ color: '#FFFFFF' }}>X</span></span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Link href="/signin" style={{
            padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
            fontWeight: 500, border: '1px solid rgba(255,255,255,0.12)',
            background: 'transparent', color: 'rgba(255,255,255,0.6)',
          }}>Sign in</Link>
          <Link href="/signup" style={{
            padding: '7px 16px', borderRadius: '9px', fontSize: '13px',
            fontWeight: 600, background: '#FFFFFF',
            color: '#0A0908', border: 'none',
          }}>Join Free</Link>
        </div>
      </header>

      {/* Hero */}
      <div style={{
        minHeight: '100vh', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', textAlign: 'center',
        padding: '56px 24px 60px', position: 'relative', overflow: 'hidden',
      }}>
        {/* Subtle radial glow */}
        <div style={{
          position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none',
          background: 'radial-gradient(ellipse 55% 45% at 50% 50%, rgba(255,255,255,0.03) 0%, transparent 70%)',
        }} />

        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: '7px',
          padding: '5px 14px', borderRadius: '20px',
          border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)',
          fontSize: '11px', fontWeight: 600, color: 'rgba(255,255,255,0.5)',
          letterSpacing: '1px', textTransform: 'uppercase', marginBottom: '28px',
          position: 'relative', zIndex: 1,
        }}>
          The Creator Booking Marketplace
        </div>

        <h1 style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontSize: 'clamp(56px, 10vw, 108px)',
          fontWeight: 600, lineHeight: 0.96, letterSpacing: '-2px',
          marginBottom: '24px', position: 'relative', zIndex: 1,
          color: '#F2EDE6',
        }}>
          Book Your<br />
          <em style={{ color: '#FFFFFF', fontStyle: 'italic' }}>Fav Creators</em>
        </h1>

        <p style={{
          fontSize: 'clamp(14px, 1.8vw, 17px)', color: 'rgba(242,237,230,0.55)',
          maxWidth: '440px', margin: '0 auto 36px', lineHeight: 1.75,
          position: 'relative', zIndex: 1,
          fontFamily: 'Space Grotesk, sans-serif',
        }}>
          Connect with verified adult creators for private shoots, custom
          content, and exclusive collaborations — on your terms.
        </p>

        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center', position: 'relative', zIndex: 1 }}>
          <Link href="/signup" style={{
            padding: '14px 32px', borderRadius: '12px', fontSize: '15px', fontWeight: 600,
            background: '#FFFFFF', color: '#0A0908',
            boxShadow: '0 2px 24px rgba(255,255,255,0.12)',
          }}>
            Get Started Free
          </Link>
          <Link href="/signin" style={{
            padding: '14px 32px', borderRadius: '12px', fontSize: '15px', fontWeight: 500,
            border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: 'rgba(242,237,230,0.7)',
          }}>
            Sign In
          </Link>
        </div>
      </div>

      {/* How it works */}
      <div style={{ padding: '80px 20px', maxWidth: '900px', margin: '0 auto', textAlign: 'center' }}>
        <div style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '1.5px', marginBottom: '12px' }}>How It Works</div>
        <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(30px,4vw,46px)', marginBottom: '48px', color: '#F2EDE6', fontWeight: 600 }}>Simple as It Gets</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '2px' }}>
          {[
            { n: '01', title: 'Browse & Discover', desc: 'Explore verified creators by city, content type, and rate.' },
            { n: '02', title: 'Message & Negotiate', desc: 'Chat directly. Use Ghost Session for sensitive conversations.' },
            { n: '03', title: 'Book & Pay', desc: 'Full payment upfront. 20% confirms. 80% held until shoot day.' },
            { n: '04', title: 'Shoot & Release', desc: 'Both parties confirm. Creator gets paid within the hour.' },
          ].map(({ n, title, desc }) => (
            <div key={n} style={{
              padding: '28px 24px',
              background: '#111010',
              border: '1px solid rgba(255,255,255,0.06)',
              textAlign: 'left',
            }}>
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '36px', fontWeight: 300, color: 'rgba(255,255,255,0.12)', marginBottom: '16px', lineHeight: 1 }}>{n}</div>
              <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '8px', color: '#F2EDE6' }}>{title}</div>
              <div style={{ fontSize: '13px', color: 'rgba(242,237,230,0.45)', lineHeight: 1.6 }}>{desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div style={{
        padding: '80px 20px', textAlign: 'center',
        borderTop: '1px solid rgba(255,255,255,0.06)',
      }}>
        <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(30px,5vw,54px)', marginBottom: '16px', color: '#F2EDE6', fontWeight: 600 }}>
          Ready?
        </h2>
        <p style={{ color: 'rgba(242,237,230,0.4)', fontSize: '14px', marginBottom: '28px', maxWidth: '380px', margin: '0 auto 28px', lineHeight: 1.7 }}>
          Free to join. Pay only when you book.
        </p>
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/signup" style={{
            padding: '13px 28px', borderRadius: '12px', fontSize: '14px', fontWeight: 600,
            background: '#FFFFFF', color: '#0A0908',
          }}>Join Free</Link>
          <Link href="/signin" style={{
            padding: '13px 28px', borderRadius: '12px', fontSize: '14px', fontWeight: 500,
            border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: 'rgba(242,237,230,0.6)',
          }}>Sign In</Link>
        </div>
      </div>

      {/* Footer */}
      <footer style={{ borderTop: '1px solid rgba(255,255,255,0.06)', padding: '48px 20px 32px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr', gap: '32px', paddingBottom: '36px' }}>
          <div>
            <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '20px', fontWeight: 600, color: '#F2EDE6', marginBottom: '10px' }}>
              Collab<span style={{ color: '#FFFFFF' }}>X</span>
            </div>
            <p style={{ fontSize: '12px', color: 'rgba(242,237,230,0.35)', lineHeight: 1.7, maxWidth: '220px', marginBottom: '14px' }}>
              The professional booking marketplace for adult creators, fans, and studios.
            </p>
          </div>
          {[
            { title: 'Platform', links: ['Browse Creators', 'How It Works', 'Pricing', 'Escrow Explained'] },
            { title: 'Creators', links: ['Creator Sign Up', 'Get Verified', 'Creator Guide', 'Payout Info'] },
            { title: 'Trust & Safety', links: ['Safety Center', 'Privacy Policy', 'Terms of Service', '18 U.S.C. §2257'] },
            { title: 'Support', links: ['Help Center', 'Contact Us', 'Report an Issue', 'Dispute Center'] },
          ].map(({ title, links }) => (
            <div key={title}>
              <div style={{ fontSize: '10px', fontWeight: 700, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '14px' }}>{title}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                {links.map(link => (
                  <a key={link} href="#" style={{ fontSize: '12px', color: 'rgba(242,237,230,0.4)' }}>{link}</a>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div style={{
          maxWidth: '1100px', margin: '0 auto', paddingTop: '20px',
          borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex',
          alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px',
        }}>
          <span style={{ fontSize: '11px', color: 'rgba(242,237,230,0.25)' }}>© 2025 CollabX Inc. All rights reserved. · For adults 18+ only</span>
          <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
            {['Privacy', 'Terms', 'Cookies', '§2257'].map(link => (
              <a key={link} href="#" style={{ fontSize: '11px', color: 'rgba(242,237,230,0.25)' }}>{link}</a>
            ))}
            <a href="/studio" style={{ fontSize: '11px', color: 'rgba(242,237,230,0.4)', borderLeft: '1px solid rgba(255,255,255,0.08)', paddingLeft: '20px' }}>
              Studio &amp; Brand Access →
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
