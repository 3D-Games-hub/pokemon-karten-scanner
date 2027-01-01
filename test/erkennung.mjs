// Misst die Erkennung mit nachgestellten Handyfotos: schräg gehaltene Karte,
// Unschärfe, Rauschen, Farbstich, Lichtverlauf, Spiegelung, unruhiger Untergrund.
// Mit HOLO=1 zusätzlich glänzendes Ballmuster, harter Schatten und Kartenhülle.
// BILDER=<Ordner> nutzt dort abgelegte Kartenbilder.
// Aufruf: node test/erkennung.mjs [Anzahl] [Startwert] [Schwierigkeit]
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { GLEICH, datenbank, erkennen, feinvergleich, homographie, jubilaeum, verwandt } from '../js/erkennung.js';

const N = +(process.argv[2] ?? 100), HART = +(process.argv[4] ?? 1);
let saat = +(process.argv[3] ?? 1) * 7919;
const z = (a = 0, b = 1) => { saat = (saat * 1103515245 + 12345) % 2147483648; return a + (b - a) * saat / 2147483648; };
const wurzel = new URL('../', import.meta.url), lager = new URL('.test-bilder/', wurzel);
const d = JSON.parse(await readFile(new URL('daten/karten.json', wurzel)));
const db = datenbank(new Int8Array((await readFile(new URL('daten/merkmale.bin', wurzel))).buffer.slice(0)));
await mkdir(lager, { recursive: true });

async function bild(i) {
  const pfad = d.quellen[i], name = pfad.replaceAll('/', '_') + '.webp', datei = new URL(name, lager);
  let b = process.env.BILDER ? await readFile(`${process.env.BILDER}/${name}`).catch(() => null) : null;
  b ??= await readFile(datei).catch(() => null);
  if (!b) {
    const a = await fetch(`https://assets.tcgdex.net/${pfad}/low.webp`);
    if (!a.ok) return null;
    b = Buffer.from(await a.arrayBuffer()); await writeFile(datei, b);
  }
  const r = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { d: r.data, w: r.info.width, h: r.info.height };
}
export function foto(k, hg) {
  const RB = 220, RH = RB * 88 / 63, L = RB * 0.18, W = Math.round(RB + 2 * L), H = Math.round(RH + 2 * L);
  const g = z(0.9, 1.04), w = z(-5, 5) * HART * Math.PI / 180, cx = W / 2 + z(-9, 9) * HART, cy = H / 2 + z(-9, 9) * HART;
  const q = [];
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = a * RB / 2 * g, y = b * RH / 2 * g;
    q.push(cx + x * Math.cos(w) - y * Math.sin(w) + z(-5, 5) * HART, cy + x * Math.sin(w) + y * Math.cos(w) + z(-5, 5) * HART);
  }
  // Umkehrabbildung Bild -> Karte
  const [a, b, c, dd, e, f, gg, h] = homographie(q);
  const I = [e - f * h, c * h - b, b * f - c * e, f * gg - dd, a - c * gg, c * dd - a * f, dd * h - e * gg, b * gg - a * h, a * e - b * dd];
  const aus = new Float32Array(W * H * 3), HOLO = !!process.env.HOLO;
  const fa = [z(60, 200), z(60, 200), z(60, 200)], fp = z(0, 9), fr = z(0.05, 0.14), sw = z(0, 6.3), sd = z(-60, 60), st = z(0.3, 0.6);
  const stich = [z(0.85, 1.12), z(0.93, 1.05), z(0.82, 1.12)], hell = z(0.55, 1.1), vx = z(-0.3, 0.3), vy = z(-0.3, 0.3);
  const gl = [z(0.15, 0.85), z(0.15, 0.85), z(0.08, 0.2) * HART, z(60, 190) * HART];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = I[6] * x + I[7] * y + I[8], u = (I[0] * x + I[1] * y + I[2]) / n, v = (I[3] * x + I[4] * y + I[5]) / n;
    let quelle = hg, sx = (x * 1.7 + 30) % hg.w | 0, sy = (y * 1.3 + 50) % hg.h | 0, drin = false;
    if (u >= 0 && u < 1 && v >= 0 && v < 1) { drin = true; quelle = k; sx = u * k.w | 0; sy = v * k.h | 0; if (k.d[(sy * k.w + sx) * 4 + 3] < 128) { quelle = hg; drin = false; } }
    const o = (sy * quelle.w + sx) * 4, li = hell * (1 + vx * (x / W - 0.5) * 2 + vy * (y / H - 0.5) * 2);
    const gz = drin ? gl[3] * Math.exp(-((u - gl[0]) ** 2 + ((v - gl[1]) * 1.4) ** 2) / gl[2] ** 2) : 0;
    let folie = 0, schatten = 1;
    if (HOLO) {
      if ((x - W / 2) * Math.cos(sw) + (y - H / 2) * Math.sin(sw) > sd) schatten = st;
      const imBild = u > 0.08 && u < 0.92 && v > 0.12 && v < 0.47;
      const mx = (u / fr + (Math.floor(v * 1.4 / fr) % 2) / 2) % 1 - 0.5, my = (v * 1.4 / fr) % 1 - 0.5, ball = mx * mx + my * my < 0.16 && Math.abs(my) > 0.05;
      if (drin && !imBild && ball) folie = Math.max(0, Math.sin(u * 5 + v * 7 + fp));
      if (!drin && u > -0.05 && u < 1.05 && v > -0.06 && v < 1.03) folie = 0.35;     // Hülle
    }
    for (let i = 0; i < 3; i++) aus[(y * W + x) * 3 + i] = (quelle === hg && hg.glatt ? hg.glatt[i] : quelle.d[o + i]) * li * schatten * stich[i] + gz + folie * fa[i] * schatten;
  }
  const r = Math.round(z(0, 1.5) * HART), data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let i = 0; i < 3; i++) {
    let s = 0, m = 0;
    for (let j = -r; j <= r; j++) for (let l = -r; l <= r; l++) { const X = x + l, Y = y + j; if (X >= 0 && X < W && Y >= 0 && Y < H) { s += aus[(Y * W + X) * 3 + i]; m++; } }
    data[(y * W + x) * 4 + i] = s / m + z(-12, 12); data[(y * W + x) * 4 + 3] = 255;
  }
  return { bild: { data, width: W, height: H }, rahmen: { x: L, y: L, b: RB, h: RH } };
}

