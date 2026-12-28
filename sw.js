// Cache-first : l'app marche hors ligne. Incrémenter CACHE à chaque déploiement pour pousser la mise à jour.
const CACHE = 'partitions-v18';
const ASSETS = [
  './', 'index.html', 'style.css', 'app.js', 'store.js', 'optimize.js', 'viewer.js',
  'lyrics.js', 'claude.js', 'music.js', 'backup.js', 'detect.js', 'voices.js', 'parts.js', 'check.js', 'tutti.js', 'publish.js', 'vendor/anthropic/sdk.mjs',
  'vendor/abcjs/abcjs-basic-min.js', 'vendor/abcjs/abcjs-audio.css',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
];
// notes de piano pour la lecture hors ligne (A1 à C7)
const NOTES = 'A1 A2 A3 A4 A5 A6 Ab2 Ab3 Ab4 Ab5 Ab6 B1 B2 B3 B4 B5 B6 Bb1 Bb2 Bb3 Bb4 Bb5 Bb6 C2 C3 C4 C5 C6 C7 D2 D3 D4 D5 D6 Db2 Db3 Db4 Db5 Db6 E2 E3 E4 E5 E6 Eb2 Eb3 Eb4 Eb5 Eb6 F2 F3 F4 F5 F6 G2 G3 G4 G5 G6 Gb2 Gb3 Gb4 Gb5 Gb6'.split(' ');
ASSETS.push(...NOTES.map(n => `vendor/soundfont/acoustic_grand_piano-mp3/${n}.mp3`));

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
