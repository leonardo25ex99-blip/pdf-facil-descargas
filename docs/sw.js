// Guarda la app para que abra sin internet. Cambia VERSION en cada actualización.
const VERSION = 'pdffacil-web-15';
const ARCHIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'manifest.webmanifest', 'icono-180.png', 'icono-192.png', 'icono-512.png', 'lib/jszip.min.js', 'lib/docx-preview.min.js', 'herramientas.js', 'camara.js', 'mas.js', 'editor.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Primero internet (para tener siempre la última versión); sin internet, lo guardado.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(r => {
      const copia = r.clone();
      caches.open(VERSION).then(c => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
