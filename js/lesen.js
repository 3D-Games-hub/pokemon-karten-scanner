// Liest die Zeile unten links auf der Karte: Kürzel, Sprache und Nummer, zum
// Beispiel „MEPde 079“, „m6 080/076“, „CSV3C 138/130“ oder „SWSH284“.
// Ein kleines neuronales Netz, trainiert mit werkzeug/lesen/, ganz ohne Server.
import { homographie } from './erkennung.js';

// Das Netz liest eine 40 Punkte hohe Zeile. Der Ausschnitt ist höher, weil der Kartenumriss
// nie ganz genau sitzt; das Netz läuft dann in 8er-Schritten über mehrere Höhen zugleich.
export const W = 224, H = 104, HOEHEN = (H - 40) / 8 + 1;
let netz;

/** Aufbau der Datei: Länge des Kopfes (uint32), Kopf als JSON, danach Int8-Gewichte */
export function laden(puffer) {
  const n = new DataView(puffer).getUint32(0, true), kopf = JSON.parse(new TextDecoder().decode(new Uint8Array(puffer, 4, n)));
  let ab = 4 + n;
  const nimm = (l) => { const r = new Int8Array(puffer, ab, l); ab += l; return r; };
  netz = { zeichen: kopf.zeichen, lagen: kopf.lagen.map((l) => {
    const roh = nimm(l.aus * l.ein * l.kh * l.kb), g = new Float32Array(roh.length), je = l.ein * l.kh * l.kb;
    for (let o = 0; o < l.aus; o++) for (let i = 0; i < je; i++) g[o * je + i] = roh[o * je + i] * l.skala[o];
    return { ...l, g, b: Float32Array.from(l.b) };
  }) };
}

function falten(x, h, w, l) {
  const { ein, aus, kh, kb, ph, pb, g, b } = l, hh = h + 2 * ph - kh + 1, r = new Float32Array(aus * hh * w), W2 = w + 2 * pb, p = new Float32Array(ein * h * W2);
  for (let i = 0; i < ein * h; i++) p.set(x.subarray(i * w, (i + 1) * w), i * W2 + pb);      // Rand links und rechts
  const zeile = new Float32Array(w);
  for (let o = 0; o < aus; o++) for (let y = 0; y < hh; y++) {
    zeile.fill(b[o]);
    for (let ky = 0; ky < kh; ky++) {
      const q = y + ky - ph; if (q < 0 || q >= h) continue;
      for (let i = 0; i < ein; i++) {
        const s = (i * h + q) * W2, f = ((o * ein + i) * kh + ky) * kb;
        if (kb === 3) { const a = g[f], c = g[f + 1], d = g[f + 2]; for (let t = 0, z = s; t < w; t++, z++) zeile[t] += a * p[z] + c * p[z + 1] + d * p[z + 2]; }
        else if (kb === 5) { const a = g[f], c = g[f + 1], d = g[f + 2], e = g[f + 3], j = g[f + 4]; for (let t = 0, z = s; t < w; t++, z++) zeile[t] += a * p[z] + c * p[z + 1] + d * p[z + 2] + e * p[z + 3] + j * p[z + 4]; }
        else { const a = g[f]; for (let t = 0, z = s; t < w; t++, z++) zeile[t] += a * p[z]; }
      }
    }
    r.set(zeile, (o * hh + y) * w);
  }
  return [r, hh];
}
function verkleinern(x, k, h, w, [ph, pb]) {
  const hh = h / ph | 0, ww = w / pb | 0, r = new Float32Array(k * hh * ww);
  for (let c = 0; c < k; c++) for (let y = 0; y < hh; y++) for (let i = 0; i < ww; i++) {
    let m = -Infinity;
    for (let a = 0; a < ph; a++) for (let b = 0; b < pb; b++) m = Math.max(m, x[(c * h + y * ph + a) * w + i * pb + b]);
    r[(c * hh + y) * ww + i] = m;
  }
  return [r, hh, ww];
}

