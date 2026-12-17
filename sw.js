// Network-first for the app's own files so new versions show up right away; cached copy when offline.
const CACHE = 'squasher-v25';
const SHELL = ['./', 'index.html', 'style.css', 'judges.js', 'app.js', 'config.js', 'manifest-v3.webmanifest', 'icons/icon-192-v2.png', 'icons/icon-512-v2.png', 'img/court.webp', 'img/judge.webp', 'img/gavel.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request, {cache: 'no-cache'}).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
