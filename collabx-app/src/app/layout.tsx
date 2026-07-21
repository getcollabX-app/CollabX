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
import ViewportDiag from '@/components/ViewportDiag'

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
          Two complementary fixes for iOS PWA background-return degradation:

          A) --vh variable: window.innerHeight is always live on iOS; CSS dvh can
             be stale after WebView suspension. We drive --vh via JS so the layout
             auto-corrects immediately on any return, without a reload.

          B) Heartbeat reload: iOS pauses JS timers when the PWA is backgrounded.
             A setInterval that finds a gap >20 s between ticks knows JS was frozen
             (page was backgrounded). Fires location.reload() on return. Impossible
             to trigger during active use — consecutive ticks are always ~5 s apart.
             Complements --vh: short backgrounds are handled by --vh alone; long ones
             get a full reload that also resets router/auth state.

          Three reload triggers:
          1. BFCache / iOS snapshot restore → pageshow persisted=true
          2. Heartbeat gap >20 s           → JS was suspended (backgrounded)
          3. Full process kill             → localStorage timestamp older than 60 s

          Guard (cx_pg_guard in sessionStorage) prevents reload loops.
        */}
        <script dangerouslySetInnerHTML={{ __html: `
(function () {
  var GUARD = 'cx_pg_guard';
  var HIDDEN_KEY = 'cx_hidden_at';

  // ── A) --vh: JS-driven viewport height ──────────────────────
  // Replaces stale CSS dvh after iOS WebView suspension.
  function updateVh() {
    document.documentElement.style.setProperty('--vh', (window.innerHeight * 0.01) + 'px');
  }
  window.addEventListener('orientationchange', function() { setTimeout(updateVh, 100); });

  // ── Reload helper ────────────────────────────────────────────
  function doReload() {
    try {
      if (sessionStorage.getItem(GUARD)) return;
      sessionStorage.setItem(GUARD, '1');
    } catch(e) {}
    window.location.reload();
  }

  // Clear guard 4 s after load
  setTimeout(function() {
    try { sessionStorage.removeItem(GUARD); } catch(e) {}
  }, 4000);

  // ── 1. BFCache / iOS process-kill snapshot restore ───────────
  window.addEventListener('pageshow', function(e) {
    if (e.persisted) doReload();
  });

  // ── 2. Heartbeat + --vh update ───────────────────────────────
  // Registered inside 'load' to skip the iOS cold-launch hidden→visible
  // visibilitychange transition (fires before load, hiddenAt would be 0).
  window.addEventListener('load', function() {
    updateVh();

    // On foreground return: reload if hidden >5 s (viewport may be stale).
    // Under 5 s the viewport is guaranteed unchanged in standalone PWA — no
    // updateVh needed (reading window.innerHeight mid-transition sets bad --vh).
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

    // Heartbeat: setInterval pauses when iOS suspends JS.
    // A gap >20 s between ticks means the page was backgrounded.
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
  // iOS killed the PWA entirely — fresh JS context, no timers, no events.
  // Detected via the hidden timestamp written to localStorage before the kill.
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
          <ViewportDiag />
        </AuthProvider>
        <Analytics />

        {/* Service worker registration */}
        <Script id="sw-register" strategy="afterInteractive">{`
console.log('BUILD e8bb836-check');
if ('serviceWorker' in navigator) {
  var swRegistration = null;
  var lastUpdateCheck = 0;

  navigator.serviceWorker.register('/sw.js').then(function(reg) {
    swRegistration = reg;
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
    // Show update banner instead of force-reloading — a mid-session reload
    // races with auth recovery and leaves the app in a broken user=null state.
    window.dispatchEvent(new CustomEvent('sw-update-available'));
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
