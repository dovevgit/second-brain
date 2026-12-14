// service worker פשוט: מאפשר התקנה, ושומר את קבצי המסכים לפתיחה מהירה.
// הנתונים עצמם תמיד מגיעים מהרשת.
const CACHE = 'second-brain-v31';
const SHELL = ['./', 'index.html', 'login.html', 'save.html', 'item.html', 'chat.html', 'topics.html', 'news.html', 'skills.html', 'css/style.css',
  'js/common.js', 'js/skills.js', 'js/supabase.js', 'js/config.js', 'manifest.json', 'icons/logo.svg', 'icons/icon-v2-192.png', 'icons/bg-mobile.jpg', 'icons/bg-desktop.jpg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // קודם רשת, ואם אין חיבור, מהמטמון
  e.respondWith(
    // no-cache: תמיד בודקים מול השרת אם יש גרסה חדשה, ולא מסתפקים בזיכרון של הדפדפן
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
