// Bilderkennung ohne Server: Karte im Bild finden, geraderücken, Merkmale
// berechnen und mit allen bekannten Karten vergleichen.
// Läuft unverändert im Browser (Worker) und in Node (Datenbank-Erzeugung).

export const VERSION = 2;          // erhöhen, wenn sich die Merkmale ändern
const B = 32, H = 44;              // Raster der geradegerückten Karte
const RAND = 0.045;                // Kartenrand und runde Ecken weglassen
const UNTER = 2;                   // Abtastpunkte je Rasterzelle und Achse

function frequenzen(k) {
  const l = [];
  for (let v = 0; v < k; v++) for (let u = 0; u < k; u++)
    if (u + v > 0 && u + v < k) l.push([u, v]);
  return l;
}
function cosinus(n, k) {
  const t = new Float32Array(n * k);
  for (let f = 0; f < k; f++) for (let i = 0; i < n; i++)
    t[f * n + i] = Math.cos(Math.PI * f * (i + 0.5) / n) * (f ? Math.SQRT2 : 1) / Math.sqrt(n);
  return t;
}
// Zwei Ausschnitte: die ganze Karte und nur das Bildfenster. Das Bildfenster ist
// bei Übersetzungen gleich und bleibt frei, wenn der Rest mit Pokébällen glänzt.
const bereich = (x0, x1, y0, y1, ky, kc, gewicht) => {
  const fy = frequenzen(ky), fc = frequenzen(kc);
  return { x0, b: x1 - x0, y0, h: y1 - y0, ky, kc, fy, fc, gewicht, cx: cosinus(x1 - x0, ky), cy: cosinus(y1 - y0, ky), dim: fy.length + 2 * fc.length };
};
const GANZ = bereich(0, B, 0, H, 13, 7, Math.SQRT1_2), BILD = bereich(1, B - 1, 4, 21, 11, 6, Math.SQRT1_2);
export const DIM = GANZ.dim + BILD.dim;

function dct(ebene, r, k, liste, aus, ab, staerke) {
  const t = new Float32Array(r.h * k);
  for (let y = 0; y < r.h; y++) for (let u = 0; u < k; u++) {
    let s = 0;
    for (let x = 0; x < r.b; x++) s += ebene[(y + r.y0) * B + x + r.x0] * r.cx[u * r.b + x];
    t[y * k + u] = s;
  }
  let q = 0;
  for (let i = 0; i < liste.length; i++) {
    const [u, v] = liste[i];
    let s = 0;
    for (let y = 0; y < r.h; y++) s += t[y * k + u] * r.cy[v * r.h + y];
    // Grobe Helligkeitsverläufe sind meist Licht, nicht Motiv: weniger gewichten.
    s *= Math.pow(u * u + v * v, 0.35) * (u + v === 1 ? 0.4 : 1);
    aus[ab + i] = s; q += s * s;
  }
  const n = staerke / (Math.sqrt(q) + 1e-3);
  for (let i = 0; i < liste.length; i++) aus[ab + i] *= n;
}

/** Abbildung Einheitsquadrat -> Viereck [x0,y0, x1,y1, x2,y2, x3,y3] (ol, or, ur, ul) */
export function homographie(q) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const d = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / d, h = (dx1 * sy - sx * dy1) / d;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

/** Karte im Viereck q auf ein kleines RGB-Raster geraderücken. bild = {data: RGBA, width, height} */
export function raster(bild, q, aus = new Float32Array(B * H * 3)) {
  const { data, width: w, height: h } = bild, m = homographie(q), n = UNTER * UNTER;
  for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < UNTER; j++) for (let i = 0; i < UNTER; i++) {
      const u = RAND + (1 - 2 * RAND) * (x + (i + 0.5) / UNTER) / B;
      const v = RAND + (1 - 2 * RAND) * (y + (j + 0.5) / UNTER) / H;
      const z = m[6] * u + m[7] * v + 1;
      let px = (m[0] * u + m[1] * v + m[2]) / z | 0, py = (m[3] * u + m[4] * v + m[5]) / z | 0;
      if (px < 0) px = 0; else if (px >= w) px = w - 1;
      if (py < 0) py = 0; else if (py >= h) py = h - 1;
      const o = (py * w + px) * 4;
      r += data[o]; g += data[o + 1]; b += data[o + 2];
    }
    const o = (y * B + x) * 3;
    aus[o] = r / n; aus[o + 1] = g / n; aus[o + 2] = b / n;
  }
  return aus;
}

