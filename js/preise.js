// Cardmarket-Preise über die offene TCGdex-Schnittstelle (täglich aktualisiert, in Euro).
const API = 'https://api.tcgdex.net/v2';
const NAMEN = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse Holo', metal: 'Metall', lenticular: 'Lentikular' };
const ZUSATZ = {
  '1st-edition': '1. Edition', shadowless: 'Shadowless', unlimited: 'Unlimited', energy: 'Energie', 'team-rocket': 'Team Rocket',
  pokeball: 'Pokéball', masterball: 'Meisterball', loveball: 'Sympaball', friendball: 'Freundesball', quickball: 'Flottball', duskball: 'Finsterball',
  'w-promo': 'W-Promo', 'pre-release': 'Prerelease', staff: 'Staff', 'set-logo': 'Set-Logo', cosmos: 'Cosmos', 'cracked-ice': 'Cracked Ice',
};
const grossen = (t) => ZUSATZ[t] ?? t.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

function werte(p, folie) {
  if (!p) return null;
  const z = folie ? '-holo' : '';
  const l = (k) => (p[k + z] > 0 ? p[k + z] : null);
  const w = { trend: l('trend'), ab: l('low'), t7: l('avg7'), t30: l('avg30') };
  const preis = w.trend ?? w.t30 ?? w.t7 ?? l('avg') ?? w.ab;
  return preis == null ? null : { ...w, preis, stand: p.updated, produkt: p.idProduct };
}

/** Aus der (englischen) TCGdex-Karte die Ausführungen mit Preis machen */
export function ausfuehrungen(k) {
  const genau = k.variants_detailed?.filter((v) => !v.size || v.size === 'standard') ?? [];
  const roh = genau.length
    ? genau.map((v) => ({ ...v, p: v.pricing?.cardmarket ?? null }))
    : Object.entries(k.variants ?? {}).filter(([n, an]) => an && NAMEN[n]).map(([type]) => ({ type, p: k.pricing?.cardmarket ?? null }));
  if (!roh.length) roh.push({ type: 'normal', p: k.pricing?.cardmarket ?? null });
  // Oft steht das Produkt nur bei der Karte selbst: Es gehört zu den gewöhnlichen Ausführungen, bei nur einer zu dieser
  const haupt = k.pricing?.cardmarket;
  if (haupt && !roh.some((v) => v.p?.idProduct === haupt.idProduct)) {
    const schlicht = roh.filter((v) => !v.foil && !v.stamp?.length && (!v.subtype || v.subtype === 'unlimited'));
    if (!schlicht.some((v) => v.p)) for (const v of roh.length === 1 ? roh : schlicht) v.p ??= haupt;
  }
  // Fehlt beim einfachen Reverse die eigene Angabe, gilt das Produkt der Normalkarte
  const normal = roh.find((v) => v.type === 'normal' && !v.foil && !v.stamp?.length && v.p);
  for (const v of roh) if (v.type === 'reverse' && !v.p && !v.foil && !v.subtype && !v.stamp?.length && normal) v.p = normal.p;
  const aus = new Map();
  for (const v of roh) {
    const teile = [v.subtype, ...(v.stamp ?? []), v.foil].filter(Boolean), schl = [v.type, ...teile].join('-');
    if (aus.has(schl)) continue;
    const gleich = roh.filter((o) => o !== v && v.p && o.p?.idProduct === v.p.idProduct);
    // Cardmarket führt Normal und Folie derselben Karte unter einem Produkt:
    // Gibt es beide, stehen die Folienpreise in den „-holo“-Feldern.
    const folie = v.type !== 'normal' && gleich.some((o) => o.type === 'normal' || (o.type === 'holo' && v.type === 'reverse'));
    const preis = werte(v.p, folie) ?? (v.type !== 'normal' && !folie ? werte(v.p, true) : null);
    // z. B. 1. Edition und Unlimited: ein gemeinsamer Preis für beide
    if (preis && gleich.some((o) => o.type === v.type)) preis.gemischt = true;
    aus.set(schl, { id: schl, name: (/ball$/.test(v.foil ?? '') ? teile : [v.type, ...teile]).map((t) => NAMEN[t] ?? grossen(t)).join(', '), preis, sonder: teile.filter((t) => t !== 'unlimited').length });
  }
  // Gewöhnliche Ausführung zuerst, Sonderdrucke dahinter
  const rang = (v) => ['normal', 'holo', 'reverse'].indexOf(v.id.split('-')[0]);
  return [...aus.values()].sort((a, b) => a.sonder - b.sonder || /cosmos/.test(a.id) - /cosmos/.test(b.id) || !a.preis - !b.preis || rang(a) - rang(b));
}

const laufend = new Map();
let frischBis = 0;
/** Zwischenspeicher leeren, damit die nächsten Abfragen wirklich neu laden */
export function neuLaden() { laufend.clear(); frischBis = Date.now() + 5 * 6e4; }
/** {ausfuehrungen:[{id,name,preis}]} ; wirft bei Netzfehler */
export function karteLaden(id) {
  if (!laufend.has(id)) {
    const p = (async () => {
      let fund = null;
      const asien = id.startsWith('ja:'), kennung = asien ? id.slice(3) : id;
      // Englisch zuerst: Deutsch übersetzt auch die Ausführungen
      for (const s of asien ? ['ja', 'zh-tw', 'zh-cn'] : ['en', 'de']) {
        const a = await fetch(`${API}/${s}/cards/${encodeURIComponent(kennung)}`, { signal: AbortSignal.timeout?.(15000), cache: Date.now() < frischBis ? 'no-cache' : 'default' });
        if (a.status === 404) continue;
        if (!a.ok) throw new Error('Preise gerade nicht erreichbar');
        fund = await a.json();
        break;
      }
      if (!fund) throw new Error('Karte bei der Preisquelle nicht gefunden');
      return { ausfuehrungen: ausfuehrungen(fund) };
    })();
    laufend.set(id, p);
    p.then(() => setTimeout(() => laufend.delete(id), 36e5), () => laufend.delete(id));
  }
  return laufend.get(id);
}

/** Kartenwert: das günstigste Angebot („ab“), ohne Angebot der Trend */
export const abPreis = (p) => p?.ab ?? p?.preis ?? null;
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const euro = (n) => (n == null ? 'kein Preis' : eur.format(n));
export const preisAngabe = (p) => (p?.ab != null ? 'ab ' : '') + euro(abPreis(p));
