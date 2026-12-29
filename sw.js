// 诗云 · Service Worker：让页面可「安装为应用」并在离线时仍能开卷
// 策略：同源 GET 一律「网络优先 + 缓存兜底」，后端 API 与跨域请求直连不缓存。
const CACHE = 'shiyun-shell-v14';

const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './styles/theme.css',
  './src/main.js',
  './src/api.js',
  './src/storage.js',
  './src/localverify.js',
  './src/mapview.js',
  './src/speech.js',
  './assets/cover.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './data/eras.json',
  './data/tolerance.json',
  './data/poets/libai.json',
  './data/poets/anthology.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 后端 API（127.0.0.1:18080）与站外资源：不拦截，直连
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => {
          if (hit) return hit;
          // 离线时的页面导航兜底
          if (req.mode === 'navigate') return caches.match('./index.html');
          return Response.error();
        })
      )
  );
});







