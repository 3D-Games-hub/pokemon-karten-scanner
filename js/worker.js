import { DIM, GLEICH, VERSION, datenbank, erkennen, feinvergleich, finden, jubilaeum, lagen, namensvergleich, schrumpfen, umrisse, verwandt } from './erkennung.js';

import * as leser from './lesen.js';

let db, masken, letztes;
// Jede Nachricht trägt eine Nummer, die Antwort dieselbe.
onmessage = async ({ data: { nr, art, ...d } }) => {
  try {
    if (art === 'laden') {
      const a = await fetch(d.url);
      if (!a.ok) throw new Error('Die Kartendaten konnten nicht geladen werden.');
      const v = new Int8Array(await a.arrayBuffer());
      if (d.version !== VERSION || v.length !== d.anzahl * DIM) throw new Error('Kartendaten und App passen nicht zusammen. Bitte neu laden.');
      db = datenbank(v); masken = d.masken;
      leser.laden(await (await fetch(d.leser)).arrayBuffer()); leser.lexikon(d.zeilen);
      postMessage({ nr, ok: true });
    } else if (art === 'erkennen') {
      const t = performance.now();
      const treffer = erkennen(d.bild, d.rahmen ?? finden(d.bild, db, masken[d.maske]), db, masken[d.maske]);
      const erste = treffer[0];
      letztes = { bild: d.bild, q: erste.q };
      // Nachdrucke und Übersetzungen mit gleichem Motiv zählen nicht als Gegenkandidaten
      for (const k of treffer) k.gleich = verwandt(db, erste.i, k.i) >= GLEICH;
      postMessage({ nr, treffer, ms: performance.now() - t });
    } else if (art === 'verwandte') {
      // alle Bilder mit demselben Motiv, das ähnlichste zuerst
      const s = Float32Array.from({ length: db.n }, (_, i) => Math.max(...d.von.map((v) => verwandt(db, v, i))));
      postMessage({ nr, liste: [...s.keys()].filter((i) => s[i] >= GLEICH).sort((a, b) => s[b] - s[a]) });
    } else if (art === 'lesen') {
      // Kürzel und Nummer aus einem scharfen Bild: erst klein die Lage bestimmen, dann groß lesen
      const { bild, rahmen: r } = d, f = (r ? 220 / r.b : 700 / Math.max(bild.width, bild.height)), klein = f < 0.9 ? schrumpfen(bild, f) : bild, g = klein === bild ? 1 : f;
      const ort = r && { x: r.x * g, y: r.y * g, b: r.b * g, h: r.h * g };
      const qs = !r ? umrisse(klein, 20) : d.i == null ? lagen(klein, ort, db) : [...lagen(klein, ort, db, d.i), ...lagen(klein, ort, db, null, 1)];
      const beste = new Map();
      for (const q of qs) {
        const l = leser.lesen(leser.zeile(bild, q.map((x) => x / g)));
        for (const { i, p } of l) beste.set(i, Math.max(beste.get(i) ?? 0, p));
        if (l[0]?.p > 0.05 && !(l[1]?.p > l[0].p * (l[0].p > 0.5 ? 0.25 : 0.1))) break;      // klar gelesen
      }
      postMessage({ nr, liste: [...beste].map(([i, p]) => ({ i, p })).sort((a, b) => b.p - a.p).slice(0, 12) });
    } else if (art === 'logo') {
      postMessage({ nr, wert: jubilaeum(letztes.bild, letztes.q, d.original) });
    } else if (art === 'fein') {
      postMessage({ nr, werte: feinvergleich(letztes.bild, letztes.q, d.vorlagen), namen: namensvergleich(letztes.bild, letztes.q, d.vorlagen) });
    }
  } catch (e) { postMessage({ nr, fehler: e.message }); }
};
