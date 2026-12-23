// Guarda la app en el móvil para que funcione sin cobertura.
const CACHE = "salvamar-v2";
const ARCHIVOS = ["./", "index.html", "estilos.css?v=2", "app.js?v=2", "manifest.json", "img/logo.png", "img/icono192.png", "img/icono512.png",
  "lib/jspdf.umd.min.js", "lib/jspdf.plugin.autotable.min.js"];

self.addEventListener("install", (e) => e.waitUntil(self.skipWaiting() && caches.open(CACHE).then((c) => c.addAll(ARCHIVOS))));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
));
// primero la red (para coger las mejoras) y, si no hay, lo guardado
self.addEventListener("fetch", (e) => {
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }).then((r) => {
      const copia = r.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match(e.request))
  );
});
