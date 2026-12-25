// 앱 화면·과거 기록 파일을 저장해 빨리 열리게 한다. 늘 새로 받아 보고, 안 되면 저장본을 쓴다.
const CACHE = 'billion-plan-v0.1.1';
const FILES = ['./', 'gate.js', 'index.html', 'css/app.css', 'js/data.js', 'js/sim.js', 'js/app.js', 'updater.js', 'manifest.webmanifest', 'data/history.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => c.add(f).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('billion-plan-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== location.origin) return;
  const url = new URL(e.request.url);
  const isSw = url.pathname.endsWith('/sw.js');   // 새 버전 확인(sw.js?upd=…)은 저장하지 않음
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((r) => { if (r.ok && !isSw) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