/** Ausschnitt der geradegerückten Karte (600 x 825 Punkte) in Graustufen */
export function zeile(bild, q) {
  const { data, width: w, height: h } = bild, m = homographie(q), x = new Float32Array(W * H);
  let s = 0, s2 = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = (i + 11) / 600, v = (785 - H / 2 + j) / 825, z = m[6] * u + m[7] * v + 1;
    const X = Math.max(0, Math.min(w - 1.01, (m[0] * u + m[1] * v + m[2]) / z - 0.5)), Y = Math.max(0, Math.min(h - 1.01, (m[3] * u + m[4] * v + m[5]) / z - 0.5));
    const a = X | 0, b = Y | 0, fx = X - a, fy = Y - b, o = (b * w + a) * 4;
    const g = (k) => data[k] * 0.3 + data[k + 1] * 0.59 + data[k + 2] * 0.11;
    const t = ((g(o) * (1 - fx) + g(o + 4) * fx) * (1 - fy) + (g(o + w * 4) * (1 - fx) + g(o + w * 4 + 4) * fx) * fy) / 255;
    x[j * W + i] = t; s += t; s2 += t * t;
  }
  const n = W * H, mw = s / n, st = Math.sqrt(Math.max(0, s2 / n - mw * mw)) + 0.03;
  for (let i = 0; i < n; i++) x[i] = (x[i] - mw) / st;
  return x;
}

