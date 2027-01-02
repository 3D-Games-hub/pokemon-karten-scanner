// Prüft Stopp, Abbrechen und den Preis nach einem Sprachwechsel von Hand.
// Aufruf: node test/sprache-browser.mjs [Bildordner]   (braucht playwright und Netz)
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('playwright');
const wurzel = new URL('../', import.meta.url), bilder = process.argv[2];
const typen = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.replace(/^\/$/, '/index.html');
  try { const c = await readFile(new URL('.' + p, wurzel)); r.writeHead(200, { 'content-type': typen[extname(p)] ?? 'application/octet-stream' }); r.end(c); } catch { r.writeHead(404); r.end(); }
});
await new Promise((ja) => server.listen(0, ja));
const br = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost' } : undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
try {
  const s = await (await br.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'], serviceWorkers: 'block' })).newPage();
  const fehler = []; s.on('pageerror', (e) => fehler.push(e.message));
  const foto = (n) => bilder && s.screenshot({ path: `${bilder}/${n}.png` });
  await s.goto(`http://localhost:${server.address().port}/`);
  const bereit = () => s.waitForFunction(() => /Bereit|Karte in den Rahmen|stillhalten/.test(document.querySelector('#hinweis').textContent));
  await bereit();
  const holen = async (suche, nr) => {
    await s.click('#handsuche'); await s.fill('#s-text', suche); await s.locator('.treffer button', { hasText: nr }).first().click();
    await s.waitForSelector('#f-spr');
  };
  const preis = () => s.textContent('#ergebnis .preis'), ort = () => s.textContent('#ergebnis .fund .neben');

  // Britzigel: direkt umstellen, und ein Eintrag, der früher ohne japanische Ausgabe hängen blieb
  if (!process.env.NUR_ALT) { await holen('Britzigel 109', '109/'); await s.selectOption('#f-spr', 'ja'); await s.waitForFunction(() => /^M6 .*082/.test(document.querySelector('#ergebnis .fund .neben')?.textContent)); console.log('Britzigel', await ort(), await preis()); await s.click('#f-weg'); }
  await holen('Britzigel 109', '109/');
  await s.evaluate(() => new Promise((ja) => { const r = indexedDB.open('karten-scanner'); r.onsuccess = () => { const o = r.result.transaction('sammlung', 'readwrite').objectStore('sammlung'); o.getAll().onsuccess = (x) => { const e = x.target.result[0]; o.delete(e.key); Object.assign(e, { sprache: 'ja', fremd: true, preis: null }); e.key = [e.id, e.variante, e.sprache, e.zustand].join('|'); o.put(e).onsuccess = ja; }; }; }));
  await s.reload(); await bereit(); await s.click('[data-ziel=sammlung]');
  await s.waitForFunction(() => /M6 .*082/.test(document.querySelector('#liste').textContent) && /€/.test(document.querySelector('#liste').textContent)); console.log('hängender Eintrag:', await s.textContent('#liste'));
  await s.locator('#liste button').first().click(); await s.waitForSelector('#d-ausgabe');
  // Andere Ausgabe wählen: Vorschläge, Suche, und ohne Treffer bleibt kein fremder Preis stehen
  await s.click('#d-ausgabe'); await s.waitForSelector('#a-text'); assert.ok(await s.locator('#blatt .treffer button').count() > 1); await foto('ausgabe');
  await s.fill('#a-text', 'SV2D 022'); await s.locator('#blatt .treffer button', { hasText: 'SV2D' }).first().click();
  await s.waitForFunction(() => /^SV2D/.test(document.querySelector('#blatt .kopf .neben')?.textContent)); await s.waitForSelector('#d-ausgabe');
  await s.click('#d-ausgabe'); await s.click('#a-fehlt'); await s.waitForSelector('#d-eigen'); assert.equal(await s.textContent('#blatt .preis'), 'kein Preis');
  console.log('Suche', await s.getAttribute('#blatt a.knopf', 'href')); await foto('fehlt'); await s.click('#d-weg'); await s.click('[data-ziel=scannen]');

  await holen('Nachtara 059/131', '059/131'); const de = await preis();
  await s.selectOption('#f-spr', 'en'); await s.waitForSelector('#f-spr:not([disabled])'); assert.equal(await preis(), de); assert.match(await ort(), /059\/131/);
  await s.selectOption('#f-spr', 'ja');
  await s.waitForFunction(() => document.querySelector('#blatt').open || /^SV/.test(document.querySelector('#ergebnis .fund .neben').textContent));
  await s.waitForFunction(() => /^SV/.test(document.querySelector('#ergebnis .fund .neben').textContent));
  assert.equal(await s.inputValue('#f-spr'), 'ja'); console.log('de/en', de, '-> ja', await ort(), await preis()); await foto('sprache-panel');

  // in den Details zurück auf Deutsch
  await s.click('#f-mehr'); await s.selectOption('#d-spr', 'de');
  await s.waitForFunction(() => document.querySelector('.treffer') || !/SV8a|SV/.test(document.querySelector('#blatt .kopf .neben').textContent));
  if (await s.locator('#blatt .treffer').count()) await s.locator('.treffer button', { hasText: '059/131' }).click();
  await s.waitForFunction(() => /059\/131/.test(document.querySelector('#blatt .kopf .neben')?.textContent)); assert.equal(await s.inputValue('#d-spr'), 'de');
  assert.equal(await s.textContent('#blatt .preis'), de); await s.click('[data-zu]');
  await s.waitForFunction(() => /059\/131/.test(document.querySelector('#ergebnis .fund .neben')?.textContent));
  await s.click('#f-weg');

  // mehrere Ausgaben: Abbrechen ändert nichts, Auswählen wechselt Karte und Preis
  await holen('キチキギス 076/187', '076/187'); await s.selectOption('#f-spr', 'de'); await s.waitForSelector('#blatt .treffer button');
  console.log('Auswahl:', (await s.locator('.treffer button').allTextContents()).join(' | ')); await foto('sprachwahl');
  await s.click('[data-zu]'); await s.waitForSelector('#f-spr:not([disabled])'); assert.equal(await s.inputValue('#f-spr'), 'ja'); assert.match(await ort(), /076\/187/);
  await s.selectOption('#f-spr', 'de'); await s.locator('.treffer button', { hasText: '045/131' }).click();
  await s.waitForFunction(() => /045\/131/.test(document.querySelector('#ergebnis .fund .neben').textContent)); console.log('ja -> de', await ort(), await preis());

  // früher nur im Sprachfeld umgestellter Eintrag: Preis lässt sich nachholen
  await s.evaluate(() => new Promise((ja) => { const r = indexedDB.open('karten-scanner'); r.onsuccess = () => { const o = r.result.transaction('sammlung', 'readwrite').objectStore('sammlung'); o.getAll().onsuccess = (x) => { const e = x.target.result[0]; o.delete(e.key); e.sprache = 'ja'; e.key = [e.id, e.variante, e.sprache, e.zustand].join('|'); o.put(e).onsuccess = ja; }; }; }));
  await s.reload(); await bereit(); await s.click('[data-ziel=sammlung]'); assert.equal(await s.locator('#liste button').count(), 1);
  await s.locator('#liste button').first().click();            // fragt von selbst nach der Ausgabe
  await s.waitForFunction(() => document.querySelector('.treffer') || /SV/.test(document.querySelector('#blatt .kopf .neben').textContent));
  console.log('Nachholen:', (await s.locator('#blatt .treffer button').allTextContents()).join(' | ')); if (await s.locator('#blatt .treffer').count()) await s.locator('.treffer button', { hasText: '076/187' }).click();
  await s.waitForFunction(() => /^SV/.test(document.querySelector('#blatt .kopf .neben')?.textContent)); assert.equal(await s.locator('#d-passt').count(), 0); await s.click('[data-zu]');

  // Knopf in der Sammlung: veralteter Preis wird neu geholt; ohne Netz bleibt der letzte Stand
  const wert = () => s.textContent('#summe'); await s.waitForFunction(() => /[1-9]/.test(document.querySelector('#summe').textContent)); const echt = await wert();
  await s.evaluate(() => new Promise((ja) => { const r = indexedDB.open('karten-scanner'); r.onsuccess = () => { const o = r.result.transaction('sammlung', 'readwrite').objectStore('sammlung'); o.getAll().onsuccess = (x) => { const e = x.target.result[0]; e.preis.preis = e.preis.ab = 99; o.put(e).onsuccess = ja; }; }; }));
  await s.reload(); await bereit(); await s.click('[data-ziel=sammlung]'); assert.match(await wert(), /^99,00/); console.log('echt', echt);
  await s.click('#auffrischen'); await s.waitForFunction(() => /Preise aktualisiert: [-−]/.test(document.body.textContent));
  const frisch = await wert(); assert.match(frisch, /^0,/); assert.ok(await s.isEnabled('#auffrischen')); await foto('auffrischen');
  await s.route('**/api.tcgdex.net/**', (r) => r.abort()); await s.click('#auffrischen');
  await s.waitForFunction(() => /1 von 1 Preisen nicht erreichbar/.test(document.body.textContent));
  assert.equal(await wert(), frisch); assert.ok(await s.isEnabled('#auffrischen')); await s.unroute('**/api.tcgdex.net/**'); console.log('Auffrischen', echt);

  // Vereinfachtes Chinesisch: Set und Nummer von Hand, kein fremder Preis, Rückweg stellt die Ausgabe wieder her
  await s.click('[data-ziel=scannen]'); await holen('Grusha 253', '253/193');
  const west = await ort(), westPreis = await preis();
  await s.selectOption('#f-spr', 'zh'); await s.waitForSelector('#cn, #blatt .treffer button'); if (!await s.locator('#cn').count()) await s.click('#blatt [data-i=cn]');
  await s.selectOption('#cn-set', 'CSV3C'); await s.fill('#cn-nr', '148/130'); await foto('cn'); await s.click('#cn .haupt');
  await s.waitForFunction(() => /^CSV3C.*148\/130/.test(document.querySelector('#ergebnis .fund .neben')?.textContent)); await s.waitForSelector('#f-spr:not([disabled])');
  assert.equal(await preis(), 'kein Preis'); assert.equal(await s.inputValue('#f-spr'), 'zh'); await foto('cn-fertig');
  await s.selectOption('#f-spr', 'de'); await s.waitForFunction((w) => document.querySelector('#ergebnis .fund .neben').textContent === w, west); assert.equal(await preis(), westPreis); console.log('Chinesisch ok', west, westPreis);
  await s.click('#f-weg');

  // Alter Eintrag mit falscher Sprache stellt sich beim Öffnen der Sammlung selbst um; Sortierung mit Überschriften
  await holen('Dedenne TG07', 'TG07');
  await s.evaluate(() => new Promise((ja) => { const r = indexedDB.open('karten-scanner'); r.onsuccess = () => { const o = r.result.transaction('sammlung', 'readwrite').objectStore('sammlung'); o.getAll().onsuccess = (x) => { const e = x.target.result.find((y) => y.nr.startsWith('TG07')); o.delete(e.key); e.sprache = 'ja'; e.key = [e.id, e.variante, e.sprache, e.zustand].join('|'); o.put(e).onsuccess = ja; }; }; }));
  await holen('Glurak 4/102', '4/102'); await s.waitForFunction(() => document.querySelector('#f-spr') && /4\/102/.test(document.querySelector('#ergebnis .fund .neben').textContent)); await s.reload(); await bereit(); await s.click('[data-ziel=sammlung]');
  await s.waitForFunction(() => /S8b/.test(document.querySelector('#liste').textContent)); await s.selectOption('#sortierung', 'sprache');
  const titel = await s.locator('#liste h2, #liste h3').allTextContents(); console.log('Überschriften:', titel.join(' | ')); assert.equal(titel[0], 'Deutsch'); assert.ok(titel.includes('Japanisch')); await foto('sortierung');
  await s.reload(); await bereit(); assert.equal(await s.inputValue('#sortierung'), 'sprache');

  // Karte, die ohne Preis gespeichert wurde, bekommt ihn beim nächsten Öffnen samt Cardmarket-Nummer
  await s.click('[data-ziel=scannen]'); await holen('Mega-Camerupt-ex M1L 013', '013/63'); await s.waitForFunction(() => /Mega-Camerupt.*€/s.test(document.querySelector('#ergebnis').textContent));
  await s.evaluate(() => new Promise((ja) => { const r = indexedDB.open('karten-scanner'); r.onsuccess = () => { const o = r.result.transaction('sammlung', 'readwrite').objectStore('sammlung'); o.getAll().onsuccess = (x) => { const e = x.target.result.find((y) => y.id === 'ja:M1L-013'); e.preis = null; e.geprueft = Date.now() - 36e5; o.put(e).onsuccess = ja; }; }; }));
  await s.reload(); await bereit(); await s.click('[data-ziel=sammlung]'); await s.waitForSelector('#ohnepreis', { state: 'hidden' });
  await s.click('#verkaufen'); assert.doesNotMatch(await s.textContent('#v-liste'), /keine Cardmarket-Nummer/); await s.click('[data-zu]'); console.log('Nummer nachgeholt');

  // Nur eine Sprache: Liste, Anzahl und Gesamtpreis gelten für diese Karten, „Alle Sprachen“ stellt alles wieder her
  const geld = (t) => +t.replace(/[^\d,]/g, '').replace(',', '.'), ges = geld(await wert()), n0 = await s.locator('#liste button').count(), teil = {};
  for (const c of ['de', 'ja']) { await s.selectOption('#nursprache', c); teil[c] = [geld(await wert()), await s.locator('#liste button').count()]; console.log(await s.textContent('#nursprache option:checked'), await wert(), await s.textContent('#anzahl')); if (c === 'de') await foto('nurdeutsch'); }
  assert.ok(Math.abs(teil.de[0] + teil.ja[0] - ges) < 0.011); assert.equal(teil.de[1] + teil.ja[1], n0); assert.match(await s.textContent('#anzahl'), / von /);
  await s.selectOption('#nursprache', ''); assert.equal(geld(await wert()), ges); assert.equal(await s.locator('#liste button').count(), n0);

  // Stopp beendet die Kamera und führt zur Sammlung
  await s.click('[data-ziel=scannen]'); await s.waitForSelector('#stopp:not([hidden])'); await foto('stopp'); await s.click('#stopp');
  assert.ok(await s.isVisible('#sammlung')); assert.equal(await s.evaluate(() => document.querySelector('#video').srcObject), null);
  await s.click('[data-ziel=scannen]'); await s.waitForSelector('#stopp:not([hidden])');
  assert.deepEqual(fehler, []); console.log('ok');
} finally { await br.close(); server.close(); }
