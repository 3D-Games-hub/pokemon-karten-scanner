import { DIM, VERSION, datenbank, erkennen, verwandt } from './erkennung.js';

let db;
// Jede Nachricht trägt eine Nummer, die Antwort dieselbe.
onmessage = async ({ data: { nr, art, ...d } }) => {
  try {
    if (art === 'laden') {
      const a = await fetch(d.url);
      if (!a.ok) throw new Error('Die Kartendaten konnten nicht geladen werden.');
      const v = new Int8Array(await a.arrayBuffer());
      if (d.version !== VERSION || v.length !== d.anzahl * DIM) throw new Error('Kartendaten und App passen nicht zusammen. Bitte neu laden.');
      db = datenbank(v);
      postMessage({ nr, ok: true });
    } else if (art === 'erkennen') {
      const t = performance.now();
      const treffer = erkennen(d.bild, d.rahmen, db);
      const erste = treffer[0];
      // Nachdrucke mit gleichem Motiv zählen nicht als Gegenkandidaten
      for (const k of treffer) k.gleich = verwandt(db, erste.i, k.i) > 0.93;
      postMessage({ nr, treffer, ms: performance.now() - t });
    }
  } catch (e) { postMessage({ nr, fehler: e.message }); }
};
