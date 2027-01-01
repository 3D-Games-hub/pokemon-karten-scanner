// Verkaufsliste: Preisvorschläge, Datei für TCG PowerTools und Liste nach Sets. Ohne Browser testbar.

import { abPreis } from './preise.js';

// Schreibweise, wie TCG PowerTools und Cardmarket sie erwarten. Fehlt die Sprache in der Datei,
// stellt PowerTools ungefragt „Englisch“ ein. Unbekanntes wird deshalb nicht ausgegeben, auch Chinesisch nicht:
// Cardmarket trennt vereinfacht und traditionell, die App nicht.
const SPRACHE = {
  de: 'German', en: 'English', fr: 'French', it: 'Italian', es: 'Spanish', pt: 'Portuguese', ja: 'Japanese', ko: 'Korean',
};
// Grundlage ist der „Ab“-Preis, ersatzweise der Trend. „Ab“ ist schon das günstigste Angebot über alle Zustände,
// deshalb ist der Abschlag (Faustregel, keine Marktdaten) von sich aus aus.
export const ABSCHLAG = { MT: 1, NM: 1, EX: 0.85, GD: 0.7, LP: 0.55, PL: 0.4, PO: 0.25 };
export const REGELN = { prozent: 100, mindest: 0.02, abschlag: false };
export const FREI_AM_TAG = 50;      // kostenlose Änderungen je Tag bei TCG PowerTools

const cent = (n) => Math.round(n * 100 + 1e-6) / 100;
/** „1,50“, „1.50 €“ → 1.5; sonst null */
export function zahl(t) {
  const m = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(String(t ?? '').replace(/[\s€]/g, ''));
  return m ? +`${m[1]}.${m[2] ?? 0}` : null;
}
/** Zum Verkauf gewählte Stückzahl, nie mehr als vorhanden */
export const stueck = (e) => (Number.isInteger(e.verkauf) && e.verkauf > 0 ? Math.min(e.verkauf, e.menge) : 0);

export function vorschlag(e, r = REGELN) {
  const grund = abPreis(e.preis);
  if (!(grund > 0)) return null;
  return Math.max(r.mindest, cent(grund * r.prozent / 100 * (r.abschlag ? ABSCHLAG[e.zustand] ?? 1 : 1)));
}
/** Eigener Verkaufspreis, sonst der Vorschlag, sonst der von Hand eingetragene Wert der Karte */
export const verkaufspreis = (e, r) => (e.vpreis > 0 ? e.vpreis : vorschlag(e, r) ?? (e.eigen > 0 ? e.eigen : null));

/** „Ab“ kann ein beschädigtes oder fremdsprachiges Exemplar sein: ab 2 € Trend und weniger als der Hälfte davon warnen */
const auffaellig = (p) => p?.ab != null && p.trend >= 2 && p.ab < p.trend / 2;
const teile = (e) => String(e.variante).split('-');
const erste = (e) => /1st[- ]edition/i.test(e.variante);
export function hinweise(e) {
  const h = [];
  if (!e.preis?.produkt) h.push('keine Cardmarket-Nummer');
  else if (!SPRACHE[e.sprache]) h.push('Sprache bitte bei Cardmarket wählen');
  if (e.preis?.gemischt) h.push('Preis fasst mehrere Auflagen zusammen');
  else if (!erste(e) && teile(e).length > 1 && !/-unlimited$/.test(e.variante)) h.push('Sonderausführung, Preis prüfen');
  if (auffaellig(e.preis)) h.push(`„Ab“ weit unter Trend (${e.preis.trend.toFixed(2).replace('.', ',')} €)`);
  return h;
}

export const nachSets = (l) => {
  const g = new Map();
  for (const e of l.filter(stueck)) g.set(e.setName, [...(g.get(e.setName) ?? []), e]);
  return [...g].sort(([a], [b]) => a.localeCompare(b, 'de', { numeric: true }))
    .map(([set, k]) => [set, k.sort((a, b) => a.nr.localeCompare(b.nr, 'de', { numeric: true }) || a.name.localeCompare(b.name, 'de'))]);
};

