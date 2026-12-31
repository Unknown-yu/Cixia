/* 词匣 service worker：壳走「网络优先 + 缓存兜底」，接口一律走网络。
   —— 网络优先是为了改完代码刷新就能看到新版本，只有断网时才用缓存。 */
var CACHE = 'cixia-v7';
var ASSETS = [
  './',
  'index.html',
  'css/app.css',
  'css/library.css',
  'css/light.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'js/core.js',
  'js/light.js',
  'js/library.js',
  'js/sync.js',
  'js/sync-ui.js',
  'js/android-peers.js',
  'js/forms.js',
  'js/affixes.js',
  'js/groups.js',
  'js/lookup.js',
  'js/pages.js',
  'js/ai.js',
  'js/app.js',
  'js/starter.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll(ASSETS).catch(function () { /* 少一个文件也不阻塞安装 */ });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;      // 有道 / GitHub 之类不拦
  if (url.pathname.indexOf('/api/') === 0) return; // 接口永远走网络

  e.respondWith(
    fetch(req).then(function (res) {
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
