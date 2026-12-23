// Squabble Squasher moved to https://squabble.ravenwirelabs.com/ : clear the old app and send people there.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({type: 'window'})) c.navigate('https://squabble.ravenwirelabs.com/');
})()));
