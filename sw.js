// App und Kartendaten offline verfügbar halten. Erst das Netz, dann der Speicher;
// die großen Merkmale tragen ihren Stand in der Adresse und werden nur einmal geladen.
const LAGER = 'karten-scanner';
const DATEIEN = ['./', 'app.css', 'js/app.js', 'js/worker.js', 'js/erkennung.js', 'js/lesen.js', 'daten/leser.bin', 'js/preise.js', 'js/speicher.js', 'js/verkauf.js', 'js/verkaufsblatt.js', 'js/buch.js', 'js/buchblatt.js', 'manifest.webmanifest', 'icons/dex-192.png', 'icons/ohne-bild.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(LAGER).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(LAGER), gross = u.pathname.endsWith('/merkmale.bin');
    const da = gross && await c.match(e.request);
    if (da) return da;
    try {
      const a = await fetch(e.request, gross ? {} : { cache: 'no-cache' });
      if (a.ok) {
        if (gross) for (const k of await c.keys()) if (new URL(k.url).pathname === u.pathname) await c.delete(k);
        await c.put(e.request, a.clone());
      }
      return a;
    } catch (f) {
      const alt = await c.match(e.request, { ignoreSearch: !gross });
      if (alt) return alt;
      throw f;
    }
  })());
});
