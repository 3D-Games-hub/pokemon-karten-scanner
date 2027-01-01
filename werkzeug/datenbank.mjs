// Lädt Kartenliste und Kartenbilder von TCGdex und erzeugt daraus
//   daten/karten.json    Namen, Nummern, Sets, Bildadressen
//   daten/merkmale.bin   Merkmalsvektoren für die Bilderkennung
// Bereits berechnete Bilder werden übernommen, nur neue werden geladen.
// BILDER=<Ordner> nutzt dort abgelegte Bilder.
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { DIM, VERSION, datenbank, merkmale, packen, rechteck, verwandt } from '../js/erkennung.js';

const API = 'https://api.tcgdex.net/v2', BILD = 'https://assets.tcgdex.net/';
const ziel = new URL('../daten/', import.meta.url);

async function holen(url, art = 'json', opt = {}) {
  for (let v = 0; ; v++) {
    try {
      const a = await fetch(url, { signal: AbortSignal.timeout(90000), ...opt });
      if (a.status === 404) return null;
      if (!a.ok) throw new Error(`${a.status} ${url}`);
      return art === 'json' ? await a.json() : Buffer.from(await a.arrayBuffer());
    } catch (e) {
      if (v === 4) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** v));
    }
  }
}
const FELDER = 'id name localId image illustrator hp dexId retreat attacks{damage} set{id}';
async function genau(sprache, mindestens) {
  const a = await holen(`${API}/graphql`, 'json', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: `{cards @locale(lang:"${sprache}") {${FELDER}}}` }) });
  const l = (a?.data?.cards ?? []).filter(Boolean);
  if (l.length < mindestens) throw new Error(`Kartenliste ${sprache} unvollständig (${l.length}), Abbruch.`);
  return l;
}
const [en, de, ja, tw, cn, setsEn, setsDe, setsJa, setsTw, setsCn, pocket] = await Promise.all([
  genau('en', 20000), genau('de', 10000), genau('ja', 10000), genau('zh-tw', 5000), genau('zh-cn', 500),
  ...['en', 'de', 'ja', 'zh-tw', 'zh-cn'].map((s) => holen(`${API}/${s}/sets`)),
  holen(`${API}/en/series/tcgp`),           // Handyspiel „Pocket“: keine echten Karten
]);
if (!setsEn?.length || !setsDe?.length || !setsJa?.length || !pocket?.sets?.length) throw new Error('Setliste unvollständig, Abbruch.');
const digital = new Set(pocket.sets.map((s) => s.id));
const pfad = (u) => (u ? u.replace(BILD, '') : '');

/* ---------- Westliche Karten ---------- */
const sets = {}, setsAsien = {};
for (const s of [...setsEn, ...setsDe]) if (!digital.has(s.id)) sets[s.id] = [s.name, s.cardCount?.official ?? 0];
// Aufgedrucktes Kürzel, ab Karmesin & Purpur steht es neben der Nummer
for (const r of ['sv', 'me']) for (const s of (await holen(`${API}/en/series/${r}`))?.sets ?? []) {
  const a = (await holen(`${API}/en/sets/${s.id}`))?.abbreviation?.official;
  if (a && /^[A-Z0-9]{3}$/.test(a) && sets[s.id]) sets[s.id][2] = a;
}
for (const s of [...(setsCn ?? []), ...(setsTw ?? []), ...setsJa]) setsAsien[s.id] = [s.name, s.cardCount?.official ?? 0];
const west = new Map();
for (const [liste, sprache] of [[en, 'en'], [de, 'de']]) for (const k of liste) {
  const set = k.set.id;
  if (digital.has(set)) continue;
  const e = west.get(k.id) ?? { id: k.id, set, nr: String(k.localId) };
  e[sprache] = k.name;
  if (k.image) e['bild_' + sprache] = pfad(k.image);
  west.set(k.id, e);
}

