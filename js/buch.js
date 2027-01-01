// Einkäufe, Verkäufe und Ausgaben: Rechnen und Ausgeben. Ohne Browser testbar.
// Buchung: {id, art, datum 'JJJJ-MM-TT', text, menge, betrag, wo, notiz, karte?}; beim Verkauf zusätzlich
// versand (vom Käufer bezahlt), gebuehr, porto, einkauf (Kosten der verkauften Karten, null = unbekannt).
// Versand: status (Schlüssel aus VERSAND), dienst, sendung (Nummer), verschickt (Datum).
// Alle Beträge gelten für die ganze Buchung, nicht je Stück.
export const ARTEN = { verkauf: 'Verkauf', einkauf: 'Einkauf', ausgabe: 'Ausgabe' };
// Ab diesen Werten im Kalenderjahr melden Plattformen an das Finanzamt (Plattformen-Steuertransparenzgesetz)
export const MELDUNG = { verkaeufe: 30, umsatz: 2000 };

export const VERSAND = { offen: 'Noch zu verschicken', unterwegs: 'Verschickt', da: 'Angekommen', ohne: 'Ohne Versand' };
const VERFOLGEN = {
  'Deutsche Post': 'https://www.deutschepost.de/de/s/sendungsverfolgung.html?piececode=',
  DHL: 'https://www.dhl.de/de/privatkunden/dhl-sendungsverfolgung.html?piececode=',
  DPD: 'https://tracking.dpd.de/status/de_DE/parcel/',
  GLS: 'https://www.gls-pakete.de/sendungsverfolgung?trackingNumber=',
  UPS: 'https://www.ups.com/track?trackNums=',
  Hermes: null,                                       // nur Nummer, kein geprüfter Direktlink
};
export const DIENSTE = Object.keys(VERFOLGEN);
/** Nummern werden oft mit Leerzeichen abgetippt */
export const nummerGlatt = (t) => String(t ?? '').replace(/\s+/g, '').toUpperCase();
export const verfolgen = (b) => (b.sendung && Object.hasOwn(VERFOLGEN, b.dienst) && VERFOLGEN[b.dienst] ? VERFOLGEN[b.dienst] + encodeURIComponent(b.sendung) : null);
/** Verkäufe, die noch verschickt werden müssen oder unterwegs sind, älteste zuerst und über Jahresgrenzen hinweg */
export const laufend = (l) => l.filter((b) => b.art === 'verkauf' && ['offen', 'unterwegs'].includes(b.status))
  .sort((a, b) => (a.status === b.status ? a.datum.localeCompare(b.datum) : a.status === 'offen' ? -1 : 1));

const c = (n) => Math.round((n || 0) * 100);          // in Cent rechnen, damit nichts verrundet
const summe = (l, f) => l.reduce((s, b) => s + c(f(b)), 0) / 100;
export const einnahme = (b) => (c(b.betrag) + c(b.versand)) / 100;
export const gewinn = (b) => (c(b.betrag) + c(b.versand) - c(b.gebuehr) - c(b.porto) - c(b.einkauf)) / 100;

export const jahre = (l, jetzt) => [...new Set([String(jetzt), ...l.map((b) => b.datum.slice(0, 4))])].sort().reverse();
export const imJahr = (l, j) => l.filter((b) => b.datum.startsWith(j + '-')).sort((a, b) => b.datum.localeCompare(a.datum) || b.neu - a.neu);

export function uebersicht(l, j) {
  const a = imJahr(l, j), v = a.filter((b) => b.art === 'verkauf'), orte = new Map();
  for (const b of v) {
    const k = b.wo || 'Ohne Angabe', o = orte.get(k) ?? { wo: k, verkaeufe: 0, umsatz: 0 };
    o.verkaeufe++; o.umsatz = (c(o.umsatz) + c(einnahme(b))) / 100; orte.set(k, o);
  }
  const ausgaben = summe(a.filter((b) => b.art === 'ausgabe'), (b) => b.betrag);
  return {
    verkaeufe: v.length, karten: v.reduce((s, b) => s + b.menge, 0), umsatz: summe(v, einnahme), gebuehren: summe(v, (b) => b.gebuehr), porto: summe(v, (b) => b.porto),
    wareneinsatz: summe(v, (b) => b.einkauf), ausgaben, gewinn: (c(summe(v, gewinn)) - c(ausgaben)) / 100,
    einkaeufe: summe(a.filter((b) => b.art === 'einkauf'), (b) => b.betrag),
    ohneEinkauf: v.filter((b) => b.einkauf == null).length,
    orte: [...orte.values()].map((o) => ({ ...o, meldung: o.verkaeufe >= MELDUNG.verkaeufe || o.umsatz >= MELDUNG.umsatz })).sort((x, y) => y.umsatz - x.umsatz),
  };
}

