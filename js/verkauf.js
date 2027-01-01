// Verkaufsliste: Preisvorschläge, Datei für TCG PowerTools und Liste nach Sets. Ohne Browser testbar.

// Schreibweise, wie TCG PowerTools und Cardmarket sie erwarten. Fehlt die Sprache in der Datei,
// stellt PowerTools ungefragt „Englisch“ ein. Unbekanntes wird deshalb nicht ausgegeben, auch Chinesisch nicht:
// Cardmarket trennt vereinfacht und traditionell, die App nicht.
const SPRACHE = {
  de: 'German', en: 'English', fr: 'French', it: 'Italian', es: 'Spanish', pt: 'Portuguese', ja: 'Japanese', ko: 'Korean',
};
// Cardmarket nennt den Trend nur über alle Zustände hinweg. Die Abschläge sind eine Faustregel, keine Marktdaten.
export const ABSCHLAG = { MT: 1, NM: 1, EX: 0.85, GD: 0.7, LP: 0.55, PL: 0.4, PO: 0.25 };
export const REGELN = { prozent: 100, mindest: 0.02, abschlag: true };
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
  if (!(e.preis?.preis > 0)) return null;
  return Math.max(r.mindest, cent(e.preis.preis * r.prozent / 100 * (r.abschlag ? ABSCHLAG[e.zustand] ?? 1 : 1)));
}
/** Eigener Verkaufspreis, sonst der Vorschlag, sonst der von Hand eingetragene Wert der Karte */
export const verkaufspreis = (e, r) => (e.vpreis > 0 ? e.vpreis : vorschlag(e, r) ?? (e.eigen > 0 ? e.eigen : null));

const teile = (e) => String(e.variante).split('-');
const erste = (e) => /1st[- ]edition/i.test(e.variante);
export function hinweise(e) {
  const h = [];
  if (!e.preis?.produkt) h.push('keine Cardmarket-Nummer');
  else if (!SPRACHE[e.sprache]) h.push('Sprache bitte bei Cardmarket wählen');
  if (e.preis?.gemischt) h.push('Preis fasst mehrere Auflagen zusammen');
  else if (!erste(e) && teile(e).length > 1 && !/-unlimited$/.test(e.variante)) h.push('Sonderausführung, Preis prüfen');
  return h;
}

export const nachSets = (l) => {
  const g = new Map();
  for (const e of l.filter(stueck)) g.set(e.setName, [...(g.get(e.setName) ?? []), e]);
  return [...g].sort(([a], [b]) => a.localeCompare(b, 'de', { numeric: true }))
    .map(([set, k]) => [set, k.sort((a, b) => a.nr.localeCompare(b.nr, 'de', { numeric: true }) || a.name.localeCompare(b.name, 'de'))]);
};

// Folien-Muster in der Schreibweise von finishType. Quelle: PowerTools-Ausgabe von „mault“, nicht von PowerTools selbst dokumentiert.
const MUSTER = {
  pokeball: 'Pokeball', masterball: 'Masterball', energy: 'Energy', friendball: 'Friendball', duskball: 'Duskball', loveball: 'Loveball', quickball: 'Quickball',
  'team-rocket': 'TeamRocket', cosmos: 'Cosmos', 'cracked-ice': 'IceCracked', galaxy: 'Galaxy', rainbow: 'Rainbow', gold: 'Gold', tinsel: 'Tinsel', mirror: 'Mirror', starlight: 'Starlight',
};
/** z. B. Regular, Holo, ReverseHolo, ReversePokeballHolo; '' wenn keine Art passt */
export function folie(e) {
  const art = teile(e)[0], m = Object.keys(MUSTER).find((k) => String(e.variante).endsWith('-' + k));
  return art === 'normal' ? 'Regular' : art === 'holo' ? `${MUSTER[m] ?? ''}Holo` : art === 'reverse' ? `Reverse${MUSTER[m] ?? ''}Holo` : '';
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
