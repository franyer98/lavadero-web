// Guarda la app en el celular para que abra al instante y sin internet.
// - Pantallas y código: se abren desde la copia guardada de esta versión (rápido).
//   Cuando hay versión nueva, la app la detecta y recarga sola (index.html?v=...): eso sí va a internet.
// - Fotos y voz: copia guardada permanente (no se vuelven a bajar con cada versión).
const VERSION = "2026-12-02 07:47";
const VTAG = VERSION.replace(" ", "_");
const CACHE = "caja-" + VERSION;
const MEDIOS = "caja-medios";
const BASE = new URL("./", self.location).pathname;
const NUCLEO = ["index.html", "app.js", "app.css", "config.js", "logo.png", "icon-192.png"].map(p => BASE + p);

// Cada archivo se pide con una dirección única (?v=versión) para que los servidores de GitHub
// no entreguen una copia vieja (la guardan hasta 10 min). Se guarda con su nombre normal.
// Si index.html no es de esta versión, la instalación falla y se reintenta luego (no se guarda una mezcla).
async function bajar(c, u) {
  const res = await fetch(u + "?v=" + encodeURIComponent(VTAG), { cache: "no-store" });
  if (!res.ok) throw new Error("HTTP " + res.status + " " + u);
  if (u.endsWith("index.html") && !(await res.clone().text()).includes("v=" + VTAG)) throw new Error("index.html viejo");
  await c.put(u, res);
}
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(NUCLEO.map(u => bajar(c, u).catch(err => { if (u.endsWith("index.html") || /\.(js|css)$/.test(u)) throw err; }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("caja-") && k !== CACHE && k !== MEDIOS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const guardar = (nombre, req, res) => { if (res && res.ok) { const copia = res.clone(); caches.open(nombre).then(c => c.put(req, copia)); } return res; };

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;   // Supabase y otros: directo
  if (/\.apk$|version\.txt$/.test(url.pathname)) return;                                // siempre de internet

  // Fotos, voz e imágenes: primero la copia guardada (permanente)
  if (/\/(fotos|voz)\/|\.(png|jpg|jpeg|mp3|webp)$/.test(url.pathname)) {
    e.respondWith(caches.open(MEDIOS).then(c => c.match(req, { ignoreSearch: true }))
      .then(r => r || caches.match(req, { ignoreSearch: true }))
      .then(r => r || fetch(req).then(res => guardar(MEDIOS, req, res))));
    return;
  }

  const v = url.searchParams.get("v");
  const nav = req.mode === "navigate";
  // Pide una versión distinta a la guardada (actualización): ir a internet, con la copia como respaldo
  const otraVersion = v && v !== VTAG;
  if (otraVersion) {
    e.respondWith(fetch(req, { cache: "no-store" }).catch(() =>
      caches.match(req, { ignoreSearch: true }).then(r => r || (nav ? caches.match(BASE + "index.html") : Response.error()))));
    return;
  }
  // Misma versión (o sin versión): al instante desde la copia guardada; si no está, de internet
  const clave = nav || url.pathname === BASE ? BASE + "index.html" : url.pathname;
  e.respondWith(caches.open(CACHE).then(c => c.match(clave)).then(r => r ||
    fetch(req, { cache: "no-store" }).then(res => guardar(CACHE, clave, res))
      .catch(() => caches.match(req, { ignoreSearch: true }).then(x => x || Response.error()))));
});