const gleich = (a, b) => a && b && a.id === b.id && a.variante === b.variante;
/** Durchschnittlicher Einkaufspreis je Stück für diese Karte, null wenn nichts eingetragen ist */
export function einkaufspreis(l, karte) {
  const e = l.filter((b) => b.art === 'einkauf' && gleich(b.karte, karte)), n = e.reduce((s, b) => s + b.menge, 0);
  return n ? summe(e, (b) => b.betrag) / n : null;
}
/**
 * Verkäufe, deren Einkaufspreis nach einer Änderung an den Einkäufen nicht mehr stimmt, mit dem neuen Preis.
 * Von Hand eingetragene Preise bleiben, ebenso Verkäufe vor dem Einkauf.
 */
export function nachziehen(vorher, nachher, karte) {
  const kosten = (l, v) => { const p = einkaufspreis(l.filter((b) => b.datum <= v.datum), karte); return p == null ? null : c(p * v.menge) / 100; };
  return nachher.filter((v) => v.art === 'verkauf' && gleich(v.karte, karte)).flatMap((v) => {
    const a = kosten(vorher, v), n = kosten(nachher, v);
    return a !== n && (v.einkauf ?? null) === a ? [{ ...v, einkauf: n }] : [];
  });
}
/** Alle Buchungen zu einer Karte, neueste zuerst */
export const zurKarte = (l, id) => l.filter((b) => b.karte?.id === id).sort((a, b) => b.datum.localeCompare(a.datum) || b.neu - a.neu);

/** Nur vollständige Buchungen aus einer Sicherung übernehmen */
export const gueltig = (b) => typeof b?.id === 'string' && Object.hasOwn(ARTEN, b.art) && /^\d{4}-\d{2}-\d{2}$/.test(b.datum) && typeof b.text === 'string'
  && Number.isInteger(b.menge) && b.menge > 0 && Number.isFinite(b.betrag) && ['versand', 'gebuehr', 'porto', 'einkauf'].every((k) => b[k] == null || Number.isFinite(b[k]))
  && (b.status == null || Object.hasOwn(VERSAND, b.status)) && ['dienst', 'sendung', 'verschickt'].every((k) => b[k] == null || typeof b[k] === 'string');

export function buchTabelle(l, j) {
  const z = (t) => { t = String(t ?? ''); return `"${(/^[=+\-@]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; };
  const n = (x) => (x == null ? '' : x.toFixed(2).replace('.', ','));
  const zeilen = imJahr(l, j).reverse().map((b) => {
    const v = b.art === 'verkauf';
    return [b.datum.split('-').reverse().join('.'), ARTEN[b.art], z(b.text), b.menge, z(b.wo), n(v ? einnahme(b) : null), n(v ? null : b.betrag),
      n(b.gebuehr), n(b.porto), n(b.einkauf), n(v ? gewinn(b) : null), z(b.notiz),
      z(VERSAND[b.status]), z(b.dienst), b.sendung ? z(`Nr. ${b.sendung}`) : z(''), b.verschickt ? b.verschickt.split('-').reverse().join('.') : ''].join(';');
  });
  return '\ufeff' + ['Datum;Art;Bezeichnung;Anzahl;Plattform oder Händler;Einnahme mit Versand;Einkauf oder Ausgabe;Gebühren;Porto;Einkaufspreis der verkauften Karten;Gewinn;Notiz;Versand;Versanddienst;Sendungsnummer;Verschickt am', ...zeilen].join('\r\n');
}
