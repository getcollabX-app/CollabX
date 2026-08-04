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
          Layout geometry (--app-height, --safe-top, --safe-bottom, --nav-height)
          is defined purely in CSS in globals.css using dvh and env() — both are
          kept live by the browser itself (toolbar show/hide, external-checkout
          return, app resume) with no caching and therefore no staleness. This
          used to be computed and cached by JS on a poll/settle loop; that cache
          could go stale after returning from an external redirect (e.g. Stripe
          checkout), leaving the bottom nav visibly offset from the true screen
          edge until something forced a recompute. Deleting the cache instead of
          trying to invalidate it more aggressively removes that failure mode
          entirely — there's nothing left to go stale.
        */}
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
