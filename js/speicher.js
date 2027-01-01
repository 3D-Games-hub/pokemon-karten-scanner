// Sammlung in IndexedDB. Ein Eintrag je Karte + Ausführung + Sprache + Zustand.
const offen = new Promise((ja, nein) => {
  const r = indexedDB.open('karten-scanner', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('sammlung', { keyPath: 'key' });
  r.onsuccess = () => ja(r.result);
  r.onerror = () => nein(r.error);
});
async function tun(modus, f) {
  const db = await offen;
  return new Promise((ja, nein) => {
    const t = db.transaction('sammlung', modus), r = f(t.objectStore('sammlung'));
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
