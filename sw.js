/* Service worker: permite instalar la página como app (iPhone y Android)
   y abrirla sin conexión con lo último que se vio. Los datos (/api/) siempre
   se piden en vivo. */
const CACHE = 'barberia-v4';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin || u.pathname.includes('/api/')) return;
  // Archivos con versión (?v=…) nunca cambian: salen de lo guardado al instante
  if (/[?&]v=\d+/.test(u.search)) {
    e.respondWith((async () => {
      const hit = await caches.match(r);
      if (hit) return hit;
      const res = await fetch(r);
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)).catch(() => {}); }
      return res;
    })());
    return;
  }
  // Lo demás (las páginas): primero la red para ver siempre lo más nuevo; sin conexión o si la red
  // tarda más de 4 s (datos móviles lentos), lo guardado
  e.respondWith((async () => {
    // La copia se actualiza en cuanto llegue la red, aunque ya se haya mostrado la guardada
    const net = fetch(r).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)).catch(() => {}); }
      return res;
    });
    e.waitUntil(net.catch(() => {}));
    try {
      return await Promise.race([net, new Promise((_, rej) => setTimeout(async () => {
        if (await caches.match(r, { ignoreSearch: r.mode === 'navigate' })) rej(new Error('lenta')); // hay copia: no se espera más
      }, 4000))]);
    } catch (err) {
      const hit = await caches.match(r, { ignoreSearch: r.mode === 'navigate' });
      if (hit) return hit;
      throw err;
    }
  })());
});

// Aviso que manda el servidor (cita nueva, cambiada o cancelada), aunque la app esté cerrada
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const url = new URL(d.url || './admin#agenda', self.registration.scope).href;
  e.waitUntil(self.registration.showNotification(d.title || 'Barbería Obregón', {
    body: d.body || '',
    tag: d.tag,
    renotify: !!d.tag,
    icon: new URL('assets/img/apple-touch-icon.png', self.registration.scope).href,
    badge: new URL('assets/img/badge-96.png', self.registration.scope).href,
    data: { url },
  }));
});

// Al tocar un aviso se abre (o se enfoca) la app en el panel
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || self.registration.scope;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const panel = list.find((c) => /\/admin/.test(c.url)) || list[0];
    if (panel) {
      if (!/\/admin/.test(panel.url) && 'navigate' in panel) { try { await panel.navigate(url); } catch { /* sin permiso */ } }
      return panel.focus();
    }
    return self.clients.openWindow(url);
  })());
});