// Für Pokémon nimmt PowerTools in finishType nur: Regular und [Reverse]{'', Stamped, IceCracked, Masterball, Pokeball, Cosmos}Holo,
// aber kein bloßes „Holo“ (Stand der Fehlermeldung vom 1.1.2027). Gewöhnliche Holos sind dort „Regular“.
const MUSTER = { pokeball: 'Pokeball', masterball: 'Masterball', cosmos: 'Cosmos', 'cracked-ice': 'IceCracked' };
// Teile der Ausführung, die weder Muster noch Stempel sind; Muster ohne eigenen Wert haben eine eigene Cardmarket-Nummer
const KEIN_STEMPEL = /-(1st[- ]edition|unlimited|shadowless|1999-2000-copyright|no-rarity|no-e-reader|energy|(friend|dusk|love|quick)ball|team-rocket|galaxy|rainbow|gold|tinsel|mirror|starlight)(?=-|$)/gi;
/** Wert für finishType */
export function folie(e) {
  const v = String(e.variante), art = teile(e)[0], m = Object.keys(MUSTER).find((k) => v.endsWith('-' + k));
  if (art !== 'holo' && art !== 'reverse') return 'Regular';
  const muster = MUSTER[m] ?? (v.slice(art.length).replace(KEIN_STEMPEL, '') ? 'Stamped' : '');
  return art === 'reverse' ? `Reverse${muster}Holo` : muster ? `${muster}Holo` : 'Regular';
}

/**
 * Datei für „Import a file“ bei TCG PowerTools, aufgebaut wie deren Beispieldatei (BOM, Zeilenende LF, true/false, Preis in Euro).
 * englisch(e) liefert {name, set}; deutsche Namen kennt PowerTools nicht. {text, zeilen, ohne: [nicht übertragbare Einträge]}
 */
export function powertools(l, r, englisch = () => ({})) {
  const alle = nachSets(l).flatMap(([, k]) => k), geht = (e) => e.preis?.produkt && SPRACHE[e.sprache];
  const z = (t) => (/[",\r\n]/.test(t ?? '') ? `"${t.replace(/"/g, '""')}"` : t ?? '');
  const zeilen = alle.filter(geht).map((e) => {
    const en = englisch(e);
    return [e.preis.produkt, stueck(e), z(en.name), z(en.set), z(String(e.nr ?? '').split('/')[0]), e.zustand, SPRACHE[e.sprache], erste(e), teile(e)[0] === 'reverse', false,
      verkaufspreis(e, r)?.toFixed(2) ?? '', '', folie(e), ''].join(',');   // comment wäre für Käufer sichtbar
  });
  return {
    text: '\ufeff' + ['cardmarketId,quantity,name,set,cn,condition,language,isFirstEd,isReverseHolo,isSigned,price,comment,finishType,buyPrice', ...zeilen].join('\n'),
    zeilen: zeilen.length, ohne: alle.filter((e) => !geht(e)),
  };
}

/** Tabelle für Excel, nach Sets sortiert */
export function tabelle(l, r, namen) {
  const z = (t) => { t = String(t ?? ''); return `"${(/^[=+\-@]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; };
  const n = (x) => (x == null ? '' : x.toFixed(2).replace('.', ','));
  const zeilen = nachSets(l).flatMap(([set, k]) => k.map((e) => {
    const p = verkaufspreis(e, r), m = stueck(e);
    return [z(set), z(e.nr), z(e.name), z(e.varianteName), z(namen.sprachen[e.sprache] ?? e.sprache), z(namen.zustaende[e.zustand] ?? e.zustand), m, n(p), n(p && p * m),
      n(e.preis?.trend), n(e.preis?.ab), z(e.preis?.produkt ? `https://www.cardmarket.com/de/Pokemon/Products?idProduct=${+e.preis.produkt}` : ''), z(hinweise(e).join(', '))].join(';');
  }));
  return '\ufeff' + ['Set;Nummer;Name;Ausführung;Sprache;Zustand;Anzahl;Verkaufspreis;Summe;Trend;Ab;Cardmarket;Hinweis', ...zeilen].join('\r\n');
}
