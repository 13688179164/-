/**
 * GOODWORK PWA Service Worker
 * 作用：离线打开应用外壳 + 加速二次加载。
 *
 * 重要发布约定：
 * 1. 每次发布都必须修改 CACHE 版本号（与 index.html 的 ?v= 同步递增），
 *    否则浏览器会继续用旧外壳，出现“新 HTML 配旧 JS”的错配。
 * 2. 这里只预缓存不带 ?v= 的稳定资源；src/ 与 vendor/ 由运行时缓存
 *    在首次访问时自动写入，避免把 6.6MB 的第三方库全部塞进首装体积。
 * 3. 云函数 / CloudBase 请求是跨域 POST，不在本 SW 的缓存范围内。
 */

const CACHE = 'gw-shell-v22-10-20261215a';
const OFFLINE_URL = './index.html';

const PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 逐个写入：单个资源 404 不至于让整个安装失败
    await Promise.all(PRECACHE.map(async (url) => {
      try {
        await cache.add(new Request(url, { cache: 'reload' }));
      } catch (err) {
        console.warn('[SW] 预缓存跳过', url, err && err.message);
      }
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith('gw-shell-') && key !== CACHE)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function isCacheable(request, url) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  if (request.headers.has('range')) return false;
  return true;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (!isCacheable(req, url)) return;

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req));
    return;
  }
  event.respondWith(staleWhileRevalidate(req));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const response = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    if (response && response.ok) {
      // 统一以 index.html 作为离线回退页
      cache.put(OFFLINE_URL, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cached = await cache.match(OFFLINE_URL, { ignoreSearch: true });
    if (cached) return cached;
    return new Response(
      '<!doctype html><meta charset="utf-8"><title>离线</title><body style="background:#05070d;color:#e9d5ab;font-family:system-ui;display:grid;place-items:center;height:100vh">当前网络不可用，请联网后再打开工作台。</body>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);

  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  if (cached) return cached;
  const fresh = await network;
  if (fresh) return fresh;
  return new Response('', { status: 504, statusText: 'Offline' });
}