const zeilen = []; let ms = 0;
for (let n = 0; n < N; n++) {
  // NUR=ja/ beschränkt auf Bilder, deren Adresse so anfängt (regulärer Ausdruck)
  let i; do i = z(0, db.n) | 0; while (process.env.NUR && !new RegExp('^(' + process.env.NUR + ')').test(d.quellen[i]));
  const j = z(0, db.n) | 0;
  const k = await bild(i), hg = await bild(j);
  if (!k || !hg) continue;
  if (z() < 0.7) { const c = z(20, 230); hg.glatt = [c * z(0.7, 1), c * z(0.7, 1), c * z(0.6, 1)]; }
  const f = foto(k, hg);
  if (process.env.ZEIGEN && n < 4) await sharp(Buffer.from(f.bild.data), { raw: { width: f.bild.width, height: f.bild.height, channels: 4 } }).png().toFile(`${process.env.ZEIGEN}/foto${n}.png`);
  // UNBEKANNT=1: die Karte fehlt in der Datenbank und darf nicht „sicher“ verwechselt werden
  const inv = db.inv.slice();
  if (process.env.UNBEKANNT) for (let m = 0; m < db.n; m++) if (m !== i && verwandt(db, m, i) > GLEICH) db.inv[m] = 0;
  if (process.env.UNBEKANNT) db.inv[i] = 0;
  const t0 = performance.now(), t = erkennen(f.bild, f.rahmen, db); ms += performance.now() - t0;
  db.inv.set(inv);
  const gl = (e) => verwandt(db, t[0].i, e.i) > GLEICH, fremd = t.find((e) => !gl(e));
  // „richtig“: dieselbe Karte oder ein Nachdruck mit gleichem Bild ganz vorn
  const ok = t[0].i === i || verwandt(db, t[0].i, i) > GLEICH;
  const auflagen = t.filter((e) => gl(e) && t[0].s - e.s < 0.06);
  // FEIN=1: unter Karten mit gleichem Motiv nach Schrift und Aufteilung wählen
  let fein;
  if (process.env.FEIN && ok) {
    const l = t.filter(gl), v = (await Promise.all(l.map((e) => bild(e.i)))).map((b) => ({ data: b.d, width: b.w, height: b.h }));
    const w = feinvergleich(f.bild, t[0].q, v), m = Math.max(...w), nah = l.filter((_, x) => m - w[x] < 0.06), asia = (x) => /^(ja|zh)/.test(d.quellen[x]);
    fein = { n: l.length, sprache: asia(l[w.indexOf(m)].i) === asia(i), dabei: nah.some((e) => e.i === i), wahl: nah.length };
  }
  // LOGO=1: Originale ohne Jubiläumslogo dürfen keinen hohen Wert bekommen
  let logo;
  if (process.env.LOGO && ok) { const o = await bild(t[0].i); logo = jubilaeum(f.bild, t[0].q, { data: o.d, width: o.w, height: o.h }); }
  const art = (w) => t.find((e) => gl(e) && /^(ja|zh-tw)\//.test(d.quellen[e.i]) === w)?.s;
  zeilen.push({ logo, fein, asien: art(true), west: art(false), id: d.quellen[i], top: d.quellen[t[0].i], ok, s: t[0].s, a: fremd ? t[0].s - fremd.s : 1, auflagen: auflagen.length, enthalten: auflagen.some((e) => e.i === i) });
}
if (process.env.JSONZEILEN) for (const r of zeilen) console.log(JSON.stringify(r));
else {
  const p = (x) => (100 * x / zeilen.length).toFixed(1) + ' %', sicher = zeilen.filter((r) => r.s >= 0.72 && r.a >= 0.08);
  console.log(`Fotos ${zeilen.length}, vorn richtig ${p(zeilen.filter((r) => r.ok).length)}, sicher ${p(sicher.length)}, davon falsch ${sicher.filter((r) => !r.ok).length}, ${(ms / zeilen.length).toFixed(0)} ms je Bild`);
  console.log(`Auflage zur Wahl bei ${p(zeilen.filter((r) => r.auflagen > 1).length)}, richtige nicht dabei ${zeilen.filter((r) => r.ok && !r.enthalten).length}`);
}
