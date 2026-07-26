import type { Metadata } from 'next'
import Script from 'next/script'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'
import { AuthProvider } from '@/context/AuthContext'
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
        <link rel="apple-touch-icon" href="/icon-192.png" />
        {/* Prevent flash: html is dark by default; remove only if user explicitly chose light */}
        <script dangerouslySetInnerHTML={{ __html: `
try {
  if (localStorage.getItem('cx-dark') === '0') {
    document.documentElement.classList.remove('dark');
  }
} catch(e) {}
` }} />
        {/*
          iOS PWA background-return reload guard.

          Three triggers to force a clean reload after iOS suspends the PWA:
          1. BFCache / iOS snapshot restore → pageshow persisted=true
          2. Heartbeat gap >20 s           → JS was suspended (backgrounded)
          3. Full process kill             → localStorage timestamp older than 60 s

          Layout uses dvh throughout; --vh is set once on load as an iOS PWA
          first-paint correction (dvh can be 0 on first frame in standalone mode).
          Guard (cx_pg_guard in sessionStorage) prevents reload loops.
        */}
        <script dangerouslySetInnerHTML={{ __html: `
(function () {
  var GUARD = 'cx_pg_guard';
  var HIDDEN_KEY = 'cx_hidden_at';

  // Set --vh immediately so first paint uses the correct height.
  // dvh can resolve to 0 on the very first frame in iOS PWA standalone mode.
  function setVh() {
    var h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    document.documentElement.style.setProperty('--vh', (h * 0.01) + 'px');
  }
  setVh();

  // Settle-window correction: on iOS standalone cold open the viewport height
  // is unsettled for the first ~500ms. Run setVh each rAF frame until the
  // window closes so --vh converges before the opacity fade reveals content.
  var settleStart = Date.now();
  function settleVh() {
    setVh();
    if (Date.now() - settleStart < 500) requestAnimationFrame(settleVh);
  }
  requestAnimationFrame(settleVh);

  // iOS PWA: env(safe-area-inset-bottom) resolves to 0 on frame 1, then jumps
  // to the real value on frame 2. Hide the root until SAB has settled, then
  // fade in so the first visible frame is always the settled layout.
  if (window.navigator.standalone) {
    document.documentElement.style.opacity = '0';
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        document.documentElement.style.transition = 'opacity 180ms ease';
        document.documentElement.style.opacity = '1';
      });
    });
  }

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

  // ── 1. BFCache / iOS snapshot restore ───────────────────────
  window.addEventListener('pageshow', function(e) {
    if (e.persisted) doReload();
  });

  // ── 2. Heartbeat ─────────────────────────────────────────────
  // Registered inside 'load' to skip the iOS cold-launch hidden→visible
  // visibilitychange transition (fires before load, hiddenAt would be 0).
  window.addEventListener('load', function() {
    setVh();
    window.addEventListener('resize', setVh);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', setVh);
      window.visualViewport.addEventListener('scroll', setVh);
    }

    document.addEventListener('visibilitychange', function() {
      if (document.visibilityState === 'visible') {
        try {
          var hiddenAt = parseInt(localStorage.getItem(HIDDEN_KEY) || '0', 10);
          if (hiddenAt) {
            localStorage.removeItem(HIDDEN_KEY);
            if (Date.now() - hiddenAt > 5000) { doReload(); return; }
          }
        } catch(e) {}
      } else {
        try { localStorage.setItem(HIDDEN_KEY, String(Date.now())); } catch(e) {}
      }
    });

    var lastTick = Date.now();
    setInterval(function() {
      var now = Date.now();
      var gap = now - lastTick;
      lastTick = now;
      if (gap > 20000 && document.visibilityState === 'visible') {
        doReload();
      }
    }, 5000);
  });

  // ── 3. Full process kill ─────────────────────────────────────
  try {
    var lastHidden = parseInt(localStorage.getItem(HIDDEN_KEY) || '0', 10);
    if (lastHidden && Date.now() - lastHidden > 60000) {
      localStorage.removeItem(HIDDEN_KEY);
      doReload();
    }
  } catch(e) {}
})();
` }} />
      </head>
      <body>
        <AuthProvider>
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
