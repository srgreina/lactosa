// Service worker: guarda la app para que abra sin conexión. La API de Open Food Facts nunca se cachea aquí.
const VERSION = 'lactosa-2.8.0';
const OCR_CACHE = 'lactosa-ocr-v1'; // lector de fotos (unos 6 MB): se descarga una vez y no se borra al actualizar la app
const SHELL = ['./', 'app.js?v=2.8.0', 'motor.js?v=2.8.0', 'zxing.min.js?v=2.8.0', 'manifest.webmanifest', 'icon-192.png', 'apple-touch-icon.png'];
const ESPERA_RED = 3000; // con poca cobertura se abre la copia guardada en lugar de esperar

self.addEventListener('install', (e) => {
  // cache: 'reload' evita guardar como nueva una copia antigua de la caché del navegador
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== OCR_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

async function primeroCache(cache, req) {
  const c = await caches.open(cache), r = await c.match(req);
  if (r) return r;
  const resp = await fetch(req);
  if (resp.ok) await c.put(req, resp.clone());
  return resp;
}
async function primeroRed(e) {
  const c = await caches.open(VERSION), req = e.request;
  const guardada = await c.match(req) || (req.mode === 'navigate' ? await c.match('./') : undefined);
  const red = fetch(req).then(async (r) => { if (r.ok) await c.put(req, r.clone()); return r; });
  if (!guardada) return red;
  e.waitUntil(red.catch(() => {}));
  const tope = new Promise((ok) => setTimeout(() => ok(guardada), ESPERA_RED));
  return Promise.race([red.then((r) => (r.ok ? r : guardada)).catch(() => guardada), tope]);
}

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API e imágenes externas: red directa
  if (/\/(tesseract[^/]*\.js|worker\.min\.js|spa\.traineddata\.gz)$/.test(u.pathname)) e.respondWith(primeroCache(OCR_CACHE, e.request));
  else if (u.search === '?v=2.8.0') e.respondWith(primeroCache(VERSION, e.request)); // archivos con versión: no cambian
  else if (!u.search) e.respondWith(primeroRed(e)); // el resto, incluida la página: primero red, para recibir actualizaciones
});