const pY = new Float32Array(B * H), pB = new Float32Array(B * H), pR = new Float32Array(B * H);
const FARBE = 0.36;                // Gewicht je Farbkanal gegenüber der Helligkeit
const I1 = new Float64Array((B + 1) * (H + 1)), I2 = new Float64Array((B + 1) * (H + 1));
// Örtlichen Mittelwert und Kontrast herausrechnen: Schattenkanten, Sonnenflecken
// und schimmernde Folie verschwinden weitgehend, das Motiv bleibt.
function entschatten(p, rad, c) {
  for (let y = 0; y < H; y++) {
    let a = 0, b = 0;
    for (let x = 0; x < B; x++) {
      const v = p[y * B + x], o = (y + 1) * (B + 1) + x + 1;
      a += v; b += v * v;
      I1[o] = I1[o - B - 1] + a; I2[o] = I2[o - B - 1] + b;
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) {
    const x0 = Math.max(0, x - rad), x1 = Math.min(B, x + rad + 1), y0 = Math.max(0, y - rad), y1 = Math.min(H, y + rad + 1), n = (x1 - x0) * (y1 - y0);
    const k = (I) => I[y1 * (B + 1) + x1] - I[y0 * (B + 1) + x1] - I[y1 * (B + 1) + x0] + I[y0 * (B + 1) + x0];
    const m = k(I1) / n, s = Math.sqrt(Math.max(0, k(I2) / n - m * m));
    p[y * B + x] = (p[y * B + x] - m) / (s + c);
  }
}
/** Merkmalsvektor aus dem Raster */
export function vektor(g, aus = new Float32Array(DIM)) {
  for (let p = 0, o = 0; p < B * H; p++, o += 3) {
    const r = g[o], gr = g[o + 1], b = g[o + 2], l = 0.299 * r + 0.587 * gr + 0.114 * b;
    pY[p] = Math.sqrt(l);
    pB[p] = (b - l) / (l + 40);
    pR[p] = (r - l) / (l + 40);
  }
  entschatten(pY, 5, 1); entschatten(pB, 5, 0.1); entschatten(pR, 5, 0.1);
  let ab = 0;
  const hell = Math.sqrt(1 - 2 * FARBE * FARBE);
  for (const r of [GANZ, BILD]) {
    dct(pY, r, r.ky, r.fy, aus, ab, hell * r.gewicht); ab += r.fy.length;
    dct(pB, r, r.kc, r.fc, aus, ab, FARBE * r.gewicht); ab += r.fc.length;
    dct(pR, r, r.kc, r.fc, aus, ab, FARBE * r.gewicht); ab += r.fc.length;
  }
  return aus;
}
const gR = new Float32Array(B * H * 3);
export const merkmale = (bild, q, aus) => vektor(raster(bild, q, gR), aus);

export function packen(v) {
  const a = new Int8Array(DIM);
  for (let i = 0; i < DIM; i++) a[i] = Math.max(-127, Math.min(127, Math.round(v[i] * 380)));
  return a;
}

/** Längen der gepackten Vektoren vorab berechnen */
export function datenbank(int8) {
  const n = int8.length / DIM | 0, inv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * DIM, e = k + DIM; k < e; k++) s += int8[k] * int8[k];
    inv[i] = 1 / Math.sqrt(s || 1);
  }
  return { v: int8, inv, n };
}

function aehnlich(db, i, f) {
  let s = 0; const o = i * DIM, v = db.v;
  for (let k = 0; k < DIM; k++) s += v[o + k] * f[k];
  return s * db.inv[i];
}

