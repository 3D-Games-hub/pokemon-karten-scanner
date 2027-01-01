// Misst die Erkennung mit nachgestellten Handyfotos: schräg gehaltene Karte,
// Unschärfe, Rauschen, Farbstich, Lichtverlauf, Spiegelung, unruhiger Untergrund.
// Aufruf: node test/erkennung.mjs [Anzahl] [Startwert] [Schwierigkeit]
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { datenbank, erkennen, homographie, verwandt } from '../js/erkennung.js';

const N = +(process.argv[2] ?? 100), HART = +(process.argv[4] ?? 1);
let saat = +(process.argv[3] ?? 1) * 7919;
const z = (a = 0, b = 1) => { saat = (saat * 1103515245 + 12345) % 2147483648; return a + (b - a) * saat / 2147483648; };
const wurzel = new URL('../', import.meta.url), lager = new URL('.test-bilder/', wurzel);
const d = JSON.parse(await readFile(new URL('daten/karten.json', wurzel)));
const db = datenbank(new Int8Array((await readFile(new URL('daten/merkmale.bin', wurzel))).buffer.slice(0)));
await mkdir(lager, { recursive: true });

async function bild(k) {
  const datei = new URL(k[0].replace(/[^\w.-]/g, '_') + '.webp', lager);
  let b; try { b = await readFile(datei); } catch {
    const a = await fetch(`https://assets.tcgdex.net/${k[5]}/low.webp`);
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
  const aus = new Float32Array(W * H * 3);
  const stich = [z(0.85, 1.12), z(0.93, 1.05), z(0.82, 1.12)], hell = z(0.55, 1.1), vx = z(-0.3, 0.3), vy = z(-0.3, 0.3);
  const gl = [z(0.15, 0.85), z(0.15, 0.85), z(0.08, 0.2) * HART, z(60, 190) * HART];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = I[6] * x + I[7] * y + I[8], u = (I[0] * x + I[1] * y + I[2]) / n, v = (I[3] * x + I[4] * y + I[5]) / n;
    let quelle = hg, sx = (x * 1.7 + 30) % hg.w | 0, sy = (y * 1.3 + 50) % hg.h | 0, drin = false;
    if (u >= 0 && u < 1 && v >= 0 && v < 1) { drin = true; quelle = k; sx = u * k.w | 0; sy = v * k.h | 0; if (k.d[(sy * k.w + sx) * 4 + 3] < 128) { quelle = hg; drin = false; } }
    const o = (sy * quelle.w + sx) * 4, li = hell * (1 + vx * (x / W - 0.5) * 2 + vy * (y / H - 0.5) * 2);
    const gz = drin ? gl[3] * Math.exp(-((u - gl[0]) ** 2 + ((v - gl[1]) * 1.4) ** 2) / gl[2] ** 2) : 0;
    for (let i = 0; i < 3; i++) aus[(y * W + x) * 3 + i] = (quelle === hg && hg.glatt ? hg.glatt[i] : quelle.d[o + i]) * li * stich[i] + gz;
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
  const i = z(0, db.n) | 0, j = z(0, db.n) | 0;
  const k = await bild(d.karten[i]), hg = await bild(d.karten[j]);
  if (!k || !hg) continue;
  if (z() < 0.7) { const c = z(20, 230); hg.glatt = [c * z(0.7, 1), c * z(0.7, 1), c * z(0.6, 1)]; }
  const f = foto(k, hg);
  if (process.env.ZEIGEN && n < 4) await sharp(Buffer.from(f.bild.data), { raw: { width: f.bild.width, height: f.bild.height, channels: 4 } }).png().toFile(`${process.env.ZEIGEN}/foto${n}.png`);
  // UNBEKANNT=1: die Karte fehlt in der Datenbank und darf nicht „sicher“ verwechselt werden
  const inv = db.inv.slice();
  if (process.env.UNBEKANNT) for (let m = 0; m < db.n; m++) if (m !== i && verwandt(db, m, i) > 0.93) db.inv[m] = 0;
  if (process.env.UNBEKANNT) db.inv[i] = 0;
  const t0 = performance.now(), t = erkennen(f.bild, f.rahmen, db); ms += performance.now() - t0;
  db.inv.set(inv);
  const gl = (e) => verwandt(db, t[0].i, e.i) > 0.93, fremd = t.find((e) => !gl(e));
  // „richtig“: dieselbe Karte oder ein Nachdruck mit gleichem Bild ganz vorn
  const ok = t[0].i === i || verwandt(db, t[0].i, i) > 0.93;
  const auflagen = t.filter((e) => gl(e) && t[0].s - e.s < 0.06);
  zeilen.push({ id: d.karten[i][0], top: d.karten[t[0].i][0], ok, s: t[0].s, a: fremd ? t[0].s - fremd.s : 1, auflagen: auflagen.length, enthalten: auflagen.some((e) => e.i === i) });
}
if (process.env.JSONZEILEN) for (const r of zeilen) console.log(JSON.stringify(r));
else {
  const p = (x) => (100 * x / zeilen.length).toFixed(1) + ' %', sicher = zeilen.filter((r) => r.s >= 0.78 && r.a >= 0.07);
  console.log(`Fotos ${zeilen.length}, vorn richtig ${p(zeilen.filter((r) => r.ok).length)}, sicher ${p(sicher.length)}, davon falsch ${sicher.filter((r) => !r.ok).length}, ${(ms / zeilen.length).toFixed(0)} ms je Bild`);
  console.log(`Auflage zur Wahl bei ${p(zeilen.filter((r) => r.auflagen > 1).length)}, richtige nicht dabei ${zeilen.filter((r) => r.ok && !r.enthalten).length}`);
}
