// Permite abrir la app sin señal. Los datos los maneja Firestore con su propia caché.
const CACHE = "inspecciones-v10";
const BASE = ["./", "index.html", "estilos.css", "firebase-config.js", "datos-base.js", "almacen.js", "informe-pdf.js", "app.js", "jspdf.umd.min.js", "fuente-72-regular.woff2", "fuente-72-bold.woff2", "manifest.json", "icono-192.png", "icono-512.png"];
const SDK = "https://www.gstatic.com/firebasejs/10.14.1/";
const FIJOS = ["app", "auth", "firestore"].map(m => `${SDK}firebase-${m}.js`);

self.addEventListener("install", ev => ev.waitUntil(caches.open(CACHE).then(c => c.addAll([...BASE, ...FIJOS])).then(() => self.skipWaiting())));
self.addEventListener("activate", ev => ev.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith("inspecciones-") && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener("fetch", ev => {
  const u = new URL(ev.request.url);
  if (ev.request.method !== "GET") return;
  // Archivos de la app: primero la red (para recibir cambios), si falla o demora, la copia guardada
  if (u.origin === location.origin) ev.respondWith(redPrimero(ev.request));
  else if (u.href.startsWith(SDK)) ev.respondWith(copiaPrimero(ev.request));
});
async function redPrimero(req) {
  const c = await caches.open(CACHE);
  const red = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
  const copia = await c.match(req, { ignoreSearch: true });
  if (!copia) return red;
  return Promise.race([red.catch(() => copia), new Promise(ok => setTimeout(() => ok(copia), 3000))]);
}
async function copiaPrimero(req) {
  const c = await caches.open(CACHE), copia = await c.match(req);
  if (copia) return copia;
  const r = await fetch(req);
  if (r.ok || r.type === "opaque") c.put(req, r.clone());
  return r;
}
