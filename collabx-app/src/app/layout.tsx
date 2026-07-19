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
