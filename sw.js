// Service Worker SOBAT BK Super App.
// Naikkan VERSION setiap kali ada pembaruan besar agar cache lama dibersihkan otomatis.
const VERSION = 'superapp-v43';
const SHELL = ['./', './index.html', './guru.html', './shell.css', './shell.js', './shared/config.js', './manifest.json',
               './assets/logo-sobatbk.png', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;                               // POST ke Supabase dll: jangan diintersep
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                // CDN / Supabase / Drive: langsung ke jaringan
  if (url.pathname.includes('/apps/')) return;                    // aplikasi anak: selalu versi terbaru dari jaringan
  // Shell: network-first, cadangan cache (agar tetap terbuka saat koneksi buruk)
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
  );
});
