// The app's offline worker (web/build/service-worker.js) was installed on this address while the app was served
// here, so a browser that visited then keeps opening the cached app instead of this site. A browser checks this
// file for an update on each visit; this version clears the app's caches, removes itself and reloads the page, so
// the site shows. Keep it here: the site registers no worker of its own.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) await caches.delete(k);
      await self.registration.unregister();
      for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
    })(),
  );
});