/* ---------- Asiatische Karten: eine je Nummer, Japanisch und Chinesisch zusammen ---------- */
const ohneLeer = (s) => s.replace(/\s/g, '');
const stamm = (s) => ohneLeer(s).replace(/(VSTAR|VMAX|V-UNION|BREAK|LV\.X|EX|GX|ex|V|☆)$/, '');
// Neuen Sets fehlt oft die Pokédex-Nummer: aus älteren Karten mit demselben Namen ergänzen
const dexEn = new Map();
const kern = (n) => n.replace(/^(Mega|Galarian|Alolan|Hisuian|Paldean|Radiant|Shining|.+'s) /, '').replace(/ (ex|EX|GX|V|VMAX|VSTAR|BREAK|LV\.X|δ|☆)$/, '').replace(/-(EX|GX)$/, '');
for (const k of en) if (k.dexId?.length === 1) dexEn.set(kern(k.name), k.dexId);
for (const k of en) if (!k.dexId?.length && k.hp && dexEn.has(kern(k.name))) k.dexId = dexEn.get(kern(k.name));
const dexVon = new Map();                   // Name -> Pokédex-Nummer, wo sie fehlt
for (const k of [...ja, ...tw, ...cn]) if (k.dexId?.length) dexVon.set(stamm(k.name), k.dexId);
const deutsch = new Map();                  // Pokédex-Nummer -> deutscher Name
for (const k of [...en, ...de]) if (k.dexId?.length === 1 && !digital.has(k.set.id)) {
  const n = k.name, da = deutsch.get(k.dexId[0]);
  if (/^[\p{L}.:’'♀♂\d-]+$/u.test(n) && !/-(ex|gx)$/i.test(n) && !(da && da.l === 'de')) deutsch.set(k.dexId[0], { n, l: de.includes(k) ? 'de' : 'en' });
}
const asien = new Map();
for (const [liste, sprache] of [[ja, 'ja'], [tw, 'zh'], [cn, 'zh']]) for (const k of liste) {
  if (digital.has(k.set.id)) continue;
  const e = asien.get(k.id) ?? { id: k.id, set: k.set.id, nr: String(k.localId), k };
  e[sprache] ??= k.name;
  e.bild ??= k.image ? pfad(k.image) : undefined;
  e.dex ??= k.dexId?.length ? k.dexId : dexVon.get(stamm(k.name));
  e.illu ??= k.illustrator ?? undefined;
  asien.set(k.id, e);
}
// Viele asiatische Karten haben bei TCGdex kein Bild. Gleicher Zeichner, gleiches
// Pokémon und gleiche Spielwerte heißt: gleiches Motiv wie die westliche Ausgabe.
const geheim = (k, s) => /^\d+$/.test(k.localId) && s[k.set.id]?.[1] > 0 && +k.localId > s[k.set.id][1];
const fingerabdruck = (k, dex, illu, s) => JSON.stringify([illu.toLowerCase().replace(/[^a-z0-9]/g, ''), dex, k.hp, k.retreat ?? 0, (k.attacks ?? []).map((a) => String(a.damage ?? '').replace(/\D/g, '')), geheim(k, s)]);
const motive = new Map();
for (const k of en) if (k.image && k.illustrator && k.dexId?.length && west.has(k.id)) {
  const f = fingerabdruck(k, k.dexId, k.illustrator, sets);
  motive.set(f, [...(motive.get(f) ?? []), k.id]);
}
// Dasselbe gilt für westliche Karten ohne Bild, etwa aus McDonald's-Aktionen und
// Trainer-Kits. Bei Trainern zählt statt des Pokémon der Name.
const nackt = (k) => fingerabdruck(k, k.dexId?.length ? k.dexId : [k.name.toLowerCase().replace(/[^a-z0-9]/g, '')], k.illustrator, {});
const vorbilder = new Map();
for (const k of en) if (k.illustrator && (west.get(k.id)?.bild_en || west.get(k.id)?.bild_de)) vorbilder.set(nackt(k), [...(vorbilder.get(nackt(k)) ?? []), k.id]);
// Nachdrucke der „Klassischen Kollektion“ von Celebrations tragen Bild und Nummer des Originals
const KLASSIK = 'base1-2 base1-4 base1-15 base1-73 base5-8 base5-15 gym2-15 basep-24 neo1-20 neo3-66 ex4-9 ex7-86 ex12-88 ex15-93 pop5-17 dp4-15 pl2-109 pl3-145 hgss1-107 bw1-113 bw1-114 bw4-54 xy1-97 xy6-76 sm2-60'.split(' ');
for (const k of en) {
  const e = west.get(k.id);
  if (!e || e.bild_en || e.bild_de) continue;
  const klassik = /^cel25cc-CC(\d+)$/.exec(k.id), v = klassik && west.get(KLASSIK[klassik[1] - 1]);
  e.vorbild = v ? [v.id] : k.illustrator ? vorbilder.get(nackt(k)) ?? [] : [];
  if (v) { e.gedruckt = sets[v.set]?.[1] && v.set !== 'basep' ? `${v.nr}/${sets[v.set][1]}` : v.nr; e.de = v.de ?? e.de; }
}
for (const e of asien.values()) e.west = e.dex && e.illu ? motive.get(fingerabdruck(e.k, e.dex, e.illu, setsAsien)) ?? [] : [];

/* ---------- Merkmale ---------- */
const alt = new Map();
try {
  const a = JSON.parse(await readFile(new URL('karten.json', ziel), 'utf8'));
  const v = new Int8Array((await readFile(new URL('merkmale.bin', ziel))).buffer.slice(0));
  if (a.version === VERSION && v.length === a.quellen.length * DIM) a.quellen.forEach((b, i) => alt.set(b, v.slice(i * DIM, (i + 1) * DIM)));
} catch { /* erster Lauf */ }

// Zu etlichen Karten liegt ein Bild auf dem Bildserver, das die Kartenliste nicht nennt:
// Trainer-Galerien beim Hauptset, Trainer-Kits, viele japanische Karten. Adresse nachbauen.
const serien = new Map();
await Promise.all([['ja', 1], ['zh-tw', 1], ['en', 0], ['de', 0]].map(async ([l, ost]) => {
  for (const r of await holen(`${API}/${l}/series`) ?? []) for (const s of (await holen(`${API}/${l}/series/${r.id}`))?.sets ?? []) {
    const n = `${ost}|${s.id}`; serien.set(n, new Set([...(serien.get(n) ?? []), r.id]));
  }
}));
for (const [alle, ost, sprachen] of [[west, 0, ['en', 'de', 'fr', 'es', 'it']], [asien, 1, ['ja', 'zh-tw']]]) for (const k of alle.values()) {
  if (k.bild_en || k.bild_de || k.bild) continue;
  k.rate = [];
  for (const set of new Set([k.set, k.set.replace(/(?<=\d)(tg|gg|sv)$/, '')])) for (const r of serien.get(`${ost}|${set}`) ?? []) for (const l of sprachen) k.rate.push(`${l}/${r}/${set}/${k.nr}`);
}
// Merkmale für Karten ganz ohne Bild, aus Fotos echter Karten berechnet (werkzeug/eigene.mjs)
const eigene = JSON.parse(await readFile(new URL('eigene.json', import.meta.url), 'utf8').catch(() => '{}'));

const wunsch = [...[...west.values()].map((k) => [k, [k.bild_en, k.bild_de, ...(k.rate ?? [])].filter(Boolean)]), ...[...asien.values()].map((k) => [k, [k.bild, ...(k.rate ?? [])].filter(Boolean)])].filter((e) => e[1].length);
const vektoren = new Map();                 // Bildadresse -> Vektor
let naechste = 0, neu = 0, fehlt = 0;
const fehler = [];
let erraten = 0;
/** Bei nachgebauten Adressen das Bild zum Anzeigen festlegen, möglichst auf Deutsch */
async function anzeigebild(k) {
  if (!k.rate?.includes(k.quelle)) return;
  erraten++; k.bild = k.bild_en = k.quelle;
  const de = k.quelle.replace(/^en\//, 'de/');
  if (de !== k.quelle && await fetch(`${BILD}${de}/low.webp`, { method: 'HEAD', signal: AbortSignal.timeout(20000) }).then((a) => a.ok, () => false)) k.bild_de = de;
}
async function arbeiter() {
  while (naechste < wunsch.length) {
    const [k, adressen] = wunsch[naechste++];
    k.quelle = adressen.find((a) => alt.has(a));
    if (k.quelle) { vektoren.set(k.quelle, alt.get(k.quelle)); await anzeigebild(k); continue; }
    for (const a of adressen) {
      try {
        let roh = null;
        if (process.env.BILDER) roh = await readFile(`${process.env.BILDER}/${a.replaceAll('/', '_')}.webp`).catch(() => null);
        roh ??= await holen(`${BILD}${a}/low.webp`, 'bild');
        if (!roh) continue;
        const { data, info } = await sharp(roh).flatten({ background: '#888' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        vektoren.set(a, packen(merkmale({ data, width: info.width, height: info.height }, rechteck(0, 0, info.width, info.height))));
        k.quelle = a;
        if (++neu % 2000 === 0) console.log(`${neu} neue Bilder`);
        break;
      } catch (e) { fehler.push(`${k.id}: ${e.message}`); }
    }
    if (k.quelle) await anzeigebild(k); else if (!k.rate) fehlt++;
  }
}
await Promise.all(Array.from({ length: 24 }, arbeiter));
if (vektoren.size < alt.size * 0.95) throw new Error(`Nur ${vektoren.size} statt ${alt.size} Bilder, Abbruch.`);

// Auf dem Bildserver liegen einzelne japanische Bilder unter der falschen Nummer (etwa M1S ab 56).
// Zeigen in einem Set viele Bilder etwas anderes als die westliche Zwillingskarte, gilt deren Bild.
const gleichBild = (a, b) => { const x = datenbank(Int8Array.from([...vektoren.get(a), ...vektoren.get(b)])); return verwandt(x, 0, 1); };
const geprueft = new Map();                  // Set -> [Nummer, Bild stimmt]
for (const k of asien.values()) {
  const zwillinge = k.west.map((id) => west.get(id)?.quelle).filter(Boolean);
  if (!k.quelle || !zwillinge.length || !/^(SV|SM|S|M)\d/.test(k.set)) continue;
  geprueft.set(k.set, [...(geprueft.get(k.set) ?? []), [+k.nr, Math.max(...zwillinge.map((q) => gleichBild(k.quelle, q))) >= 0.6]]);
}
let verworfen = 0;
const weg = (k) => { vektoren.delete(k.quelle); k.quelle = undefined; verworfen++; };
for (const [set, l] of geprueft) {
  l.sort((a, b) => a[0] - b[0]);
  if (l.filter((e) => !e[1]).length <= 0.15 * l.length) continue;      // Einzelfälle: eher ist der Zwilling falsch zugeordnet
  // Ab wo ist die Reihe verrutscht? Dort stimmt die Mehrheit nicht mehr
  const i = l.findIndex((e, n) => !e[1] && l.slice(n).filter((x) => !x[1]).length > 0.6 * (l.length - n));
  if (i < 0) continue;
  const ab = (l[i - 1]?.[0] ?? 0) + 1;
  console.log(`${set}: Bilder ab Nummer ${ab} falsch zugeordnet`);
  for (const k of asien.values()) if (k.set === set && k.quelle && +k.nr >= ab) weg(k);
}
for (const [id, b] of Object.entries(eigene)) {
  const k = west.get(id) ?? asien.get(id);
  if (!k || k.quelle) continue;             // inzwischen gibt es ein richtiges Bild
  k.quelle = `eigen/${id}`; vektoren.set(k.quelle, new Int8Array(Buffer.from(b, 'base64')));
}
const quellen = [...vektoren.keys()], stelle = new Map(quellen.map((q, i) => [q, i]));
const bin = new Int8Array(quellen.length * DIM);
quellen.forEach((q, i) => bin.set(vektoren.get(q), i * DIM));
const benutzt = (alle, l) => Object.fromEntries(Object.entries(alle).filter(([id]) => l.has(id)));
const westRaus = [...west.values()].map((k) => {
  const v = k.quelle ? [] : (k.vorbild ?? []).map((id) => west.get(id)).filter((x) => x?.quelle);
  const bild = k.quelle ? k.bild_de ?? k.bild_en ?? '' : v[0] ? v[0].bild_de ?? v[0].bild_en : '';
  // id, set, nummer, name, anderer Name, Bild, Merkmale, aufgedruckte Nummer, Bild vom Original geliehen
  return [k.id, k.set, k.nr, k.de ?? k.en, k.en && k.de && k.en !== k.de ? k.en : 0, bild, k.quelle ? [stelle.get(k.quelle)] : v.map((x) => stelle.get(x.quelle)), ...(v.length ? [k.gedruckt ?? 0, 1] : [])];
});
const asienRaus = [...asien.values()].map((k) => {
  const w = k.west.map((id) => west.get(id)).filter((x) => x?.quelle);
  const name = w[0] ? w[0].de ?? w[0].en : k.dex?.length === 1 ? deutsch.get(k.dex[0])?.n : undefined;
  // id, set, nummer, lesbarer Name, japanisch, Bild, Merkmale, chinesisch
  return [k.id, k.set, k.nr, name ?? k.ja ?? k.zh, k.ja ?? 0, k.quelle ? k.bild ?? '' : w[0] ? w[0].bild_en ?? w[0].bild_de : '', k.quelle ? [stelle.get(k.quelle)] : w.map((x) => stelle.get(x.quelle)), k.zh ?? 0];
});
await mkdir(ziel, { recursive: true });
await writeFile(new URL('merkmale.bin', ziel), bin);
await writeFile(new URL('karten.json', ziel), JSON.stringify({
  version: VERSION, stand: createHash('sha256').update(bin).digest('hex').slice(0, 12), quellen,
  sets: benutzt(sets, new Set(westRaus.map((k) => k[1]))), setsAsien: benutzt(setsAsien, new Set(asienRaus.map((k) => k[1]))),
  // Sets auf vereinfachtem Chinesisch: TCGdex kennt nur die Namen, nicht die Karten
  setsCn: Object.fromEntries((setsCn ?? []).filter((s) => /c$/i.test(s.id)).map((s) => [s.id, [s.name, s.cardCount?.official ?? 0]])),
  karten: westRaus, asien: asienRaus,
}));
const mit = (l) => `${l.length}, davon erkennbar ${l.filter((k) => k[6].length).length}`;
console.log(`Westlich ${mit(westRaus)}. Asiatisch ${mit(asienRaus)}. ${neu} neue Bilder, ${erraten} über nachgebaute Adressen, ${verworfen} falsche Bilder verworfen, ${fehlt} ohne Datei, ${fehler.length} Fehler`);
fehler.slice(0, 10).forEach((f) => console.log('  ' + f));
