const CACHE_NAME = 'collabx-v6'

const PRECACHE = [
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
]

self.addEventListener('install', e => {
  // No skipWaiting — SW waits for all tabs to close before activating.
  // This prevents the controllerchange→reload() chain from force-reloading
  // an active session every time a new version deploys.
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE))
  )
})

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ includeUncontrolled: true }).then(clients =>
          clients.forEach(client => client.postMessage({ type: 'SW_UPDATED' }))
        )
      )
  )
})

self.addEventListener('fetch', e => {
  const { request } = e
  const url = new URL(request.url)

  // Pass through non-GET and cross-origin
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  // Network-first for navigation requests (HTML documents) — guarantees fresh
  // JS bundle references on every load; falls back to cached shell when offline
  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE_NAME).then((c) => c.put(request, copy))
          return res
        })
        .catch(() => caches.match(request).then(r => r || caches.match('/')))
    )
    return
  }

  // Network-first for API routes
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(request).catch(() =>
        new Response(JSON.stringify({ error: 'offline' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    )
    return
  }

  // Cache-first for hashed static assets (_next/static)
  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached
        return fetch(request).then(res => {
          if (res.ok) {
            const clone = res.clone()
            caches.open(CACHE_NAME).then(c => c.put(request, clone))
          }
          return res
        })
      })
    )
    return
  }

  // Define routes that should NEVER be cached (authenticated/dynamic app pages)
  const NEVER_CACHE_PREFIXES = [
    '/discover', '/feed', '/bookings', '/chat', '/profile',
    '/me/', '/admin', '/creator/setup', '/signin', '/signup',
    '/credits', '/roster', '/dashboard'
  ]
  const shouldNeverCache = NEVER_CACHE_PREFIXES.some(p => url.pathname.startsWith(p))

  if (shouldNeverCache) {
    // Pure network, no cache read or write at all — always fresh
    e.respondWith(
      fetch(request).catch(() =>
        new Response('Offline — please check your connection.', {
          status: 503,
          headers: { 'Content-Type': 'text/html' },
        })
      )
    )
    return
  }

  // Network-first WITH cache fallback for remaining (static/public) pages only
  e.respondWith(
    fetch(request)
      .then(res => {
        if (res.ok) {
          const clone = res.clone()
          caches.open(CACHE_NAME).then(c => c.put(request, clone))
        }
        return res
      })
      .catch(async () => {
        const cached = await caches.match(request)
        if (cached) return cached
        return new Response('Offline — please check your connection.', {
          status: 503,
          headers: { 'Content-Type': 'text/html' },
        })
      })
  )
})

self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'CollabX', {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url || '/' },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(clients.openWindow(event.notification.data?.url || '/'))
})
