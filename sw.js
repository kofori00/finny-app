// Finny app service worker: network-first for the page (always the newest published dashboard), cached copy only when offline.
// Data never goes through this cache: Supabase requests are not intercepted.
const VENDOR = 'finny-vendor-v1';   // 2026-12-11: versioned libraries (plotly-X.Y.Z.min.js): cache-first, kept across publishes
const CACHE = 'finny-shell-202612111056';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './manifest.webmanifest', './icon-192.png', './icon-512.png']))); });
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== VENDOR).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;          // Supabase, CDNs: straight to the network
  // 2026-11-23: the page itself skips the browser's HTTP cache (GitHub Pages sends max-age=600), so a new publish shows on the next open, not 10 min later
  if (/\/plotly-[0-9.]+\.min\.js$/.test(u.pathname)) { e.respondWith(caches.open(VENDOR).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })))); return; }
  const page = e.request.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('.html');
  e.respondWith((page ? fetch(e.request.url, {cache: 'no-cache', credentials: 'same-origin'}) : fetch(e.request)).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('./'))));
});
// 2026-11-17: alert notifications (Web Push from the push function). Payload {title, body, url, tag}; tapping opens / focuses the app on the watchlist.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = {body: e.data ? e.data.text() : ''}; }
  e.waitUntil(self.registration.showNotification(d.title || 'Finny', {body: d.body || '', icon: './icon-192.png', badge: './icon-192.png', tag: d.tag || undefined, renotify: !!d.tag, data: {url: d.url || './'},
    ...(Array.isArray(d.actions) && d.actions.length ? {actions: d.actions.slice(0, 2), requireInteraction: true} : {})}));   // 2026-12-02: buttons (Buy €10 / Not now)
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); if (e.action === 'no') return;   // 2026-12-02: 'Not now' just closes (the offer expires); 'buy' adds !buy to the link
  const raw = ((e.notification.data && e.notification.data.url) || './') + (e.action === 'buy' ? '!buy' : ''), url = new URL(raw, self.registration.scope).href;
  e.waitUntil(clients.matchAll({type: 'window', includeUncontrolled: true}).then(ws => { for (const w of ws) if (w.url.startsWith(self.registration.scope)) { w.focus(); w.postMessage({finny: 'open-url', url: raw}); return; } return clients.openWindow(url); }));
});
