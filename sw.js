// Fonctionnement hors ligne : l'app est servie depuis le cache, et mise à jour en arrière-plan
// (une nouvelle version s'affiche au lancement suivant).
const CACHE = "encre-v4";
const FILES = [
  "./", "index.html", "styles.css", "manifest.webmanifest",
  "main.js", "db.js", "store.js", "paper.js", "covers.js", "library.js", "editor.js", "ink.js", "ui.js", "edstate.js", "canvas.js", "elements.js", "fonts.js", "assets.js", "pdfio.js",
  "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "favicon.png",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then((res) => { if (res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => cached);
    return cached || fresh;
  }));
});
