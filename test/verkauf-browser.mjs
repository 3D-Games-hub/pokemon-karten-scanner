// Verkaufsblatt im Browser: wählen, Preis setzen, Dateien ausgeben, Zustand ändern, Neuladen.
// Aufruf: node test/verkauf-browser.mjs [Bildordner]   (braucht playwright)
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('playwright');
const wurzel = new URL('../', import.meta.url), bilder = process.argv[2];
const typen = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html');
  try { const c = await readFile(new URL('.' + p, wurzel)); r.writeHead(200, { 'content-type': typen[extname(p)] ?? 'application/octet-stream' }); r.end(c); } catch { r.writeHead(404); r.end(); }
});
await new Promise((ja) => server.listen(0, ja));
const br = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost' } : undefined });
try {
  const c = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true }), s = await c.newPage(), fehler = [];
  s.on('pageerror', (e) => fehler.push(e.message));
  await s.goto(`http://localhost:${server.address().port}/`);
  const k = (id, name, en, set, nr, variante, varianteName, menge, preis, produkt) => ({ id, name, en, setName: set, nr, bild: '', variante, varianteName, menge, sprache: 'de', zustand: 'NM', neu: 1, geprueft: Date.now(), preis: produkt ? { preis, trend: preis, ab: null, t7: null, t30: null, stand: '2027-01-01T12:00:00Z', produkt } : null });
  const karten = [k('sv08.5-059', 'Nachtara', 'Umbreon', 'Prismatische Entwicklungen', '059/131', 'holo', 'Holo', 3, 0.34, 805448),
    k('sv08.5-059', 'Nachtara', 'Umbreon', 'Prismatische Entwicklungen', '059/131', 'reverse-masterball', 'Reverse Holo, Meisterball', 1, 71.59, 806491),
    k('base1-4', 'Glurak', 'Charizard', 'Grundset', '4/102', 'holo', 'Holo', 1, 400, 273699), k('ohne-1', 'Testkarte', '', 'Grundset', '9/102', 'normal', 'Normal', 1)];
  await s.click('[data-ziel=sammlung]'); await s.click('#mehr');
  await s.setInputFiles('#m-ein', { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'kartensammlung', version: 1, karten })) });
  await s.waitForSelector('#blatt:not([open])', { state: 'attached' });
  if (bilder) await s.screenshot({ path: `${bilder}/sammlung.png` });
  // Filter „Kein Preis“, zusammen mit der Suche; mit eigenem Preis verschwindet er wieder
  await s.waitForSelector('#liste button');
  const zahlKarten = () => s.locator('#liste button').count(), alleKarten = await zahlKarten();
  await s.waitForSelector('#ohnepreis:not([hidden])'); assert.equal(await s.textContent('#ohnepreis'), 'Kein Preis (1)'); await s.click('#ohnepreis');
  assert.equal(await zahlKarten(), 1); assert.match(await s.textContent('#liste'), /Testkarte/); if (bilder) await s.screenshot({ path: `${bilder}/ohnepreis.png` });
  await s.fill('#filtertext', 'Glurak'); assert.equal(await zahlKarten(), 0); await s.fill('#filtertext', '');
  const eigen = async (w) => { await s.locator('#liste button').filter({ hasText: 'Testkarte' }).click(); await s.fill('#d-eigen', w); await s.press('#d-eigen', 'Tab'); await s.waitForTimeout(500); await s.click('[data-zu]'); };
  await eigen('3'); await s.waitForSelector('#ohnepreis', { state: 'hidden' }); assert.equal(await zahlKarten(), alleKarten);
  await eigen(''); await s.waitForSelector('#ohnepreis:not([hidden])'); assert.equal(await zahlKarten(), alleKarten);
  await s.click('#verkaufen'); assert.ok(await s.isDisabled('#v-pt'));
  await s.click('[data-wahl=doppelte]'); await s.waitForFunction(() => /^2 Karten/.test(document.querySelector('#v-summe').textContent));
  await s.click('[data-wahl=alle]'); await s.waitForFunction(() => /^6 Karten/.test(document.querySelector('#v-summe').textContent));
  const reihe = s.locator('.verkauf li').filter({ hasText: 'Meisterball' });
  await reihe.locator('input').fill('80,5'); await reihe.locator('input').press('Tab');
  await s.locator('.verkauf li').filter({ hasText: 'Glurak' }).locator('[data-um="-1"]').click();
  await s.waitForFunction(() => /^5 Karten.*81,52/.test(document.querySelector('#v-summe').textContent));
  if (bilder) { await s.screenshot({ path: `${bilder}/verkauf.png` }); await s.locator('#v-tab').scrollIntoViewIfNeeded(); await s.screenshot({ path: `${bilder}/verkauf-unten.png` }); }
  const laden = async (k) => { const [d] = await Promise.all([s.waitForEvent('download'), s.click(k)]); return readFile(await d.path(), 'utf8'); };
  const pt = await laden('#v-pt'); console.log(pt); assert.match(pt, /806491,1,Umbreon,Prismatic Evolutions,059,NM,German,false,true,false,80\.50,,ReverseMasterballHolo,/); assert.equal(pt.trim().split('\n').length, 3);
  const tab = await laden('#v-tab'); console.log(tab); assert.equal(tab.split('\r\n').length, 4); assert.match(await s.textContent('#v-hinweis'), /Testkarte/);
  await s.click('[data-zu]'); await s.reload(); await s.click('[data-ziel=sammlung]'); await s.click('#verkaufen');
  assert.match(await s.textContent('#v-summe'), /^5 Karten.*81,52/); await s.click('[data-zu]');
  // Anderer Zustand: Auswahl bleibt, eigener Preis fällt weg
  await s.locator('#liste button').filter({ hasText: '71,59' }).click(); await s.selectOption('#d-zus', 'EX'); await s.waitForTimeout(1500); await s.click('[data-zu]');
  await s.click('#verkaufen'); assert.equal(await reihe.locator('input').inputValue(), ''); assert.match(await reihe.locator('output').textContent(), /1\/1/);
  await s.click('[data-zu]');
  // Finanzen: Einkauf und Verkauf aus den Details, Sammlung schrumpft, Löschen legt zurück, Sicherung enthält alles
  const auf = () => s.locator('#liste button').filter({ hasText: 'Glurak' }).click();
  await auf(); await s.waitForTimeout(1500); if (bilder) await s.screenshot({ path: `${bilder}/details.png` });
  await s.click('#d-kauf'); await s.fill('#b-betrag', '250'); await s.fill('#b-wo', 'Flohmarkt'); await s.click('#b-form .haupt'); await s.waitForSelector('#blatt:not([open])', { state: 'attached' });
  await auf(); await s.waitForTimeout(1500); if (bilder) { await s.locator('[data-buchung]').scrollIntoViewIfNeeded(); await s.screenshot({ path: `${bilder}/kosten.png` }); } await s.click('[data-buchung]'); assert.equal(await s.inputValue('#b-betrag'), '250,00'); await s.click('[data-zu]');
  await auf(); await s.waitForTimeout(1500); await s.click('#d-verk'); assert.equal(await s.inputValue('#b-einkauf'), '250,00');
  await s.click('#b-form .haupt'); assert.match(await s.textContent('#meldung'), /Betrag/);
  await s.fill('#b-betrag', '400'); await s.fill('#b-gebuehr', '20'); await s.fill('#b-versand', '5'); await s.fill('#b-porto', '4,5'); if (bilder) await s.screenshot({ path: `${bilder}/formular.png` });
  await s.click('#b-form .haupt'); await s.waitForSelector('#blatt:not([open])', { state: 'attached' });
  await s.waitForFunction(() => !/Glurak/.test(document.querySelector('#liste').textContent));
  await s.reload(); await s.click('[data-ziel=finanzen]'); await s.waitForSelector('.buchungen button'); assert.match(await s.textContent('.betrag'), /130,50/);
  if (bilder) await s.screenshot({ path: `${bilder}/finanzen.png`, fullPage: true });
  // Sendung: offen, dann verschickt mit Nummer und Link, dann angekommen
  await s.click('[data-sendung]'); await s.fill('#b-sendung', 'rr 123 456 789 de'); if (bilder) await s.screenshot({ path: `${bilder}/sendung.png` });
  await s.click('#b-form .haupt'); await s.waitForSelector('.pakete a.knopf'); assert.match(await s.getAttribute('.pakete a.knopf', 'href'), /deutschepost.*piececode=RR123456789DE$/);
  if (bilder) await s.screenshot({ path: `${bilder}/pakete.png` });
  console.log(await laden('#b-tab')); await s.click('[data-da]'); await s.waitForSelector('.pakete', { state: 'detached' });
  // Kosten nachträglich ändern: Einkauf 250 -> 200 €, Verkauf rechnet mit; danach Gebühr
  await s.locator('.buchungen button').filter({ hasText: 'Einkauf,' }).click(); await s.fill('#b-betrag', '200'); await s.click('#b-form .haupt'); await s.waitForFunction(() => /180,50/.test(document.querySelector('.betrag').textContent));
  await s.locator('.buchungen button').filter({ hasText: 'Verkauf,' }).click(); assert.equal(await s.inputValue('#b-einkauf'), '200,00'); await s.fill('#b-gebuehr', '10'); await s.click('#b-form .haupt'); await s.waitForFunction(() => /190,50/.test(document.querySelector('.betrag').textContent));
  await s.click('[data-ziel=sammlung]'); await s.click('#mehr'); const sich = JSON.parse(await laden('#m-aus')); assert.equal(sich.buchungen.length, 2); await s.click('[data-zu]');
  await s.click('[data-ziel=finanzen]'); await s.locator('.buchungen button').filter({ hasText: 'Verkauf,' }).click(); await s.click('#b-weg'); await s.waitForSelector('#blatt:not([open])', { state: 'attached' });
  await s.click('[data-ziel=sammlung]'); assert.equal(await s.locator('#liste button').filter({ hasText: 'Glurak' }).count(), 1);
  await s.click('#mehr'); await s.setInputFiles('#m-ein', { name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sich)) }); await s.waitForSelector('#blatt:not([open])', { state: 'attached' });
  await s.click('[data-ziel=finanzen]'); assert.equal(await s.locator('.buchungen button').count(), 2);
  // Bestehende Sammlung aus der alten Datenbankfassung übersteht die Umstellung
  const alt = await (await br.newContext()).newPage(); await alt.route('**/js/app.js', (r) => r.abort()); await alt.goto(`http://localhost:${server.address().port}/`);
  await alt.evaluate(() => new Promise((ja) => { const r = indexedDB.open('karten-scanner', 1); r.onupgradeneeded = () => r.result.createObjectStore('sammlung', { keyPath: 'key' });
    r.onsuccess = () => { const t = r.result.transaction('sammlung', 'readwrite'); t.objectStore('sammlung').put({ key: 'x|holo|de|NM', id: 'x', variante: 'holo', varianteName: 'Holo', sprache: 'de', zustand: 'NM', menge: 2, name: 'Alt', en: '', setName: 'S', nr: '1', bild: '', preis: null, geprueft: Date.now(), neu: 1 }); t.oncomplete = () => { r.result.close(); ja(); }; }; }));
  await alt.unroute('**/js/app.js'); await alt.reload(); await alt.click('[data-ziel=sammlung]'); await alt.waitForSelector('#liste button'); assert.match(await alt.textContent('#anzahl'), /^2 Karten/);
  console.log('Seitenfehler:', fehler); assert.equal(fehler.length, 0);
} finally { await br.close(); server.closeAllConnections(); server.close(); }
