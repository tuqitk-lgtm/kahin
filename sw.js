// Kahin service worker — uygulama kabuğunu önbelleğe alır (çevrimdışı açılış). Veri çağrıları uygulama içinde önbelleklenir.
const VERSION = 'kahin-v1.7.1';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/api.js', 'js/config.js', 'js/model.js', 'js/sim.js', 'js/sim.worker.js', 'js/analysis.js', 'js/backtest.js', 'js/ui.js', 'js/engine.js', 'js/live.js', 'js/pitchanim.js', 'js/world.js', 'js/fmdetail.js', 'js/kayit.js', 'js/karneveri.js', 'js/kupon.js', 'js/bildirim.js', 'js/takim.js',
  'js/views/matches.js', 'js/views/match.js', 'js/views/table.js', 'js/views/karne.js', 'js/views/settings.js', 'js/views/livepane.js', 'js/views/wmatch.js', 'js/views/kupon.js', 'js/views/team.js', 'js/views/player.js', 'js/views/search.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) {
    // ağ öncelikli, çevrimdışıysa önbellek
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' }).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return res; })
        .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
    );
  } else if (url.hostname === 'www.espn.com' && url.pathname.startsWith('/combiner/')) {
    // takım logoları: önbellek öncelikli
    e.respondWith(caches.open(VERSION + '-img').then((c) => c.match(e.request).then((r) => r || fetch(e.request).then((res) => { c.put(e.request, res.clone()); return res; }))));
  }
});
