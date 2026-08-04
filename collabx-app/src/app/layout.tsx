import type { Metadata } from 'next'
import Script from 'next/script'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'
import { AuthProvider } from '@/context/AuthContext'
import { ReadinessProvider } from '@/context/ReadinessContext'
import BottomNav from '@/components/layout/BottomNav'
import SideNav from '@/components/layout/SideNav'
import PWAInstallPrompt from '@/components/PWAInstallPrompt'
import GetAppButton from '@/components/GetAppButton'
import DesktopGate from '@/components/DesktopGate'
import BFCacheHandler from '@/components/BFCacheHandler'
import UpdateToast from '@/components/UpdateToast'
import AppResumeState from '@/components/AppResumeState'

export const metadata: Metadata = {
  title: 'CollabX — Book Your Fav Creators',
  description: 'The professional booking marketplace for adult creators, fans, and studios. Private, secure, verified.',
  keywords: 'creator booking, adult creators, collabx, private shoots, creator marketplace',
  openGraph: {
    title: 'CollabX — Book Your Fav Creators',
    description: 'Connect with verified adult creators for private shoots and exclusive collaborations.',
    url: 'https://collabxapp.com',
    siteName: 'CollabX',
    type: 'website',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="dark">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#6B21A8" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="CollabX" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        {/* Prevent flash: html is dark by default; remove only if user explicitly chose light */}
        <script dangerouslySetInnerHTML={{ __html: `
try {
  if (localStorage.getItem('cx-dark') === '0') {
    document.documentElement.classList.remove('dark');
  }
} catch(e) {}
` }} />
        {/*
          iOS PWA geometry bootstrap. Lifecycle recovery is coordinated by
          AuthContext after hydration; valid BFCache snapshots are preserved.

          --vh is set and corrected here (settle loop + resize/visualViewport listeners).
          Guard (cx_pg_guard in sessionStorage) prevents reload loops.
        */}
        <script dangerouslySetInnerHTML={{ __html: `
(function () {
  var GUARD = 'cx_pg_guard';

  // Sentinel reads env(safe-area-inset-*) as resolved px numbers so JS can
  // set --safe-top/--safe-bottom/--nav-height from the same source as --app-height.
  // env() is not directly readable from JS; getComputedStyle on a padded element
  // gives the resolved pixel value after the browser applies safe-area geometry.
  var sentinel = document.createElement('div');
  sentinel.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none;';
  document.documentElement.appendChild(sentinel);

  // Set ALL geometry vars from one read so nav and content always share one source.
  function setGeometry() {
    // Fixed app chrome is positioned against the layout viewport. Using
    // visualViewport.height here makes the content and fixed nav disagree after
    // Safari restores an external checkout or animates its browser chrome.
    var h = window.innerHeight;
    var cs = getComputedStyle(sentinel);
    var st = parseFloat(cs.paddingTop) || 0;
    var sb = parseFloat(cs.paddingBottom) || 0;
    var root = document.documentElement;
    root.style.setProperty('--app-height', h + 'px');
    root.style.setProperty('--safe-top', st + 'px');
    root.style.setProperty('--safe-bottom', sb + 'px');
    root.style.setProperty('--nav-height', (60 + sb) + 'px');
    root.style.setProperty('--vh', (h * 0.01) + 'px');
    return { h: h, sb: sb };
  }

  // Settle loop: in iOS PWA standalone mode env(SAB) = 0 on frames 0 and 1,
  // then jumps to the real value on frame 2 (browser applies safe-area after
  // the first layout pass). This keeps re-reading geometry every rAF until two
  // consecutive reads agree (guaranteed at least 2 frames), capped so it can
  // never hang. Used both for the initial reveal gate and, with a longer cap,
  // for resume — a resume from a closed external tab is a bigger app-switch
  // animation than cold launch and can settle later than a fixed timer allows for.
  function settleUntilStable(maxMs, onSettled) {
    var start = Date.now();
    var frameCount = 0;
    var lastH = null, lastSb = null;
    function loop() {
      var r = setGeometry();
      frameCount++;
      var stable = frameCount >= 2 && r.h === lastH && r.sb === lastSb;
      lastH = r.h;
      lastSb = r.sb;
      if (stable || Date.now() - start >= maxMs) {
        if (onSettled) onSettled();
      } else {
        requestAnimationFrame(loop);
      }
    }
    requestAnimationFrame(loop);
  }

  var isStandalone = !!window.navigator.standalone;
  var revealed = !isStandalone;

  function reveal() {
    if (revealed) return;
    revealed = true;
    window.__cx_geo_settled = true;
    window.dispatchEvent(new CustomEvent('cx-geo-settled'));
  }

  // Never hide the application while iOS settles its safe-area values. The
  // cached frame renders immediately and the variables converge underneath it.
  setGeometry();
  if (!revealed) settleUntilStable(600, reveal);

  setTimeout(function() {
    try { sessionStorage.removeItem(GUARD); } catch(e) {}
  }, 4000);

  // Safari can restore a PWA after an external checkout without firing a
  // resize event. Keep correcting geometry for as long as it's actually still
  // changing (capped at 2s) instead of giving up after a fixed schedule; the
  // fixed sweep below stays as a backstop in case rAF itself gets throttled
  // during the app-switch animation.
  function restoreGeometry() {
    setGeometry();
    settleUntilStable(2000, null);
    [50, 150, 350, 700, 1200, 2000].forEach(function(delay) { setTimeout(setGeometry, delay); });
  }

  window.addEventListener('pageshow', restoreGeometry);
  window.addEventListener('focus', restoreGeometry);
  document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'visible') restoreGeometry();
  });
  // Dispatched by page code the instant it recognizes a checkout-return query param
  // (?payment=/?purchase=/?tokens=) — a deterministic trigger for exactly the case
  // that was still reproducing (cancelling a payment leaves the nav out of place),
  // instead of relying only on generic visibility/focus timing.
  window.addEventListener('cx-checkout-return', restoreGeometry);

  // Keep geometry current on all subsequent viewport changes.
  window.addEventListener('load', function() {
    restoreGeometry();
    window.addEventListener('resize', setGeometry);
    // visualViewport is intentionally not a geometry source for the fixed app
    // shell. Keyboard-aware sheets handle it locally where needed.
  });
})();
` }} />
      </head>
      <body>
        <AuthProvider>
          <ReadinessProvider>
            <DesktopGate />
            <UpdateToast />
            <SideNav />
            <div className="main-content">
              {children}
            </div>
            <BottomNav />
            <BFCacheHandler />
            <AppResumeState />
            <PWAInstallPrompt />
            <GetAppButton />
          </ReadinessProvider>
        </AuthProvider>
        <Analytics />

        {/* Service worker registration */}
        <Script id="sw-register" strategy="afterInteractive">{`
console.log('BUILD v11-rendering-foundation');
if ('serviceWorker' in navigator) {
  var swRegistration = null;
  var lastUpdateCheck = 0;

  navigator.serviceWorker.register('/sw.js').then(function(reg) {
    swRegistration = reg;
    if (reg.waiting) {
      window.dispatchEvent(new CustomEvent('sw-update-available', { detail: { registration: reg } }));
    }
    reg.addEventListener('updatefound', function() {
      var newWorker = reg.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', function() {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          window.dispatchEvent(new CustomEvent('sw-update-available', { detail: { registration: reg } }));
        }
      });
    });
  }).catch(function(err) { console.warn('SW registration failed:', err); });

  document.addEventListener('visibilitychange', function() {
    if (document.visibilityState !== 'visible') return;
    var now = Date.now();
    if (now - lastUpdateCheck < 60000) return;
    lastUpdateCheck = now;
    if (swRegistration) swRegistration.update().catch(function() {});
  });
}
`}</Script>
      </body>
    </html>
  )
}