export const rechteck = (x, y, b, h) => [x, y, x + b, y, x + b, y + h, x, y + h];

/** Kartenkanten rund um den Hilfsrahmen suchen; liefert mehrere plausible Vierecke */
export function kanten(bild, r, mitStaerke = false) {
  const { data, width: w, height: h } = bild;
  const P = 36, W = Math.round(r.b * 0.15), N = 2 * W + 1;
  const px = (x, y, c) => data[((y < 0 ? 0 : y >= h ? h - 1 : y | 0) * w + (x < 0 ? 0 : x >= w ? w - 1 : x | 0)) * 4 + c];
  const seite = (i) => {             // 0 oben, 1 rechts, 2 unten, 3 links
    const waag = i % 2 === 0, lang = waag ? r.b : r.h;
    const fest = [r.y, r.x + r.b, r.y + r.h, r.x][i], start = waag ? r.x : r.y;
    const G = new Float32Array(P * N);
    for (let t = 0; t < P; t++) {
      const l = start + lang * (0.1 + 0.8 * t / (P - 1));
      for (let d = -W; d <= W; d++) {
        let s = 0;
        for (let c = 0; c < 3; c++) {
          let a = 0;
          for (let k = -1; k <= 1; k++) {
            a += waag ? px(l + k, fest + d + 1, c) - px(l + k, fest + d - 2, c)
                      : px(fest + d + 1, l + k, c) - px(fest + d - 2, l + k, c);
          }
          s += Math.abs(a);
        }
        G[t * N + d + W] = Math.min(s / 3, 90);
      }
    }
    const k = [];
    const schraeg = Math.round(lang * 0.11);
    for (let a = 0; a < N; a += 1) for (let b = Math.max(0, a - schraeg); b < Math.min(N, a + schraeg + 1); b += 1) {
      let s = 0;
      for (let t = 0; t < P; t++) s += G[t * N + Math.round(a + (b - a) * t / (P - 1))];
      k.push([s / P, a, b]);
    }
    k.sort((p, q) => q[0] - p[0]);
    const aus = [];
    for (const e of k) {
      if (aus.every((o) => Math.abs(o.a + o.b - e[1] - e[2]) > 6)) {
        // Linie auf volle Länge verlängern (gemessen wurde 10 % bis 90 %)
        const m = (e[2] - e[1]) / 0.8;
        aus.push({ s: e[0], a: e[1], b: e[2], p: fest - W + e[1] - m * 0.1, q: fest - W + e[2] + m * 0.1 });
        if (aus.length === 4) break;
      }
    }
    return aus;
  };
  const S = [0, 1, 2, 3].map(seite);
  const ecke = (o, l) => {           // waagerechte und senkrechte Linie schneiden
    const mo = (o.q - o.p) / r.b, ml = (l.q - l.p) / r.h;
    const y = (o.p + mo * (l.p - r.x) - mo * ml * r.y) / (1 - mo * ml);
    return [l.p + ml * (y - r.y), y];
  };
  const aus = [];
  for (const o of S[0]) for (const re of S[1]) for (const u of S[2]) for (const li of S[3]) {
    const q = [...ecke(o, li), ...ecke(o, re), ...ecke(u, re), ...ecke(u, li)];
    const b = (Math.hypot(q[2] - q[0], q[3] - q[1]) + Math.hypot(q[4] - q[6], q[5] - q[7])) / 2;
    const hh = (Math.hypot(q[6] - q[0], q[7] - q[1]) + Math.hypot(q[4] - q[2], q[5] - q[3])) / 2;
    const f = Math.abs(Math.log(b / hh / 0.716));
    if (f > 0.13) continue;
    aus.push({ q, s: (o.s + re.s + u.s + li.s) * (1 - 2 * f) });
  }
  aus.sort((a, b) => b.s - a.s);
  return mitStaerke ? aus.slice(0, 4) : aus.slice(0, 22).map((e) => e.q);
}

