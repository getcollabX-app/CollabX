const CACHE_VERSION = 'v11'
const STATIC_CACHE = `collabx-static-${CACHE_VERSION}`
const SHELL_CACHE = `collabx-shell-${CACHE_VERSION}`
const PREVIOUS_COMPATIBLE_CACHES = new Set([
  'collabx-v10',
  STATIC_CACHE,
  SHELL_CACHE,
])

const SHELL_ASSETS = [
  '/offline.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/fox-logo.png',
]

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL_ASSETS))
  )
  // Updates deliberately remain waiting. The visible app owns activation so a
  // worker can never replace a running payment, upload, recording, or mutation.
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(
      keys
        .filter(key => key.startsWith('collabx-') && !PREVIOUS_COMPATIBLE_CACHES.has(key))
        .map(key => caches.delete(key))
    )
    await self.clients.claim()
    const clients = await self.clients.matchAll({ includeUncontrolled: true })
    clients.forEach(client => client.postMessage({ type: 'COLLABX_SW_ACTIVATED', version: CACHE_VERSION }))
  })())
})

function isStaticAsset(_request, url) {
  // Only immutable, build-addressed Next assets belong in the runtime cache.
  // In particular, do not cache `/_next/image` or arbitrary same-origin images:
  // they can be user-specific even though the browser labels them as images.
  return url.pathname.startsWith('/_next/static/')
}

async function staticAssetResponse(request) {
  const cached = await caches.match(request)
  if (cached) return cached

  const response = await fetch(request)
  if (response.ok && response.type === 'basic') {
    const cache = await caches.open(STATIC_CACHE)
    await cache.put(request, response.clone())
  }
  return response
}

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)

  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  // Next navigation documents and RSC/flight responses can contain current
  // route and authenticated state. They are always network-only so old HTML or
  // RSC can never be mixed with a newer deployment. Offline receives a real,
  // static document rather than an HTML response masquerading as RSC.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/offline.html'))
    )
    return
  }

  // API and Next flight requests are data, never application-shell assets.
  const isRscRequest = request.headers.get('RSC') === '1' ||
    request.headers.has('Next-Router-State-Tree') ||
    url.searchParams.has('_rsc')

  if (url.pathname.startsWith('/api/') || isRscRequest) {
    event.respondWith(fetch(request))
    return
  }

  if (isStaticAsset(request, url)) {
    event.respondWith(staticAssetResponse(request))
  }
})

self.addEventListener('message', event => {
  if (event.data?.type === 'COLLABX_ACTIVATE_UPDATE') {
    self.skipWaiting()
  }
})

self.addEventListener('push', event => {
  const data = event.data?.json() ?? {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'CollabX', {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: data.url || '/' },
    })
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const target = event.notification.data?.url || '/'
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find(client => 'focus' in client)
    if (existing) {
      await existing.focus()
      if ('navigate' in existing) await existing.navigate(target)
      return
    }
    await self.clients.openWindow(target)
  })())
})
