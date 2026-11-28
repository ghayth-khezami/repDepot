/* Bébé Dépôt — déposant tracking app (scope /suivi/): "article vendu" push notifications. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

/* No internet: a clear message instead of the browser's error page; reloads when the connection is back. */
const OFFLINE_PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pas de connexion — Bébé Dépôt</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f7f3fd;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#2d2346;padding:24px;box-sizing:border-box;text-align:center}
.c{max-width:340px;background:#fff;border-radius:28px;padding:28px;box-shadow:0 14px 40px rgba(76,29,149,.12)}
.i{font-size:44px}h1{font-size:20px;margin:10px 0 6px}p{font-size:14px;color:#6b6889;font-weight:600;line-height:1.5}
button{margin-top:14px;min-height:46px;border:0;border-radius:16px;padding:0 22px;background:linear-gradient(120deg,#7c3aed,#db2777);color:#fff;font-size:15px;font-weight:800}
</style></head><body><div class="c"><div class="i">📶</div><h1>Pas de connexion Internet</h1>
<p>Vérifiez le Wi-Fi ou les données mobiles et patientez : vos articles s’afficheront dès que la connexion revient.</p>
<button onclick="location.reload()">Réessayer</button></div>
<script>addEventListener('online',function(){location.reload()})</script></body></html>`;

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(() => new Response(OFFLINE_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } })),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Bébé Dépôt", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Bébé Dépôt";
  // App already open (even in the background): tell it to refresh now, it shows the sale at once.
  const tellPages = self.clients
    .matchAll({ type: "window", includeUncontrolled: true })
    .then((list) => list.forEach((c) => c.postMessage({ type: "bd-suivi-update" })));
  event.waitUntil(Promise.all([tellPages, self.registration.showNotification(title, {
      body: data.body || "Du nouveau sur vos articles.",
      icon: "/suivi-icon-192.png",
      badge: "/suivi-icon-192.png",
      tag: "bebedepot-vendu",
      renotify: true,
      vibrate: [80, 40, 80],
      data: { url: data.url || "/" },
    })]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.includes(url) && "focus" in c) {
          c.postMessage({ type: "bd-suivi-update" });
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