/** Ecken so verschieben, dass die Karte i möglichst gut passt */
function einpassen(bild, db, i, q, start, breite, fein = 0.006) {
  const f = new Float32Array(DIM);
  let best = start;
  q = q.slice();
  for (let schritt = breite * 0.03; schritt > breite * fein; schritt /= 2) {
    for (let runde = 0; runde < 2; runde++) {
      let besser = false;
      for (const teil of [[0, 2, 4, 6], [1, 3, 5, 7], [0, 6], [2, 4], [1, 3], [5, 7], [0], [1], [2], [3], [4], [5], [6], [7]]) {
        for (const r of [schritt, -schritt]) {
          const t = q.slice();
          for (const k of teil) t[k] += r;
          const s = aehnlich(db, i, merkmale(bild, t, f));
          if (s > best + 1e-4) { best = s; q = t; besser = true; break; }
        }
      }
      if (!besser) break;
    }
  }
  return { s: best, q };
}

/**
 * Karte erkennen. rahmen = {x,y,b,h} des Hilfsrahmens im Bild; maske schränkt die Karten ein.
 * Liefert die besten Karten, absteigend: [{i, s, q}]
 */
export function erkennen(bild, rahmen, db, maske = null, anzahl = 12) {
  const { x, y, b, h } = rahmen;
  const lagen = [rechteck(x, y, b, h), rechteck(x + b * 0.04, y + h * 0.04, b * 0.92, h * 0.92), ...kanten(bild, rahmen)];
  const wert = new Float32Array(db.n).fill(-1), lage = new Uint8Array(db.n);
  lagen.forEach((q, l) => {
    const f = merkmale(bild, q);
    for (let i = 0; i < db.n; i++) {
      if (maske && !maske[i]) continue;
      const s = aehnlich(db, i, f);
      if (s > wert[i]) { wert[i] = s; lage[i] = l; }
    }
  });
  const top = [];
  for (let i = 0; i < db.n; i++) {
    if (top.length < anzahl || wert[i] > top[top.length - 1].s) {
      let p = top.length;
      while (p > 0 && top[p - 1].s < wert[i]) p--;
      top.splice(p, 0, { i, s: wert[i] });
      if (top.length > anzahl) top.pop();
    }
  }
  const aus = top.map((t) => ({ i: t.i, s: t.s, q: lagen[lage[t.i]] })), f = new Float32Array(DIM);
  const erste = aus[0];
  Object.assign(erste, einpassen(bild, db, erste.i, erste.q, erste.s, b));
  merkmale(bild, erste.q, f);
  let rest = 5;                      // nur die stärksten Gegenkandidaten einpassen
  for (const e of aus.slice(1)) {
    const s = aehnlich(db, e.i, f);
    if (s > e.s) { e.s = s; e.q = erste.q; }
    if (erste.s - e.s < 0.2 && rest > 0 && verwandt(db, erste.i, e.i) < GLEICH) { rest--; Object.assign(e, einpassen(bild, db, e.i, e.q, e.s, b, 0.012)); }
  }
  return aus.sort((a, c) => c.s - a.s);
}

