// StudyHub service worker v6
// - Pages/scripts: NETWORK first (new versions arrive), cache as offline fallback
// - Firebase SDK + fonts: cache first (so the app also starts offline)
// - Firestore/Auth API calls: never touched
const CACHE_NAME = 'studyhub-v6';
const CORE = ['./', './index.html', './manifest.json', './native-bridge.js'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then(c => Promise.allSettled(CORE.map(u => c.add(u))))   // one missing file must not break install
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never intercept live Firebase API traffic
  if (/(firestore|identitytoolkit|securetoken)\.googleapis\.com|firebaseio\.com/.test(url.hostname)) return;

  // Firebase SDK (versioned, immutable) and Google Fonts: cache first
  if (url.hostname === 'www.gstatic.com' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res && (res.status === 200 || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy));
        }
        return res;
      }))
    );
    return;
  }

  // Own files: network first, fall back to cache when offline
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
    );
  }
});
