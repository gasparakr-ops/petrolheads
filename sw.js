/* Service worker: aplikacja otwiera się też bez internetu.
   Najpierw sieć (żeby zawsze była najnowsza wersja), a gdy jej brak – kopia z pamięci.
   Zapytań do GitHub API nie dotyka – nimi zarządza app.js. */
var VERSION = '2.0.0'; // zawsze taki sam numer jak APP_VERSION w app.js – po nim aplikacja poznaje, że jest nowa wersja
var CACHE = 'petrolheads-' + VERSION;
var SHELL = ['./', 'index.html', 'styles.css', 'logos.js', 'reminders.js', 'konto.js', 'app.js', 'skan.js', 'qrcode.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'barlow-condensed-latin-800-normal.woff2', 'barlow-condensed-latin-ext-800-normal.woff2',
  'barlow-latin-400-normal.woff2', 'barlow-latin-ext-400-normal.woff2', 'barlow-latin-600-normal.woff2', 'barlow-latin-ext-600-normal.woff2'];

// czytnik kodów (1 MB) trafia do pamięci dopiero przy pierwszym skanowaniu: zxing.js, zxing_reader.wasm
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  var url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (/\/sw\.js$/.test(url.pathname)) return; // sprawdzanie wersji: zawsze prosto z serwera
  // cache: 'no-cache' – przeglądarka zawsze pyta serwer o nowszą wersję (nowa wersja aplikacji dociera od razu)
  e.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        return hit || caches.match('index.html');
      });
    })
  );
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if ('focus' in list[i]) return list[i].focus();
    return self.clients.openWindow ? self.clients.openWindow('./') : null;
  }));
});
