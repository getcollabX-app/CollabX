'use client'

import Link from 'next/link'

export default function StudioLandingPage() {
  return (
    <div style={{ minHeight: '100vh', background: '#0A0908', color: '#F2EDE6' }}>

      {/* Header */}
      <header style={{
        position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100,
        height: '56px', display: 'flex', alignItems: 'center',
        justifyContent: 'space-between', padding: '0 32px',
        background: 'rgba(10,9,8,0.92)', backdropFilter: 'blur(20px)',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
      }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{
            width: '28px', height: '28px', borderRadius: '7px', background: '#FFFFFF',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontFamily: 'Cormorant Garamond, serif', fontWeight: 700, fontSize: '13px', color: '#0A0908',
          }}>CX</div>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontWeight: 600, fontSize: '18px' }}>
            Collab<span style={{ color: '#FFFFFF' }}>X</span>
          </span>
          <span style={{
            fontSize: '10px', fontWeight: 600, letterSpacing: '1.5px', textTransform: 'uppercase',
            color: 'rgba(255,255,255,0.3)', fontFamily: 'Space Grotesk, sans-serif',
            borderLeft: '1px solid rgba(255,255,255,0.12)', paddingLeft: '10px', marginLeft: '2px',
          }}>Studio</span>
        </Link>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Link href="/signin" style={{
            fontSize: '13px', color: 'rgba(242,237,230,0.5)', fontFamily: 'Space Grotesk, sans-serif',
            padding: '7px 14px',
          }}>Sign In</Link>
          <Link href="/studio/signup" style={{
            padding: '8px 20px', borderRadius: '9px', fontSize: '13px', fontWeight: 600,
            background: '#FFFFFF', color: '#0A0908', fontFamily: 'Space Grotesk, sans-serif',
          }}>Apply for Access</Link>
        </div>
      </header>

      {/* Hero */}
      <div style={{
        minHeight: '100vh', display: 'flex', flexDirection: 'column',
        justifyContent: 'center', padding: '56px 60px 80px',
        maxWidth: '1000px',
      }}>
        <div style={{
          fontSize: '10px', fontWeight: 600, color: 'rgba(255,255,255,0.25)',
          letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '22px',
          fontFamily: 'Space Grotesk, sans-serif',
        }}>
          Studio &amp; Brand Access
        </div>
        <h1 style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontSize: 'clamp(52px, 8vw, 96px)',
          fontWeight: 600, lineHeight: 0.95, letterSpacing: '-2px',
          marginBottom: '28px',
        }}>
          The Professional<br />
          <em style={{ color: '#FFFFFF', fontStyle: 'italic' }}>Talent Layer</em>
        </h1>
        <p style={{
          fontSize: '16px', color: 'rgba(242,237,230,0.5)', maxWidth: '560px',
          lineHeight: 1.8, marginBottom: '40px', fontFamily: 'Space Grotesk, sans-serif',
        }}>
          CollabX Studio gives production companies and brands direct access to
          verified adult creators — advanced discovery, platform analytics, roster
          management, and priority booking in one place.
        </p>
        <div style={{ display: 'flex', gap: '12px' }}>
          <Link href="/studio/signup" style={{
            padding: '14px 32px', borderRadius: '12px', fontSize: '15px', fontWeight: 600,
            background: '#FFFFFF', color: '#0A0908',
            fontFamily: 'Space Grotesk, sans-serif',
            boxShadow: '0 2px 24px rgba(255,255,255,0.1)',
          }}>Apply for Access</Link>
        </div>
      </div>

      {/* Feature grid */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '2px',
        }}>
          {[
            { title: 'Creator Discovery', desc: 'Search by genre, location, follower range, and availability. Advanced filters surface the right talent instantly.' },
            { title: 'Platform Analytics', desc: 'Top performing genres, most-booked creators, platform attention metrics. Real data, not guesswork.' },
            { title: 'Roster Management', desc: 'Save and organize creators you\'ve worked with or are eyeing. Build your private talent pool.' },
            { title: 'Priority Booking', desc: 'Studio accounts get priority placement when reaching out. Skip the line, get responses faster.' },
          ].map(({ title, desc }) => (
            <div key={title} style={{
              padding: '40px 36px', background: '#111010',
              border: '1px solid rgba(255,255,255,0.06)',
            }}>
              <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '22px', fontWeight: 600, marginBottom: '12px' }}>{title}</div>
              <div style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', lineHeight: 1.75, fontFamily: 'Space Grotesk, sans-serif' }}>{desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Pricing */}
      <div style={{ padding: '100px 60px', textAlign: 'center', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(40px,6vw,72px)', fontWeight: 600, marginBottom: '6px' }}>
          $85<span style={{ fontSize: '22px', color: 'rgba(255,255,255,0.3)', fontWeight: 400 }}>/month</span>
        </div>
        <p style={{ fontSize: '13px', color: 'rgba(242,237,230,0.65)', marginBottom: '32px', fontFamily: 'Space Grotesk, sans-serif' }}>
          Flat rate. No per-booking fees. Cancel anytime.
        </p>
        <Link href="/studio/signup" style={{
          display: 'inline-block', padding: '14px 40px', borderRadius: '12px',
          fontSize: '15px', fontWeight: 600, background: '#FFFFFF', color: '#0A0908',
          fontFamily: 'Space Grotesk, sans-serif',
        }}>Apply for Studio Access</Link>
        <p style={{ fontSize: '11px', color: 'rgba(242,237,230,0.2)', marginTop: '18px', fontFamily: 'Space Grotesk, sans-serif' }}>
          Applications reviewed within 24 hours · Adult content companies only
        </p>
      </div>

      {/* Footer */}
      <footer style={{
        padding: '24px 60px', borderTop: '1px solid rgba(255,255,255,0.06)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px',
      }}>
        <span style={{ fontSize: '11px', color: 'rgba(242,237,230,0.2)', fontFamily: 'Space Grotesk, sans-serif' }}>© 2025 CollabX Inc.</span>
        <Link href="/" style={{ fontSize: '11px', color: 'rgba(242,237,230,0.55)', fontFamily: 'Space Grotesk, sans-serif' }}>← Back to CollabX</Link>
      </footer>
    </div>
  )
}
