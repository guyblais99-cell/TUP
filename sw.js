/* Offline support for The Unforgiving Path.
   The page is network first, so an online player always gets the newest build (online games need matching versions).
   Everything else is cache first. Raise VERSION when an icon or the manifest changes. */
const VERSION = 'v1', CACHE = 'tup-' + VERSION, PAGE = new URL('./', self.registration.scope).href;
const FILES = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'favicon-32.png'];
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito+Sans:wght@400;600;700&display=swap';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

/* fonts are a nicety: failing to fetch them must never stop the install */
const cacheFonts = async cache => {
  try {
    const res = await fetch(FONT_CSS);
    if (!res.ok) return;
    const css = await res.clone().text();
    await cache.put(FONT_CSS, res);
    /* only the plain Latin files; other alphabets are cached if they are ever used */
    const urls = new Set([...css.matchAll(/\/\* latin \*\/[^}]*?url\((https:[^)]+)\)/g)].map(m => m[1]));
    await Promise.allSettled([...urls].map(u => cache.add(u)));
  } catch (e) {}
};

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  await cacheFonts(cache);
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('tup-') && k != CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

const page = async e => {
  const cache = await caches.open(CACHE), saved = await cache.match(PAGE);
  const live = fetch(e.request).then(async res => {
    if (res.ok && !res.redirected) await cache.put(PAGE, res.clone());
    return res;
  });
  if (!saved) return live;
  e.waitUntil(live.catch(() => {}));
  /* on a very slow connection, open the saved copy instead of a blank screen */
  const slow = new Promise(r => setTimeout(r, 4000, saved));
  return Promise.race([live.then(res => res.status >= 500 ? saved : res, () => saved), slow]);
};

const asset = async req => {
  const cache = await caches.open(CACHE), saved = await cache.match(req, { ignoreVary: true });
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok || res.type == 'opaque') await cache.put(req, res.clone());
  return res;
};

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method != 'GET') return;
  if (req.mode == 'navigate') {
    if (url.origin + url.pathname == PAGE || url.origin + url.pathname == PAGE + 'index.html') e.respondWith(page(e));
  } else if (FONT_HOSTS.includes(url.hostname) || url.href.startsWith(PAGE)) e.respondWith(asset(req));
});
