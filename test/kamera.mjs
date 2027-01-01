// Durchlauf im echten Browser mit nachgestellter Kamera: scannt zwei Karten,
// prüft Preis, Speicherung über Neuladen hinweg, Suche, Sicherung und Offline-Start.
// Aufruf: node test/kamera.mjs <id1> <id2> [Bildordner]   (braucht playwright)
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('playwright');
const [, , A, B, bilder] = process.argv, wurzel = new URL('../', import.meta.url);
const d = JSON.parse(await readFile(new URL('daten/karten.json', wurzel))), k = (id) => (id.startsWith('ja:') ? d.asien.find((x) => x[0] === id.slice(3)) : d.karten.find((x) => x[0] === id));

const film = [];
const szene = async (id, dreh = 0) => {
  const tisch = sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#6b5a48' } });
  if (id) {
    const roh = Buffer.from(await (await fetch(`https://assets.tcgdex.net/${k(id)[5]}/high.webp`)).arrayBuffer());
    const c = await sharp(roh).ensureAlpha().resize(470).rotate(dreh, { background: '#0000' }).png().toBuffer(), m = await sharp(c).metadata();
    tisch.composite([{ input: c, left: Math.round((1920 - m.width) / 2) + 8, top: Math.round(+(process.env.MITTE ?? 525) - m.height / 2) }]);
  }
  return tisch.jpeg({ quality: 82 }).toBuffer();
};
const leer = await szene(null), a = await szene(A, 2), b = await szene(B, -2);
for (const [f, n] of [[leer, 40], [a, 110], [leer, 50], [b, 110]]) for (let i = 0; i < n; i++) film.push(f);
const datei = `/tmp/kamera-${process.pid}.mjpeg`; await writeFile(datei, Buffer.concat(film));

const typen = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname;
  try { const c = await readFile(new URL('.' + (p === '/' ? '/index.html' : p), wurzel)); r.writeHead(200, { 'content-type': typen[extname(p === '/' ? 'index.html' : p)] ?? 'application/octet-stream' }); r.end(c); } catch { r.writeHead(404); r.end(); }
});
await new Promise((ja) => server.listen(0, ja)); const url = `http://localhost:${server.address().port}/`;
const br = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost' } : undefined,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${datei}`] });
try {
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera'], acceptDownloads: true }), s = await c.newPage();
  const fehler = []; s.on('pageerror', (e) => { console.log('Seitenfehler', e.message); fehler.push(e.message); }); s.on('console', (m) => /error|warning/.test(m.type()) && fehler.push(m.text()));
  const foto = (n) => bilder && s.screenshot({ path: `${bilder}/${n}.png` });
  await s.goto(url); await s.click('#start');
  for (const id of [A, B]) {
    await s.waitForFunction((n) => document.querySelector('.fund h2')?.textContent === n && /Gespeichert/.test(document.querySelector('#ergebnis').textContent), k(id)[3], { timeout: 25000 });
    console.log('erkannt:', (await s.textContent('#ergebnis')).replace(/\s+/g, ' ').trim()); await foto('scan-' + id.replace(':', '_'));
  }
  const ausf = s.locator('.chips button');
  if (await ausf.count()) { await ausf.nth(1).click(); await s.waitForTimeout(300); console.log('umgestellt:', await s.textContent('.preis')); }
  await s.click('[data-ziel=sammlung]'); await s.waitForSelector('#liste button'); await s.waitForTimeout(1200); await foto('sammlung');
  const summe = await s.textContent('#summe'); console.log('Summe', summe, '|', await s.textContent('#anzahl'), '|', await s.textContent('#stand'));
  assert.equal(await s.locator('#liste button').count(), 2);
  await s.reload(); await s.click('[data-ziel=sammlung]'); await s.waitForSelector('#liste button'); assert.equal(await s.textContent('#summe'), summe);
  await s.locator('#liste button').first().click(); await s.waitForTimeout(1500); await foto('details'); await s.click('#d-plus'); await s.waitForTimeout(200);
  assert.equal(await s.textContent('.menge output'), '2'); await s.click('[data-zu]');
  await s.click('#mehr'); const [dl] = await Promise.all([s.waitForEvent('download'), s.click('#m-aus')]); const sich = await readFile(await dl.path());
  assert.equal(JSON.parse(sich).karten.length, 2);
  await s.setInputFiles('#m-ein', { name: 's.json', mimeType: 'application/json', buffer: sich }); await s.waitForSelector('#blatt:not([open])', { state: 'attached' });
  assert.match(await s.textContent('#anzahl'), /^3 Karten/);
  await s.click('[data-ziel=scannen]'); await s.click('#handsuche'); await s.fill('#s-text', k(A)[3]); await s.waitForSelector('.treffer button'); await foto('suche'); await s.click('[data-zu]');
  await c.setOffline(true); server.closeAllConnections(); server.close(); await s.reload(); await s.click('[data-ziel=sammlung]'); await s.waitForSelector('#liste button');
  assert.match(await s.textContent('#anzahl'), /^3 Karten/); console.log('offline ok');
  await c.setOffline(false); await s.click('[data-ziel=scannen]'); await s.waitForFunction(() => /Karte in den Rahmen|Erfasst/.test(document.querySelector('#hinweis').textContent)); console.log('offline: Erkennung geladen');
  // Echte Fotos: FOTOS=datei=erwarteter Name,datei=…
  for (const f of (process.env.FOTOS ?? '').split(',').filter(Boolean)) {
    const [datei, name] = f.split('='); const t = Date.now();
    await s.setInputFiles('#foto', datei);
    await s.waitForFunction(() => /wird gesucht/.test(document.querySelector('#ergebnis').textContent)); await s.waitForFunction(() => !/wird (gesucht|geladen)/.test(document.querySelector('#ergebnis').textContent), null, { timeout: 30000 });
    console.log('Foto', name, Date.now() - t, 'ms:', (await s.textContent('#ergebnis')).replace(/\s+/g, ' ').trim().slice(0, 260)); await foto('foto-' + datei.split('/').pop().replace(/\.\w+$/, '').slice(-8));
  }
  console.log('Fehler:', fehler.filter((f) => !/ERR_INTERNET|ERR_CONNECTION/.test(f)));
} catch (e) {
  const s = br.contexts()[0]?.pages()[0];
  if (s) { console.log('Stand:', await s.textContent('#hinweis'), '|', await s.textContent('#ergebnis')); if (bilder) await s.screenshot({ path: `${bilder}/fehler.png` }); }
  throw e;
} finally { await br.close(); server.close(); }