/** Bild verkleinern (Flächenmittel) */
export function schrumpfen(bild, f) {
  const { data, width: w, height: h } = bild, W = Math.round(w * f), HH = Math.round(h * f), d = new Uint8ClampedArray(W * HH * 4);
  for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) {
    const x0 = x / f | 0, x1 = Math.max(x0 + 1, Math.min(w, (x + 1) / f | 0)), y0 = y / f | 0, y1 = Math.max(y0 + 1, Math.min(h, (y + 1) / f | 0));
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const o = (j * w + i) * 4; r += data[o]; g += data[o + 1]; b += data[o + 2]; n++; }
    const o = (y * W + x) * 4; d[o] = r / n; d[o + 1] = g / n; d[o + 2] = b / n; d[o + 3] = 255;
  }
  return { data: d, width: W, height: HH };
}
/** Wo liegt die Karte genau? Mit bekanntem Motiv i eingepasst, sonst die deutlichsten Vierecke */
export function lagen(bild, rahmen, db, i = null, anzahl = 2) {
  const { x, y, b, h } = rahmen;
  if (i === null) return kanten(bild, rahmen).slice(0, anzahl);
  const f = new Float32Array(DIM); let best = { s: -1 };
  for (const q of [rechteck(x, y, b, h), ...kanten(bild, rahmen)]) { const s = aehnlich(db, i, merkmale(bild, q, f)); if (s > best.s) best = { s, q }; }
  return [einpassen(bild, db, i, best.q, best.s, b, 0.003).q];
}
/** Kartenumrisse rund um die Bildmitte, in der Reihenfolge, in der sich das Prüfen lohnt */
export function umrisse(bild, anzahl) {
  const { width: w, height: h } = bild, voll = Math.min(w, h * 63 / 88), wahl = [], je = [];
  for (const [dx, dy] of [[0, 0], [0, 0.1], [0, -0.1], [0.09, 0], [-0.09, 0]]) for (const f of [0.6, 0.5, 0.72, 0.42]) {
    const b = voll * f, hh = b * 88 / 63;
    je.push(kanten(bild, { x: (w - b) / 2 + dx * w, y: (h - hh) / 2 + dy * h, b, h: hh }).slice(0, 4));
  }
  for (let n = 0; n < 4; n++) for (const l of je) {
    const q = l[n];
    if (q && wahl.length < anzahl && wahl.every((o) => o.reduce((s, v, k) => s + Math.abs(v - q[k]), 0) > 0.06 * (q[2] - q[0]))) wahl.push(q);
  }
  return wahl;
}

/** Karte irgendwo in einem Foto suchen: liefert den passenden Rahmen für erkennen() */
export function finden(bild, db, maske = null) {
  const { width: w, height: h } = bild, voll = Math.min(w, h * 63 / 88), lagen = [];
  for (const f of [0.98, 0.8, 0.64, 0.51, 0.41, 0.33]) {
    const b = voll * f, hh = b * 88 / 63, nx = Math.ceil((w - b) / (b * 0.24)), ny = Math.ceil((h - hh) / (hh * 0.2));
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++)
      lagen.push(...kanten(bild, { x: nx ? (w - b) * i / nx : 0, y: ny ? (h - hh) * j / ny : 0, b, h: hh }, true));
  }
  lagen.sort((a, b) => b.s - a.s);
  const wahl = [], f = new Float32Array(DIM);
  let sieger = rechteck((w - voll) / 2, (h - voll * 88 / 63) / 2, voll, voll * 88 / 63), best = -1;
  // Dunkle Karten auf dunklen Albumseiten haben schwache Kanten: erst die deutlichsten
  // Vierecke prüfen und nur ohne guten Fund rund um die Bildmitte gründlicher suchen
  for (const gruendlich of [false, true]) {
    const treffer = [], von = wahl.length, grenze = von + (gruendlich ? 260 : 110);
    const probe = !gruendlich ? lagen.map((l) => l.q) : [0.6, 0.72, 0.5, 0.41].flatMap((g) => [[0, 0], [0, 0.1], [0, -0.1], [0.08, 0], [-0.08, 0]].flatMap(([dx, dy]) => {
      const b = voll * g, hh = b * 88 / 63;
      return kanten(bild, { x: (w - b) / 2 + dx * w, y: (h - hh) / 2 + dy * h, b, h: hh });
    }));
    for (const q of probe) {
      if (wahl.length >= grenze) break;
      if (wahl.every((o) => o.reduce((s, v, k) => s + Math.abs(v - q[k]), 0) > 0.12 * (q[2] - q[0]))) wahl.push(q);
    }
    for (const q of wahl.slice(von)) {
      merkmale(bild, q, f);
      let b = { s: -1 };
      for (let i = 0; i < db.n; i++) {
        if (maske && !maske[i]) continue;
        const s = aehnlich(db, i, f);
        if (s > b.s) b = { s, i, q };
      }
      treffer.push(b);
    }
    // Erst das Einpassen zeigt, welche Stelle wirklich eine Karte ist
    for (const t of treffer.sort((a, b) => b.s - a.s).slice(0, 12)) {
      const e = einpassen(bild, db, t.i, t.q, t.s, t.q[2] - t.q[0], 0.012);
      const [x0, y0, x1, y1, x2, y2, x3, y3] = e.q;
      const form = (Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x3, y2 - y3)) / (Math.hypot(x3 - x0, y3 - y0) + Math.hypot(x2 - x1, y2 - y1));
      if (Math.abs(Math.log(form / 0.716)) < 0.08 && e.s > best) { best = e.s; sieger = e.q; }
    }
    if (best >= 0.62) break;
  }
  const b = (sieger[2] - sieger[0] + sieger[4] - sieger[6]) / 2, hh = (sieger[7] - sieger[1] + sieger[5] - sieger[3]) / 2;
  return { x: (sieger[0] + sieger[2] + sieger[4] + sieger[6]) / 4 - b / 2, y: (sieger[1] + sieger[3] + sieger[5] + sieger[7]) / 4 - hh / 2, b, h: hh };
}

