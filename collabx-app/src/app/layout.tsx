import type { Metadata } from 'next'
import Script from 'next/script'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'
import { AuthProvider } from '@/context/AuthContext'
import { ReadinessProvider } from '@/context/ReadinessContext'
import BottomNav from '@/components/layout/BottomNav'
import SideNav from '@/components/layout/SideNav'
import PWAInstallPrompt from '@/components/PWAInstallPrompt'
import DesktopGate from '@/components/DesktopGate'
import BFCacheHandler from '@/components/BFCacheHandler'
import UpdateBanner from '@/components/UpdateBanner'
import UpdateToast from '@/components/UpdateToast'
import VersionCheck from '@/components/VersionCheck'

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
          iOS PWA resume guard.

          BFCache restore → reload (synchronous, must fire before React hydration).
          All other resume triggers (visibility gap >5s, heartbeat gap >20s,
          process-kill >60s) are handled by AuthContext via rebuildClient()
          for recover-in-place — no reload on normal background-return.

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
    var h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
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

  // Settle gate: in iOS PWA standalone mode env(SAB) = 0 on frames 0 and 1,
  // then jumps to the real value on frame 2 (browser applies safe-area after
  // the first layout pass). We skip rAF 1 as a warm-up, then reveal on the
  // first rAF where both h and sb equal the previous frame — guaranteed to be
  // at least rAF 2. Hard cap at 600ms so the gate can never hang.
  var settleStart = Date.now();
  var SETTLE_CAP_MS = 600;
  var isStandalone = !!window.navigator.standalone;
  var revealed = !isStandalone;
  var frameCount = 0;
  var lastH = null, lastSb = null;

  function reveal() {
    if (revealed) return;
    revealed = true;
    document.documentElement.style.transition = 'opacity 180ms ease';
    document.documentElement.style.opacity = '1';
    window.__cx_geo_settled = true;
    window.dispatchEvent(new CustomEvent('cx-geo-settled'));
  }

  function settleLoop() {
    var r = setGeometry();
    frameCount++;
    if (!revealed) {
      var stable = frameCount >= 2 && r.h === lastH && r.sb === lastSb;
      lastH = r.h;
      lastSb = r.sb;
      if (stable || Date.now() - settleStart >= SETTLE_CAP_MS) {
        reveal();
      } else {
        requestAnimationFrame(settleLoop);
      }
    }
  }

  if (isStandalone) {
    document.documentElement.style.opacity = '0';
  }
  var r0 = setGeometry();
  lastH = r0.h;
  lastSb = r0.sb;
  requestAnimationFrame(settleLoop);

  function doReload() {
    try {
      if (sessionStorage.getItem(GUARD)) return;
      sessionStorage.setItem(GUARD, '1');
    } catch(e) {}
    window.location.reload();
  }

  setTimeout(function() {
    try { sessionStorage.removeItem(GUARD); } catch(e) {}
  }, 4000);

  // BFCache / iOS snapshot restore: reload synchronously before React hydration.
  // Normal background-returns are handled in React (AuthContext) via rebuildClient().
  window.addEventListener('pageshow', function(e) {
    if (e.persisted) doReload();
  });

  // Keep geometry current on all subsequent viewport changes.
  window.addEventListener('load', function() {
    setGeometry();
    window.addEventListener('resize', setGeometry);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', setGeometry);
      window.visualViewport.addEventListener('scroll', setGeometry);
    }
  });
})();
` }} />
      </head>
      <body>
        <AuthProvider>
          <ReadinessProvider>
            <DesktopGate />
            <UpdateBanner />
            <UpdateToast />
            <VersionCheck />
            <SideNav />
            <div className="main-content">
              {children}
            </div>
            <BottomNav />
            <BFCacheHandler />
            <PWAInstallPrompt />
          </ReadinessProvider>
        </AuthProvider>
        <Analytics />

        {/* Service worker registration */}
        <Script id="sw-register" strategy="afterInteractive">{`
console.log('BUILD v10-booking-modal');
if ('serviceWorker' in navigator) {
  var swRegistration = null;
  var lastUpdateCheck = 0;

  navigator.serviceWorker.register('/sw.js').then(function(reg) {
    swRegistration = reg;
    // If a new SW is already waiting (e.g. installed while app was backgrounded),
    // surface the update toast immediately on this page load.
    if (reg.waiting) {
      window.dispatchEvent(new CustomEvent('sw-update-available'));
    }
    reg.addEventListener('updatefound', function() {
      var newWorker = reg.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', function() {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          window.dispatchEvent(new CustomEvent('sw-update-available'));
        }
      });
    });
  }).catch(function(err) { console.warn('SW registration failed:', err); });

  var refreshing = false;
  var previousController = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', function() {
    if (!previousController) return;
    if (refreshing) return;
    refreshing = true;
    // Auth lives in localStorage so it survives a reload fine.
    // Delay 800ms so any in-flight auth writes can complete first.
    setTimeout(function() { window.location.reload(); }, 800);
  });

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
