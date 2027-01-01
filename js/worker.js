import { DIM, GLEICH, VERSION, datenbank, erkennen, feinvergleich, finden, jubilaeum, namensvergleich, verwandt } from './erkennung.js';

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
    } else if (art === 'logo') {
      postMessage({ nr, wert: jubilaeum(letztes.bild, letztes.q, d.original) });
    } else if (art === 'fein') {
      postMessage({ nr, werte: feinvergleich(letztes.bild, letztes.q, d.vorlagen), namen: namensvergleich(letztes.bild, letztes.q, d.vorlagen) });
    }
  } catch (e) { postMessage({ nr, fehler: e.message }); }
};
