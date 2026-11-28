/*
 * Bad or no internet: the app still opens (copy kept on the device) and says it is a connection
 * problem, instead of a white page.
 *  - pages: network first; no answer after 6 s or offline → the saved copy of the app;
 *  - /assets/* (files with a unique name per version): from the device once downloaded;
 *  - nothing saved yet → a small « Pas de connexion Internet » page that reloads when it comes back.
 * The API (other domain) is never touched here.
 */
const CACHE_NAME = 'depot-client-v2'
const SHELL = '/index.html'

const OFFLINE_PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pas de connexion — BebeDepot</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f7f3fd;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#2d2346;padding:24px;box-sizing:border-box;text-align:center}
.c{max-width:340px;background:#fff;border-radius:28px;padding:28px;box-shadow:0 14px 40px rgba(76,29,149,.12)}
.i{font-size:44px}h1{font-size:20px;margin:10px 0 6px}p{font-size:14px;color:#6b6889;font-weight:600;line-height:1.5}
button{margin-top:14px;min-height:46px;border:0;border-radius:16px;padding:0 22px;background:linear-gradient(120deg,#7c3aed,#db2777);color:#fff;font-size:15px;font-weight:800}
</style></head><body><div class="c"><div class="i">📶</div><h1>Pas de connexion Internet</h1>
<p>Vérifiez le Wi-Fi ou les données mobiles et patientez : la page s’ouvrira toute seule dès que la connexion revient.</p>
<button onclick="location.reload()">Réessayer</button></div>
<script>addEventListener('online',function(){location.reload()})</script></body></html>`

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((c) => c.addAll([SHELL, '/app-icon-192.png']))
      .catch(() => undefined),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

/** Old versions' files pile up after each update: keep the most recent ones only. */
async function prune(cache) {
  const keys = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith('/assets/'))
  const extra = keys.length - 160
  for (let i = 0; i < extra; i++) await cache.delete(keys[i])
}

const offlineResponse = () => new Response(OFFLINE_PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    )
  })
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return

  // Pages (the app): network first, saved copy when the network is gone or too slow.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const network = fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((c) => c.put(SHELL, copy))
          }
          return res
        })
        try {
          return await withTimeout(network, 6000)
        } catch {
          const cached = await caches.match(SHELL)
          if (cached) {
            network.catch(() => undefined) // keep updating the saved copy in the background
            return cached
          }
          try {
            return await network // nothing saved: keep waiting for the network
          } catch {
            return offlineResponse()
          }
        }
      })(),
    )
    return
  }

  // App files with a unique name per version: from the device once downloaded.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE_NAME).then((c) => c.put(req, copy).then(() => prune(c)))
            }
            return res
          }),
      ),
    )
    return
  }

  // Everything else (icons, images…): network, saved copy if any.
  event.respondWith(fetch(req).catch(() => caches.match(req).then((hit) => hit || Response.error())))
})

// Admin push (VAPID): order reminders, dépôt requests… Tap → opens the page it is about.
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'BebeDepot', body: event.data ? event.data.text() : '' }
  }
  const url = data.linkPath || '/'
  event.waitUntil(
    self.registration.showNotification(data.title || 'BebeDepot', {
      body: data.body || '',
      icon: '/app-icon-192.png',
      badge: '/app-icon-192.png',
      tag: data.entityId || undefined,
      renotify: true,
      requireInteraction: true,
      vibrate: [120, 60, 120],
      data: { url },
      actions: [{ action: 'open', title: 'Voir' }],
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url.startsWith(self.location.origin) && 'focus' in w) {
          w.navigate(url)
          return w.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
