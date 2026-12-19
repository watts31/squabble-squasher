// Network-first for the app's own files so new versions show up right away; cached copy when offline.
const CACHE = 'squasher-v101';
const SHELL = ['./', 'index.html', 'style.css', 'judges.js', 'app.js', 'config.js', 'manifest-v3.webmanifest', 'icons/icon-192-v2.png', 'icons/icon-512-v2.png', 'img/court.webp','img/court-appeals.webp','img/plate-wood.webp','img/coin-heads.webp','img/coin-tails.webp','img/stamp.webp','img/plate-gold.webp', 'img/judge.webp','img/judges/right.webp','img/judges/taste.webp','img/judges/chores.webp','img/judges/idk.webp','img/judges/supreme.webp', 'img/gavel.webp','img/hand-fist.webp','img/hand-rock.webp','img/hand-paper.webp','img/hand-scissors.webp','img/hand-point.webp','img/burst.webp','img/card-back.webp','img/card-face.webp','img/suit-heart.webp','img/suit-diamond.webp','img/suit-spade.webp','img/suit-club.webp','img/puff.webp','img/target.webp','img/dart-red.webp','img/dart-blue.webp','img/ev-gavel.webp','img/ev-scales.webp','img/ev-scroll.webp','img/ev-bell.webp','img/stack-1.webp','img/stack-2.webp','img/stack-3.webp','img/stack-4.webp','img/stack-5.webp','img/stack-6.webp','img/stack-7.webp','img/stack-8.webp','img/stack-9.webp','img/stack-10.webp','img/stack-11.webp','img/stack-12.webp','img/icon-recall.webp','img/av/tomato.webp','img/av/bob.webp','img/av/eggplant.webp','img/av/banana.webp','img/av/pepper.webp','img/av/carrot.webp','img/av/broccoli.webp','img/av/strawberry.webp','img/av/avocado.webp','img/av/pineapple.webp','img/av/lemon.webp','img/av/onion.webp','img/av/potato.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Art, fonts and the Supabase library come straight from the saved copy (refreshed with each new version).
// The app's own code is fetched fresh, but if the network is slow we use the saved copy after a moment.
const isStatic = url => /\.(webp|png|jpg|jpeg|svg|woff2?|ttf)$/i.test(url.pathname) || /cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(url.host);
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (isStatic(url)) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res; })));
    return;
  }
  if (url.origin !== location.origin) return;
  const net = fetch(e.request, {cache: 'no-cache'}).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; });
  const saved = caches.match(e.request).then(r => r || caches.match('index.html'));
  e.respondWith(Promise.race([net, new Promise(r => setTimeout(r, 1500)).then(() => saved.then(r => r || net))]).catch(() => saved));
});

// ---- push notifications ----
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = {body: e.data ? e.data.text() : ''}; }
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(cs => {
    const open = cs.find(c => c.visibilityState === 'visible' && c.focused);
    if (open) { open.postMessage({type: 'push', ...m}); return; }   // already looking at the app: in-app toast instead
    return self.registration.showNotification(m.title || 'Squabble Squasher', {
      body: m.body || '', icon: 'icons/icon-192-v2.png', badge: 'icons/badge-96.png',
      tag: m.case ? 'case-' + m.case : 'squash', renotify: true, data: {case: m.case || null}});
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const id = e.notification.data && e.notification.data.case;
  const url = self.registration.scope + (id ? '?case=' + encodeURIComponent(id) : '');
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(cs => {
    const c = cs[0];
    if (c) { c.postMessage({type: 'open', case: id}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
