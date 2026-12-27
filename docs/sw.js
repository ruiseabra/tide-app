// Keeps the app's own files on the phone, so that it opens without internet. VERSION and BIG are set by tools/build.sh.
// fetch.bin is large and seldom changes: it has a store of its own (BIG), kept from one version to the next.
const VERSION = '52166ea4e7', BIG = 'big-f4838ad08d', FILES = ['./', 'style.css', 'ui.js', 'map.js', 'charts.js', 'worker.js', 'calc.js', 'data.js', 'zones.js', 'names.js', 'types.js', 'guide.bin', 'season.bin', 'pdf.js', 'satellite.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(Promise.all([
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))),
  caches.open(BIG).then(async c => await c.match('fetch.bin') || c.add(new Request('fetch.bin', { cache: 'reload' })))])));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION && x !== BIG).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(/\/fetch\.bin$/.test(e.request.url) ? BIG : VERSION).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
