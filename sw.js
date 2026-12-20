// Service worker: guarda la app para que abra sin conexión. La API de Open Food Facts nunca se cachea aquí.
const VERSION = 'lactosa-2.3.0';
const OCR_CACHE = 'lactosa-ocr-v1'; // lector de fotos (unos 6 MB): se descarga una vez y no se borra al actualizar la app
const SHELL = ['./', 'index.html', 'app.js?v=2.3.0', 'motor.js?v=2.3.0', 'zxing.min.js?v=2.3.0', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== OCR_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API e imágenes externas: red directa
  if (/\/(tesseract[^/]*\.js|worker\.min\.js|spa\.traineddata\.gz)$/.test(u.pathname)) { // lector de fotos: primero caché
    e.respondWith(caches.open(OCR_CACHE).then((c) => c.match(e.request).then((r) => r || fetch(e.request).then((resp) => { if (resp.ok) c.put(e.request, resp.clone()); return resp; }))));
    return;
  }
  // Resto: primero red (para recibir actualizaciones), con respaldo en caché si no hay conexión
  e.respondWith(
    fetch(e.request)
      .then((r) => { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
