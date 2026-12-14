// service worker פשוט: מאפשר התקנה, ושומר את קבצי המסכים לפתיחה מהירה.
// הנתונים עצמם תמיד מגיעים מהרשת.
const CACHE = 'second-brain-v35';
const SHELL = ['./', 'index.html', 'login.html', 'save.html', 'item.html', 'chat.html', 'topics.html', 'news.html', 'skills.html', 'css/style.css',
  'js/common.js', 'js/skills.js', 'js/supabase.js', 'js/config.js', 'manifest.json', 'icons/logo.svg', 'icons/icon-v2-192.png', 'icons/bg-mobile.jpg', 'icons/bg-desktop.jpg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// ---- שיתוף מהטלפון (share target) ----
// קישור: מעבירים לדף השמירה בכתובת, כמו קודם.
// קובץ (למשל סרטון שהורדת מאינסטגרם): שומרים אותו זמנית בדפדפן, ודף השמירה מעלה אותו.
function openInbox() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('share-inbox', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function putShared(files) {
  const db = await openInbox();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').put(files, 'pending');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
async function handleShare(request) {
  const scope = self.registration.scope;
  try {
    const form = await request.formData();
    const files = form.getAll('media').filter((f) => f && typeof f === 'object' && f.size > 0);
    const q = new URLSearchParams();
    ['title', 'text', 'url'].forEach((k) => { const v = form.get(k); if (v) q.set(k, String(v).slice(0, 2000)); });
    if (files.length) {
      await putShared(files.map((f) => ({ name: f.name || 'shared-file', type: f.type || '', blob: f })));
      q.set('shared-files', String(files.length));
    }
    return Response.redirect(`${scope}save.html?${q.toString()}`, 303);
  } catch {
    return Response.redirect(`${scope}save.html?share-error=1`, 303);
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/save.html')) {
    e.respondWith(handleShare(e.request));
    return;
  }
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
