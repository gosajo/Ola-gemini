const C = 'ridelog-v8-4-12';
const F = ['./', './index.html', './app.js', './firebase-sync.js', './manifest.json', './icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => c.addAll(F)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(a =>
      Promise.all(a.filter(x => x !== C).map(x => caches.delete(x)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then(q => {
        const z = q.clone();
        caches.open(C).then(c => c.put(e.request, z));
        return q;
      })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
