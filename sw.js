// Cache-first : l'app marche hors ligne. Incrémenter CACHE à chaque déploiement pour pousser la mise à jour.
const CACHE = 'partitions-v5';
const ASSETS = [
  './', 'index.html', 'style.css', 'app.js', 'store.js', 'optimize.js', 'viewer.js',
  'lyrics.js', 'vendor/anthropic/sdk.mjs',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
];

self.addEventListener('install', e => e.waitUntil(
  // cache: 'reload' contourne le cache HTTP (10 min sur GitHub Pages), sinon on re-cacherait l'ancienne version
  caches.open(CACHE).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())
));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
