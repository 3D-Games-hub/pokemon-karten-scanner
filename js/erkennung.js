// Bilderkennung ohne Server: Karte im Bild finden, geraderücken, Merkmale
// berechnen und mit allen bekannten Karten vergleichen.
// Läuft unverändert im Browser (Worker) und in Node (Datenbank-Erzeugung).

export const VERSION = 1;          // erhöhen, wenn sich die Merkmale ändern
const B = 32, H = 44;              // Raster der geradegerückten Karte
const KY = 13, KC = 7;             // Frequenzen für Helligkeit / Farbe
const RAND = 0.045;                // Kartenrand und runde Ecken weglassen
const UNTER = 2;                   // Abtastpunkte je Rasterzelle und Achse

function frequenzen(k) {
  const l = [];
  for (let v = 0; v < k; v++) for (let u = 0; u < k; u++)
    if (u + v > 0 && u + v < k) l.push([u, v]);
  return l;
}
const FY = frequenzen(KY), FC = frequenzen(KC);
export const DIM = FY.length + 2 * FC.length;

function cosinus(n, k) {
  const t = new Float32Array(n * k);
  for (let f = 0; f < k; f++) for (let i = 0; i < n; i++)
    t[f * n + i] = Math.cos(Math.PI * f * (i + 0.5) / n) * (f ? Math.SQRT2 : 1) / Math.sqrt(n);
  return t;
}
const CX = cosinus(B, KY), CY = cosinus(H, KY);

function dct(ebene, k, liste, aus, ab, staerke) {
  const t = new Float32Array(H * k);
  for (let y = 0; y < H; y++) for (let u = 0; u < k; u++) {
    let s = 0;
    for (let x = 0; x < B; x++) s += ebene[y * B + x] * CX[u * B + x];
    t[y * k + u] = s;
  }
  let q = 0;
  for (let i = 0; i < liste.length; i++) {
    const [u, v] = liste[i];
    let s = 0;
    for (let y = 0; y < H; y++) s += t[y * k + u] * CY[v * H + y];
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

const pY = new Float32Array(B * H), pB = new Float32Array(B * H), pR = new Float32Array(B * H);

/** Merkmalsvektor (Länge 1) der Karte im Viereck q. bild = {data: RGBA, width, height} */
export function merkmale(bild, q, aus = new Float32Array(DIM)) {
  const { data, width: w, height: h } = bild, m = homographie(q);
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
    const n = UNTER * UNTER, l = (0.299 * r + 0.587 * g + 0.114 * b) / n, p = y * B + x;
    pY[p] = Math.sqrt(l);            // dämpft Spiegelungen
    pB[p] = (b / n - l) / (l + 40);
    pR[p] = (r / n - l) / (l + 40);
  }
  dct(pY, KY, FY, aus, 0, 0.8);
  dct(pB, KC, FC, aus, FY.length, 0.424);
  dct(pR, KC, FC, aus, FY.length + FC.length, 0.424);
  return aus;
}

export function packen(v) {
  const a = new Int8Array(DIM);
  for (let i = 0; i < DIM; i++) a[i] = Math.max(-127, Math.min(127, Math.round(v[i] * 300)));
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
export function kanten(bild, r) {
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
  return aus.slice(0, 22).map((e) => e.q);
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
 * Karte erkennen. rahmen = {x,y,b,h} des Hilfsrahmens im Bild.
 * Liefert die besten Karten, absteigend: [{i, s, q}]
 */
export function erkennen(bild, rahmen, db, anzahl = 12) {
  const { x, y, b, h } = rahmen;
  const lagen = [rechteck(x, y, b, h), rechteck(x + b * 0.04, y + h * 0.04, b * 0.92, h * 0.92), ...kanten(bild, rahmen)];
  const wert = new Float32Array(db.n).fill(-1), lage = new Uint8Array(db.n);
  lagen.forEach((q, l) => {
    const f = merkmale(bild, q);
    for (let i = 0; i < db.n; i++) {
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
  // Eindeutig: die übrigen könnten durch Einpassen nicht mehr aufholen
  const klar = (e) => erste.s > 0.85 && erste.s - e.s > 0.25;
  for (const e of aus.slice(1)) {
    if (klar(e)) continue;
    merkmale(bild, erste.q, f);
    const s = aehnlich(db, e.i, f);
    if (s > e.s) { e.s = s; e.q = erste.q; }
    if (!klar(e) && verwandt(db, erste.i, e.i) <= 0.93) Object.assign(e, einpassen(bild, db, e.i, e.q, e.s, b, 0.012));
  }
  return aus.sort((a, c) => c.s - a.s);
}

/** Wie ähnlich sind sich zwei Karten der Datenbank? (Nachdrucke mit gleichem Motiv) */
export function verwandt(db, i, j) {
  let s = 0;
  for (let k = 0; k < DIM; k++) s += db.v[i * DIM + k] * db.v[j * DIM + k];
  return s * db.inv[i] * db.inv[j];
}