const FB = 160, FH = 224, BLOCK = 16, SCHUB = 3;
function fein(bild, q) {
  const { data, width: w, height: h } = bild, m = homographie(q), g = new Float32Array(FB * FH), aus = new Float32Array(FB * FH);
  for (let y = 0; y < FH; y++) for (let x = 0; x < FB; x++) {
    let l = 0;
    for (let j = 0; j < 4; j++) {
      const u = (x + 0.25 + (j & 1) / 2) / FB, v = (y + 0.25 + (j >> 1) / 2) / FH, z = m[6] * u + m[7] * v + 1;
      const px = Math.max(0, Math.min(w - 1, (m[0] * u + m[1] * v + m[2]) / z | 0)), py = Math.max(0, Math.min(h - 1, (m[3] * u + m[4] * v + m[5]) / z | 0));
      const o = (py * w + px) * 4;
      l += data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114;
    }
    g[y * FB + x] = Math.sqrt(l / 4);
  }
  // nur Kanten und Schrift behalten
  for (let y = 0; y < FH; y++) for (let x = 0; x < FB; x++) {
    let s = 0, n = 0;
    for (let j = Math.max(0, y - 3); j <= Math.min(FH - 1, y + 3); j++) for (let i = Math.max(0, x - 3); i <= Math.min(FB - 1, x + 3); i++) { s += g[j * FB + i]; n++; }
    aus[y * FB + x] = g[y * FB + x] - s / n;
  }
  return aus;
}
/** Schrift und Aufteilung genau vergleichen: trennt Übersetzungen und Nachdrucke mit gleichem Motiv */
export function feinvergleich(bild, q, vorlagen) {
  const a = fein(bild, q);
  return vorlagen.map((v) => {
    const b = fein(v, rechteck(0, 0, v.width, v.height));
    let summe = 0, gewicht = 0;
    for (let y = BLOCK / 2; y + BLOCK + SCHUB < FH; y += BLOCK) for (let x = BLOCK / 2; x + BLOCK + SCHUB < FB; x += BLOCK) {
      if (y > FH * 0.13 && y + BLOCK < FH * 0.47) continue;       // Motiv ist ohnehin gleich
      let best = 0, vb = 0;
      for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) vb += b[(y + j) * FB + x + i] ** 2;
      for (let dy = -SCHUB; dy <= SCHUB; dy++) for (let dx = -SCHUB; dx <= SCHUB; dx++) {
        let s = 0, va = 0;
        for (let j = 0; j < BLOCK; j++) {
          const pa = (y + j + dy) * FB + x + dx, pb = (y + j) * FB + x;
          for (let i = 0; i < BLOCK; i++) { const p = a[pa + i]; s += p * b[pb + i]; va += p * p; }
        }
        const r = s / Math.sqrt(va * vb + 1e-6);
        if (r > best) best = r;
      }
      const g = Math.sqrt(vb);
      summe += best * g; gewicht += g;
    }
    return summe / (gewicht || 1);
  });
}

