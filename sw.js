// 離線快取：安裝時預存整個網站；修改任何檔案後請更新 VERSION
const VERSION = 'v1.0.0';
const CACHE = `pt-ubike-${VERSION}`;
const DEV = ['localhost', '127.0.0.1'].includes(self.location.hostname); // 本機開發時以網路優先，改檔即生效
const FILES = [
  './', 'index.html', 'manifest.json', 'css/style.css',
  'js/main.js', 'js/world.js', 'js/landmarks.js', 'js/actors.js', 'js/router.js', 'js/camera.js', 'js/audio.js',
  'js/tour.js', 'js/live.js', 'js/panels.js', 'js/content.js', 'js/fare.js', 'js/util.js',
  'data/city.json', 'data/stations.json',
  'vendor/three/three.module.min.js', 'vendor/three/three.core.js', 'vendor/three/Water.js', 'vendor/three/BufferGeometryUtils.js',
  'vendor/gsap.min.js', 'vendor/Tone.js',
  'assets/icons/icon.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/icon-maskable-512.png', 'assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' 避免把 HTTP 快取中的舊檔寫入新版本
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pt-ubike-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // 只處理同源 GET；即時站點 API 直接走網路，失敗時由程式改用快照
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const page = e.request.mode === 'navigate';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // 頁面以網路優先、離線才用快取；其餘檔案以快取優先，由 VERSION 控制更新（本機開發除外）
    const hit = await cache.match(page ? 'index.html' : e.request, { ignoreSearch: true });
    if (!page && !DEV && hit) return hit;
    try {
      const res = await fetch(e.request);
      return res.ok || !hit ? res : hit;
    } catch (err) {
      if (hit) return hit;
      throw err;
    }
  })());
});
