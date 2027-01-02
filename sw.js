/* ===== Makka Juice PWA Service Worker (Offline Cache + Push Notifications) ===== */
const CACHE_NAME = 'makka-juice-pwa-v3.9-nooffers';
const CORE_ASSETS = [
  './',
  './index.html',
  './dashboard.html',
  './manifest.webmanifest',
  './css/tokens.css?v=2026.7',
  './css/menu.css?v=2026.7',
  './css/dashboard.css?v=2026.6',
  './menu-config.js?v=2026.7',
  './supabase-config.js?v=2026.7',
  './js/supabase-client.js?v=2026.8',
  './js/i18n.js?v=2026.7',
  './js/store.js?v=2026.7',
  './js/menu-app.js?v=2026.8','./js/menu-extras.js?v=20261229-2',
  './js/dashboard-app.js?v=2026.6',
  './assets/logo.webp',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/images/hero-banner.webp',
  './assets/images/makka-card-bg.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache Supabase API calls
  if (url.hostname.includes('supabase.co') || url.pathname.includes('/rest/v1/')) return;

  // Cache-first for local images & fonts
  if (url.origin === self.location.origin && (url.pathname.includes('/assets/') || url.pathname.endsWith('.webp') || url.pathname.endsWith('.png'))) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        }).catch(() => cached);
      })
    );
    return;
  }

  // Network-first for HTML, JS, CSS, JSON
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req))
    );
  }
});

// Web Push Notification listener
self.addEventListener('push', (event) => {
  let data = { title: 'عصير مكة 🧃', body: 'لديك تحديث جديد أو عرض خاص من عصير مكة!', url: './index.html' };
  try {
    if (event.data) data = Object.assign(data, event.data.json());
  } catch (e) {
    if (event.data) data.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: './assets/icon-192.png',
      badge: './assets/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      data: { url: data.url || './index.html' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './index.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if ('focus' in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