const SB = 128, SH = 22, SPIEL = 6, SPALTEN = 4;
function streifen(bild, q, [u0, u1, v0, v1], ex) {
  const { data, width: w, height: h } = bild, m = homographie(q), b = SB + 2 * ex, hh = SH + 2 * ex, g = new Float32Array(b * hh), aus = new Float32Array(b * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < b; x++) {
    let l = 0;
    for (let j = 0; j < 4; j++) {
      const u = u0 + (u1 - u0) * (x - ex + 0.25 + (j & 1) / 2) / SB, v = v0 + (v1 - v0) * (y - ex + 0.25 + (j >> 1) / 2) / SH, z = m[6] * u + m[7] * v + 1;
      const px = Math.max(0, Math.min(w - 1, (m[0] * u + m[1] * v + m[2]) / z | 0)), py = Math.max(0, Math.min(h - 1, (m[3] * u + m[4] * v + m[5]) / z | 0));
      const o = (py * w + px) * 4;
      l += data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114;
    }
    g[y * b + x] = Math.sqrt(l / 4);
  }
  for (let y = 0; y < hh; y++) for (let x = 0; x < b; x++) {
    let s = 0, n = 0;
    for (let j = Math.max(0, y - 5); j <= Math.min(hh - 1, y + 5); j++) for (let i = Math.max(0, x - 5); i <= Math.min(b - 1, x + 5); i++) { s += g[j * b + i]; n++; }
    aus[y * b + x] = g[y * b + x] - s / n;
  }
  return aus;
}
/**
 * Stimmt der Name oben auf der Karte mit der Vorlage überein? Ab etwa 0,6 ja, unter
 * FREMD ist es meist eine andere Schrift. Geprüft werden die Namenszeile und der
 * Streifen darunter, wo bei Trainerkarten der Name steht.
 */
export const FREMD = 0.45;
export function namensvergleich(bild, q, vorlagen) {
  const zonen = [[0.16, 0.66, 0.025, 0.095], [0.05, 0.5, 0.07, 0.135]], a = zonen.map((z) => streifen(bild, q, z, SPIEL)), b = SB + 2 * SPIEL, sb = SB / SPALTEN;
  return vorlagen.map((v) => Math.min(...zonen.map((zone, n) => {
    const t = streifen(v, rechteck(0, 0, v.width, v.height), zone, 0);
    let summe = 0, gewicht = 0;
    for (let k = 0; k < SPALTEN; k++) {        // spaltenweise, damit leichte Verzerrung nicht stört
      let vb = 0, best = 0;
      for (let y = 0; y < SH; y++) for (let x = 0; x < sb; x++) vb += t[y * SB + k * sb + x] ** 2;
      for (let dy = 0; dy <= 2 * SPIEL; dy++) for (let dx = 0; dx <= 2 * SPIEL; dx++) {
        let s = 0, va = 0;
        for (let y = 0; y < SH; y++) {
          const pa = (y + dy) * b + k * sb + dx, pb = y * SB + k * sb;
          for (let x = 0; x < sb; x++) { const p = a[n][pa + x]; s += p * t[pb + x]; va += p * p; }
        }
        best = Math.max(best, s / Math.sqrt(va * vb + 1e-6));
      }
      summe += best * Math.sqrt(vb); gewicht += Math.sqrt(vb);
    }
    return summe / (gewicht || 1);
  })));
}

