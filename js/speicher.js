// Sammlung in IndexedDB. Ein Eintrag je Karte + Ausführung + Sprache + Zustand.
const offen = new Promise((ja, nein) => {
  const r = indexedDB.open('karten-scanner', 2);
  r.onupgradeneeded = (e) => {                        // vorhandene Sammlungen bleiben erhalten
    if (e.oldVersion < 1) r.result.createObjectStore('sammlung', { keyPath: 'key' });
    if (e.oldVersion < 2) r.result.createObjectStore('buchungen', { keyPath: 'id' });
  };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ja(r.result); };
  r.onerror = () => nein(r.error);
});
async function tun(modus, f, lager = 'sammlung') {
  const db = await offen;
  return new Promise((ja, nein) => {
    const t = db.transaction(lager, modus), r = f(t.objectStore(lager));
    t.oncomplete = () => ja(r?.result);
    t.onerror = t.onabort = () => nein(t.error ?? new Error('Speichern abgebrochen'));
  });
}
export const schluessel = (e) => [e.id, e.variante, e.sprache, e.zustand].join('|');
export const alle = () => tun('readonly', (s) => s.getAll());
export const sichern = (e) => tun('readwrite', (s) => s.put(e));
export const loeschen = (key) => tun('readwrite', (s) => s.delete(key));
export const umbenennen = (alt, e) => tun('readwrite', (s) => { if (alt !== e.key) s.delete(alt); return s.put(e); });
export const sichernAlle = (l) => tun('readwrite', (s) => { l.forEach((e) => s.put(e)); });
export const dauerhaft = () => navigator.storage?.persist?.().catch(() => false);

export const buchungen = () => tun('readonly', (s) => s.getAll(), 'buchungen');
export const buchen = (l) => tun('readwrite', (s) => { l.forEach((b) => s.put(b)); }, 'buchungen');
export const buchungLoeschen = (id) => tun('readwrite', (s) => s.delete(id), 'buchungen');
