// Lädt Kartenliste und Kartenbilder von TCGdex und erzeugt daraus
//   daten/karten.json    Namen, Nummern, Sets, Bildadressen
//   daten/merkmale.bin   Merkmalsvektoren für die Bilderkennung
// Bereits berechnete Karten werden übernommen, nur neue werden geladen.
// Aufruf: node werkzeug/datenbank.mjs [--nur set1,set2]
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { DIM, VERSION, merkmale, packen, rechteck } from '../js/erkennung.js';

const API = 'https://api.tcgdex.net/v2';
const ziel = new URL('../daten/', import.meta.url);
const nurArg = process.argv.indexOf('--nur');
const nur = nurArg > 0 ? new Set(process.argv[nurArg + 1].split(',')) : null;

async function holen(url, art = 'json') {
  for (let v = 0; ; v++) {
    try {
      const a = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (a.status === 404) return null;
      if (!a.ok) throw new Error(`${a.status} ${url}`);
      return art === 'json' ? await a.json() : Buffer.from(await a.arrayBuffer());
    } catch (e) {
      if (v === 4) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** v));
    }
  }
}

const [en, de, setsEn, setsDe, pocket] = await Promise.all([
  holen(`${API}/en/cards`), holen(`${API}/de/cards`),
  holen(`${API}/en/sets`), holen(`${API}/de/sets`),
  holen(`${API}/en/series/tcgp`),           // Handyspiel „Pocket“: keine echten Karten
]);
if (!en?.length || !de?.length || !setsEn?.length || !pocket?.sets?.length) throw new Error('Kartenliste unvollständig, Abbruch.');
const digital = new Set(pocket.sets.map((s) => s.id));
const setVon = (id) => id.slice(0, id.lastIndexOf('-'));

const sets = {};
for (const s of [...setsEn, ...setsDe]) {
  if (digital.has(s.id)) continue;
  sets[s.id] = [s.name, s.cardCount?.official ?? 0];  // deutscher Name überschreibt den englischen
}
const karten = new Map();
for (const [liste, sprache] of [[en, 'en'], [de, 'de']]) for (const k of liste) {
  const set = k.set?.id ?? setVon(k.id);
  if (digital.has(set) || (nur && !nur.has(set))) continue;
  const e = karten.get(k.id) ?? { id: k.id, set, nr: String(k.localId) };
  e[sprache] = k.name;
  if (k.image) e['bild_' + sprache] = k.image;
  karten.set(k.id, e);
}

const alt = new Map();
try {
  const a = JSON.parse(await readFile(new URL('karten.json', ziel), 'utf8'));
  const v = new Int8Array((await readFile(new URL('merkmale.bin', ziel))).buffer.slice(0));
  if (a.version === VERSION && v.length === (a.mitBild ?? a.karten.length) * DIM) {
    a.karten.slice(0, v.length / DIM).forEach((k, i) => alt.set(k[0], v.slice(i * DIM, (i + 1) * DIM)));
  }
} catch { /* erster Lauf */ }

const liste = [...karten.values()].filter((k) => k.bild_en || k.bild_de);
const vektoren = new Array(liste.length);
let naechste = 0, neu = 0;
const fehler = [];
async function arbeiter() {
  while (naechste < liste.length) {
    const i = naechste++, k = liste[i];
    if (alt.has(k.id)) { vektoren[i] = alt.get(k.id); continue; }
    for (const basis of [k.bild_en, k.bild_de]) {
      if (!basis || vektoren[i]) continue;
      try {
        const roh = await holen(`${basis}/low.webp`, 'bild');
        if (!roh) continue;
        const { data, info } = await sharp(roh).flatten({ background: '#888' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        vektoren[i] = packen(merkmale({ data, width: info.width, height: info.height }, rechteck(0, 0, info.width, info.height)));
      } catch (e) { fehler.push(`${k.id}: ${e.message}`); }
    }
    if (vektoren[i] && ++neu % 500 === 0) console.log(`${neu} neue Bilder`);
  }
}
await Promise.all(Array.from({ length: 12 }, arbeiter));

const fertig = liste.map((k, i) => [k, vektoren[i]]).filter((e) => e[1]);
// Ohne Bild nicht erkennbar, aber über die Suche zu finden; sie stehen hinten in der Liste
const drin = new Set(fertig.map(([k]) => k.id)), ohneBild = [...karten.values()].filter((k) => !drin.has(k.id));
if (fertig.length < alt.size * 0.95) throw new Error(`Nur ${fertig.length} statt ${alt.size} Karten, Abbruch.`);
await mkdir(ziel, { recursive: true });
const bin = new Int8Array(fertig.length * DIM);
fertig.forEach(([, v], i) => bin.set(v, i * DIM));
const kurz = (k) => {
  // [id, set, nummer, name deutsch, name englisch (falls anders), Bild deutsch?, Bild]
  const bild = drin.has(k.id) ? k.bild_de ?? k.bild_en : '';
  return [k.id, k.set, k.nr, k.de ?? k.en, k.en && k.en !== k.de && k.de ? k.en : 0, bild.replace('https://assets.tcgdex.net/', '')];
};
const benutzt = new Set([...karten.values()].map((k) => k.set));
await writeFile(new URL('merkmale.bin', ziel), bin);
await writeFile(new URL('karten.json', ziel), JSON.stringify({
  version: VERSION, stand: createHash('sha256').update(bin).digest('hex').slice(0, 12),
  sets: Object.fromEntries(Object.entries(sets).filter(([id]) => benutzt.has(id))),
  mitBild: fertig.length,
  karten: [...fertig.map(([k]) => k), ...ohneBild].map(kurz),
}));
console.log(`${fertig.length} Karten (${neu} neu, ${liste.length - fertig.length} ohne brauchbares Bild, ${karten.size - liste.length} ohne Bild). Fehler: ${fehler.length}`);
fehler.slice(0, 10).forEach((f) => console.log('  ' + f));