const zahl = (n, l = 3) => String(+n).padStart(l, '0');
const WEST = ['de', 'en', 'fr', 'es', 'it', 'pt'];
/** Alle Zeilen, die auf bekannten Karten seit Sonne & Mond stehen können: [Text, Karten-ID, Sprache, Set bei fehlenden Karten] */
export function etiketten(d) {
  const l = [];
  for (const [id, set, nr] of d.karten) {
    const [, von, kuerzel] = d.sets[set] ?? [], z = /^\d+$/.test(nr);
    if (kuerzel) { if (z) for (const s of WEST) l.push([`${kuerzel}${s} ${zahl(nr)}${/^(svp|mep)$/.test(set) ? '' : '/' + zahl(von)}`, id, s]); }
    else if (/^(swshp|smp)$/.test(set)) l.push([nr, id]);
    else if (/^swsh.*(tg|gg|sv)$/.test(set)) l.push([`${nr}/${nr.replace(/\d+/, '')}${von}`, id]);
    else if (/^swsh\d/.test(set) && z) l.push([`${zahl(nr)}/${zahl(von)}`, id]);
    else if (/^sm\d/.test(set)) l.push([z ? `${+nr}/${von}` : `${nr}/${von}`, id]);
  }
  for (const [id, set, nr, , ja, , , zh] of d.asien) {
    if (!/^\d+$/.test(nr)) continue;
    const m = /^(SV|SM|S|M)(\d.*)$/.exec(set), von = d.setsAsien[set]?.[1];
    if (/^(SV|SM|S|M)-P$/.test(set)) l.push([`PROMO ${zahl(nr)}/${set}`, id, ja ? 'ja' : 'zh']);
    if (!m || !von) continue;
    const t = `${m[1].toLowerCase()}${m[2]}`, n = ` ${zahl(nr)}/${zahl(von)}`;
    if (ja) l.push([t + n, id, 'ja']);
    if (zh || !ja) l.push([`${t}F${n}`, id, 'zh']);
  }
  // Vereinfachtes Chinesisch: die Karten fehlen in den Daten, Kürzel und Kartenzahl sind bekannt
  for (const [set, [, von]] of Object.entries(d.setsCn ?? {})) if (/^CS(M|V)?\d/.test(set) && von > 20) for (let i = 1; i <= von + 110; i++)
    l.push([`${set.replace(/^CS[MV]?/, (x) => x.toLowerCase())} ${zahl(i)}/${zahl(von)}`, null, 'zh', set]);
  for (let i = 1; i < 100; i++) l.push([`PROMO ${zahl(i)}/30th-P`, null, 'zh', '30th-P']);
  return l;
}
let baum;
/** Zeilen als Baum: gemeinsame Anfänge werden nur einmal gerechnet */
let nummern = [];
export function lexikon(texte) {
  baum = { k: new Map(), e: -1 }; nummern = texte.map((t) => t.split(' ').pop());
  texte.forEach((t, i) => {
    let b = baum;
    for (const c of t) { const z = netz.zeichen.indexOf(c) + 1; if (!b.k.has(z)) b.k.set(z, { k: new Map(), e: -1 }); b = b.k.get(z); }
    if (b.e < 0) b.e = i;
  });
}
/** Netz anwenden; je Höhe die Werte aller Zeichen an jeder Stelle */
function durchrechnen(x) {
  let h = H, w = W;
  for (const l of netz.lagen) {
    [x, h] = falten(x, h, w, l);
    if (l.relu) for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] = 0;
    if (l.pool) [x, h, w] = verkleinern(x, l.aus, h, w, l.pool);
  }
  const k = netz.zeichen.length + 1, hoehen = [];
  for (let z = 0; z < h; z++) {
    const roh = new Float32Array(k * w);
    for (let c = 0; c < k; c++) for (let i = 0; i < w; i++) roh[c * w + i] = x[(c * h + z) * w + i];
    hoehen.push(roh);
  }
  return { hoehen, w, k };
}
function wahrscheinlich(roh, w, k, weich) {
  const y = new Float32Array(roh.length);
  for (let i = 0; i < w; i++) {
    let m = -Infinity, s = 0;
    for (let c = 0; c < k; c++) m = Math.max(m, roh[c * w + i]);
    for (let c = 0; c < k; c++) s += y[c * w + i] = Math.exp((roh[c * w + i] - m) * weich);
    for (let c = 0; c < k; c++) y[c * w + i] /= s;
  }
  return y;
}
/** Zeichen für Zeichen das Wahrscheinlichste, dazu wie sicher das Netz im Schnitt je Zeichen ist */
function freiLesen(y, w, k) {
  let text = '', vor = 0, p = 1;
  for (let i = 0; i < w; i++) {
    let b = 0; for (let c = 1; c < k; c++) if (y[c * w + i] > y[b * w + i]) b = c;
    p *= y[b * w + i]; if (b && b !== vor) text += netz.zeichen[b - 1]; vor = b;
  }
  return { text, p, guete: text ? p ** (1 / text.length) : 0 };
}
// Weichere Wahrscheinlichkeiten verzeihen einen einzelnen falsch gelesenen Buchstaben im Kürzel
const WEICH = 0.7;
/** Die passendsten bekannten Zeilen: [{ i, p }], p = wie gut sie zum Gelesenen passt */
export function lesen(x, protokoll) {
  const { hoehen, w, k } = durchrechnen(x), beste = new Map();
  for (const roh of hoehen) {
    const klar = freiLesen(wahrscheinlich(roh, w, k, 1), w, k);
    if (klar.text.length < 5 || !/\d{2}/.test(klar.text) || klar.guete < 0.5) continue;
    const y = wahrscheinlich(roh, w, k, WEICH), bester = freiLesen(y, w, k).p, aus = [];
    const gehe = (b, pb, pn, letztes) => {
      if (b.e >= 0) { const p = (pb[w - 1] + pn[w - 1]) / bester; if (p > 1e-10) aus.push({ i: b.e, p: p * klar.guete ** 6 }); }
      for (const [c, kind] of b.k) {
        const nb = new Float64Array(w), nn = new Float64Array(w), o = c * w; let hoch = 0;
        for (let t = 0; t < w; t++) {
          const vb = t ? pb[t - 1] : letztes < 0 ? 1 : 0, vn = t ? pn[t - 1] : 0;
          nn[t] = y[o + t] * ((t ? nn[t - 1] : 0) + vb + (c === letztes ? 0 : vn));
          nb[t] = t ? y[t] * (nb[t - 1] + nn[t - 1]) : 0;
          if (nn[t] > hoch) hoch = nn[t];
        }
        if (hoch > bester * 1e-10) gehe(kind, nb, nn, c);
      }
    };
    const pb = new Float64Array(w); let p = 1; for (let t = 0; t < w; t++) pb[t] = p *= y[t];
    gehe(baum, pb, new Float64Array(w), -1);
    protokoll?.push(klar.text + ' ' + klar.guete.toFixed(2));
    // Ziffern liest das Netz sehr sicher, kleine Buchstaben im Kürzel weniger: stimmt die Nummer genau, zählt ein schwaches Kürzel nur halb
    const nr = /(?:^|[^\d/])((?:\d{3}|[A-Z]{2}\d{2,3}|\d{1,3})\/[\w-]{2,})$/.exec(klar.text)?.[1];
    for (const e of aus) if (nr && nummern[e.i] === nr) e.p **= 0.35;
    // Werbekarten wie 021/30th-P haben eine Nummer, die es nur einmal gibt
    if (nr && /\/\w*-P$/.test(nr)) nummern.forEach((n, i) => { if (n === nr) aus.push({ i, p: 0.05 * klar.guete ** 6 }); });
    for (const e of aus) beste.set(e.i, Math.max(beste.get(e.i) ?? 0, e.p));
  }
  return [...beste].map(([i, p]) => ({ i, p })).sort((a, c) => c.p - a.p).slice(0, 8);
}
