// Caches the app's own files so it opens without a connection.
// Supabase requests are on another origin and are never cached here.
const CACHE = 'app-v1'

/** Stores the page and the hashed files it names, then drops files from older builds. */
async function store(response) {
  const cache = await caches.open(CACHE)
  const html = await response.clone().text()
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m => m[1])
  for (const url of assets) if (!(await cache.match(url))) await cache.add(url)
  await cache.put('/', response)
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname
    if (path.startsWith('/assets/') && !assets.includes(path)) await cache.delete(req)
  }
}

self.addEventListener('install', e => {
  self.skipWaiting()
  e.waitUntil(fetch('/', { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error('App page unavailable')
    return store(r)
  }))
})
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (e.request.mode === 'navigate') {
    // Newest version when online, saved version when not.
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok && url.pathname === '/') e.waitUntil(store(r.clone()).catch(() => {}))
      return r
    }).catch(async () => (await caches.match('/')) ?? Response.error()))
  } else {
    e.respondWith(caches.match(e.request).then(hit => hit ?? fetch(e.request)))
  }
})
