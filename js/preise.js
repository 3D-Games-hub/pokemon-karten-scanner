// Cardmarket-Preise über die offene TCGdex-Schnittstelle (täglich aktualisiert, in Euro).
const API = 'https://api.tcgdex.net/v2';
const NAMEN = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse Holo', metal: 'Metall', lenticular: 'Lentikular' };
const ZUSATZ = {
  '1st-edition': '1. Edition', shadowless: 'Shadowless', unlimited: 'Unlimited', pokeball: 'Pokéball', masterball: 'Meisterball',
  'w-promo': 'W-Promo', 'pre-release': 'Prerelease', staff: 'Staff', 'set-logo': 'Set-Logo', cosmos: 'Cosmos', 'cracked-ice': 'Cracked Ice',
};
const grossen = (t) => ZUSATZ[t] ?? t.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

function werte(p, folie) {
  if (!p) return null;
  const z = folie ? '-holo' : '';
  const l = (k) => (p[k + z] > 0 ? p[k + z] : null);
  const w = { trend: l('trend'), ab: l('low'), t7: l('avg7'), t30: l('avg30') };
  const preis = w.trend ?? w.t30 ?? w.t7 ?? l('avg');
  return preis == null ? null : { ...w, preis, stand: p.updated, produkt: p.idProduct };
}

/** Aus der (englischen) TCGdex-Karte die Ausführungen mit Preis machen */
export function ausfuehrungen(k) {
  const genau = k.variants_detailed?.filter((v) => !v.size || v.size === 'standard') ?? [];
  const roh = genau.length
    ? genau.map((v) => ({ ...v, p: v.pricing?.cardmarket ?? null }))
    : Object.entries(k.variants ?? {}).filter(([n, an]) => an && NAMEN[n]).map(([type]) => ({ type, p: k.pricing?.cardmarket ?? null }));
  if (!roh.length) roh.push({ type: 'normal', p: k.pricing?.cardmarket ?? null });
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
    aus.set(schl, { id: schl, name: [NAMEN[v.type] ?? grossen(v.type), ...teile.map(grossen)].join(', '), preis, sonder: teile.filter((t) => t !== 'unlimited').length });
  }
  // Gewöhnliche Ausführung zuerst, Sonderdrucke dahinter
  return [...aus.values()].sort((a, b) => !a.preis - !b.preis || a.sonder - b.sonder);
}

const laufend = new Map();
/** {ausfuehrungen:[{id,name,preis}]} ; wirft bei Netzfehler */
export function karteLaden(id) {
  if (!laufend.has(id)) {
    const p = (async () => {
      let fund = null;
      for (const s of ['en', 'de']) {   // nur Englisch nennt die Ausführungen einheitlich
        const a = await fetch(`${API}/${s}/cards/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout?.(15000) });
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

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const euro = (n) => (n == null ? 'kein Preis' : eur.format(n));