const LB = 80, LH = 112;
function farbraster(bild, q) {
  const { data, width: w, height: h } = bild, m = homographie(q), g = new Float32Array(LB * LH * 3);
  for (let y = 0; y < LH; y++) for (let x = 0; x < LB; x++) for (let j = 0; j < 4; j++) {
    const u = (x + 0.25 + (j & 1) / 2) / LB, v = (y + 0.25 + (j >> 1) / 2) / LH, z = m[6] * u + m[7] * v + 1;
    const px = Math.max(0, Math.min(w - 1, (m[0] * u + m[1] * v + m[2]) / z | 0)), py = Math.max(0, Math.min(h - 1, (m[3] * u + m[4] * v + m[5]) / z | 0));
    for (let k = 0; k < 3; k++) g[(y * LB + x) * 3 + k] += data[(py * w + px) * 4 + k] / 4;
  }
  return g;
}
/**
 * Trägt die Karte das gelbe Pikachu-Logo „25“, das dem Original fehlt? Verglichen
 * wird mit dem Bild des Originals: Anteil neu hinzugekommener gelber Fläche links
 * oder rechts unten am Bildfenster, 0 bis 1.
 */
export function jubilaeum(bild, q, original) {
  const a = farbraster(bild, q), b = farbraster(original, rechteck(0, 0, original.width, original.height));
  // Farbstich der Beleuchtung aus dem Rest der Karte schätzen
  const stich = [0, 1, 2].map((k) => {
    const r = [];
    for (let y = 8; y < LH - 8; y += 2) for (let x = 6; x < LB - 6; x += 2) {
      if (y > LH * 0.36 && y < LH * 0.58) continue;
      const o = (y * LB + x) * 3;
      if (b[o] + b[o + 1] + b[o + 2] > 120) r.push((a[o + k] + 4) / (b[o + k] + 4));
    }
    return r.sort((x, y) => x - y)[r.length >> 1] || 1;
  });
  const gelb = (r, g, bl) => { const m = Math.max(r, g, 1); return m > 70 && (m - bl) / m > 0.42 && g / (r + 1) > 0.66 && g / (r + 1) < 1.12; };
  // Das Logo ist etwa 12 x 11 Punkte groß und sitzt je nach Karte etwas höher oder tiefer
  const neu = new Uint8Array(LB * LH);
  for (let p = 0, o = 0; p < LB * LH; p++, o += 3) {
    const r = a[o] / stich[0], g = a[o + 1] / stich[1], bl = a[o + 2] / stich[2];
    if (gelb(r, g, bl) && Math.abs(r - b[o]) + Math.abs(g - b[o + 1]) + Math.abs(bl - b[o + 2]) > 75) neu[p] = 1;
  }
  let best = 0, stelle = null;
  for (let y = Math.round(LH * 0.38); y + 9 <= LH * 0.57; y++) for (const [von, bis] of [[3, 7], [LB - 18, LB - 13]]) for (let x = von; x <= bis; x++) {
    let n = 0;
    for (let j = 0; j < 9; j++) for (let i = 0; i < 10; i++) n += neu[(y + j) * LB + x + i];
    if (n / 90 > best) { best = n / 90; stelle = [x - 2, y - 2]; }
  }
  if (!stelle) return 0;
  // Passt das Original an dieser Stelle weiterhin, ist es nur gelbes Licht auf gelbem Bild
  const X0 = Math.max(1, stelle[0]), Y0 = stelle[1], X1 = Math.min(LB - 1, X0 + 14), Y1 = Y0 + 13;
  let passt = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    let r = 0;
    for (let k = 0; k < 3; k++) {
      let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, n = 0;
      for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
        const u = a[((y + dy) * LB + x + dx) * 3 + k], v = b[(y * LB + x) * 3 + k];
        sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v; n++;
      }
      r += (ab - sa * sb / n) / Math.sqrt((aa - sa * sa / n) * (bb - sb * sb / n) + 1) / 3;
    }
    passt = Math.max(passt, r);
  }
  return best * Math.min(1, Math.max(0, (0.75 - passt) / 0.3));
}

/** Wie ähnlich ist das Bildfenster zweier Karten? Ab GLEICH ist es dasselbe Motiv. */
export const GLEICH = 0.8;
export function verwandt(db, i, j) {
  let s = 0, a = 0, b = 0;
  for (let k = GANZ.dim; k < DIM; k++) {
    const x = db.v[i * DIM + k], y = db.v[j * DIM + k];
    s += x * y; a += x * x; b += y * y;
  }
  return s / Math.sqrt(a * b || 1);
}
