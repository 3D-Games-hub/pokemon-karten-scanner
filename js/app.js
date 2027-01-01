import { euro, karteLaden, neuLaden } from './preise.js';
import { FREMD } from './erkennung.js';
import * as speicher from './speicher.js';
import { stueck } from './verkauf.js';
import { verkaufZeigen } from './verkaufsblatt.js';
import { gueltig } from './buch.js';
import { buchAnlegen } from './buchblatt.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SPRACHEN = { de: 'Deutsch', en: 'Englisch', fr: 'Französisch', it: 'Italienisch', es: 'Spanisch', pt: 'Portugiesisch', ja: 'Japanisch', zh: 'Chinesisch', ko: 'Koreanisch' };
const ZUSTAENDE = { MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good', LP: 'Light Played', PL: 'Played', PO: 'Poor' };
// Ab hier gilt eine Erkennung als sicher (ermittelt mit test/erkennung.mjs)
const SICHER = 0.72, ABSTAND = 0.08;
// Bei Schatten und Glanz reicht weniger, wenn es mehrere Bilder lang so bleibt
const RUHIG = 0.55, RUHIG_ABSTAND = 0.09;

const merken = (k, v) => { try { localStorage.setItem('karten-' + k, v); } catch { /* privat */ } };
const gemerkt = (k, sonst) => { try { return localStorage.getItem('karten-' + k) ?? sonst; } catch { return sonst; } };
function melden(t) {
  $('#meldung').textContent = t; $('#meldung').hidden = false;
  clearTimeout(melden.z); melden.z = setTimeout(() => { $('#meldung').hidden = true; }, 3200);
}

/* ---------- Kartendaten ---------- */
let karten = [], bereit = false, quellen = [], anVektor = [], istAsien = [], setsCn = {};   // anVektor: Merkmal -> Karten
const karte = (i) => karten[i];
function einordnen(d) {
  quellen = d.quellen; setsCn = d.setsCn ?? {};
  istAsien = quellen.map((q) => /^(ja|zh-tw|zh-cn)\//.test(q));
  const lesen = (asien) => ([id, set, nr, name, zweit, bild, merkmale, rest, geliehen]) => {
    const zh = asien && rest;      // westlich steht hier die aufgedruckte Nummer, falls sie abweicht
    const s = (asien ? d.setsAsien : d.sets)[set];
    return { id: asien ? 'ja:' + id : id, asien, set, nr, name, en: [zweit, zh].filter(Boolean).join(' '), ja: asien && !!zweit, zh: asien && !!zh, bild, merkmale, gedruckt: !asien && rest, geliehen: asien ? !merkmale.some((v) => istAsien[v]) : !!geliehen, setName: asien ? [set, s?.[0]].filter(Boolean).join(' ') : s?.[0] ?? set, von: s?.[1] };
  };
  karten = [...d.karten.map(lesen(false)), ...d.asien.map(lesen(true))];
  anVektor = quellen.map(() => []);
  karten.forEach((k, i) => { k.i = i; k.merkmale.forEach((v) => anVektor[v].push(k)); });
}
// Welche Karten infrage kommen, richtet sich nach der Auswahl über der Kamera
const MODI = { auto: () => true, west: (k) => !k.asien, ja: (k) => k.asien && k.ja, zh: (k) => k.asien && k.zh };
let modus = MODI[gemerkt('modus')] ? gemerkt('modus') : 'auto';
const bildUrl = (b, q = 'low') => (!b ? 'icons/ohne-bild.svg' : `https://assets.tcgdex.net/${b}/${q}.webp`);
const nummer = (k) => k.gedruckt || (k.von && /^\d+$/.test(k.nr) ? `${k.nr}/${k.von}` : k.nr);

const worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' });
const offen = new Map(); let lauf = 0;
worker.onmessage = ({ data }) => {
  const o = offen.get(data.nr); offen.delete(data.nr);
  if (data.fehler) o?.nein(new Error(data.fehler)); else o?.ja(data);
};
worker.onerror = () => { offen.forEach((o) => o.nein(new Error('Die Erkennung konnte nicht starten.'))); offen.clear(); };
const fragen = (d, t = []) => new Promise((ja, nein) => { offen.set(++lauf, { ja, nein }); worker.postMessage({ ...d, nr: lauf }, t); });

async function datenLaden() {
  const a = await fetch('daten/karten.json');
  if (!a.ok) throw new Error('Die Kartendaten konnten nicht geladen werden.');
  const d = await a.json();
  einordnen(d);
  const masken = Object.fromEntries(['west', 'ja', 'zh'].map((m) => [m, Uint8Array.from(anVektor, (l) => m === 'zh' || l.some(MODI[m]))]));   // vereinfachtes Chinesisch hat keine eigenen Bilder
  await fragen({ art: 'laden', url: new URL(`daten/merkmale.bin?v=${d.stand}`, document.baseURI).href, anzahl: d.quellen.length, masken, version: d.version });
  bereit = true;
}

/* ---------- Sammlung ---------- */
let sammlung = new Map();
async function ablegen(e, mehr = 1) {
  const da = sammlung.get(e.key);
  const neu = da ? { ...da, menge: da.menge + mehr, neu: Date.now() } : { ...e, menge: mehr, neu: Date.now() };
  await speicher.sichern(neu); sammlung.set(neu.key, neu);
  return neu;
}
async function mengeAendern(key, um) {
  const e = sammlung.get(key); if (!e) return null;
  const neu = { ...e, menge: e.menge + um };
  if (neu.menge < 1) { await speicher.loeschen(key); sammlung.delete(key); return null; }
  await speicher.sichern(neu); sammlung.set(key, neu);
  return neu;
}
/** Eintrag ändern; fällt er mit einem vorhandenen zusammen, werden die Mengen addiert */
async function umstellen(key, aend) {
  const alt = sammlung.get(key); if (!alt) return null;
  const neu = { ...alt, ...aend }; neu.key = speicher.schluessel(neu);
  const da = neu.key !== key && sammlung.get(neu.key);
  // Ein selbst gesetzter Verkaufspreis gilt nicht für eine andere Ausführung, Sprache oder einen anderen Zustand
  if (neu.key !== key && alt.variante !== '?') neu.vpreis = da?.vpreis ?? null;
  if (da) { neu.verkauf = stueck(alt) + stueck(da); neu.menge += da.menge; }
  await speicher.umbenennen(key, neu);
  sammlung.delete(key); sammlung.set(neu.key, neu);
  return neu;
}
async function preisHolen(key) {
  const e = sammlung.get(key); if (!e) return null;
  const { ausfuehrungen: l } = await karteLaden(e.id);
  const jetzt = sammlung.get(key); if (!jetzt) return null;      // inzwischen entfernt
  const v = l.find((a) => a.id === jetzt.variante) ?? (jetzt.variante === '?' ? l[0] : null);
  return umstellen(key, v ? { variante: v.id, varianteName: v.name, preis: preisFuer(jetzt, v), geprueft: Date.now() } : { geprueft: Date.now() });
}
let aktualisiert = false;
/** Beim Öffnen nur ältere Preise; mit alle = true (Knopf) jede Karte neu abfragen */
async function preiseAuffrischen(alle = false) {
  if (aktualisiert) return;
  const faellig = [...sammlung.values()].filter((e) => alle || !(Date.now() - e.geprueft < 20 * 36e5)).map((e) => e.key);
  if (!faellig.length) return;
  aktualisiert = true; $('#auffrischen').disabled = true;
  if (alle) neuLaden();
  const gesamt = () => [...sammlung.values()].reduce((s, e) => s + e.menge * (wertVon(e) ?? 0), 0);
  const vorher = gesamt(), anzahl = faellig.length; let fehl = 0;
  const arbeiter = async () => {
    while (faellig.length) {
      try { await preisHolen(faellig.pop()); } catch { fehl++; }
      $('#stand').textContent = `Preise werden aktualisiert … noch ${faellig.length}`;
    }
  };
  await Promise.all([1, 2, 3, 4, 5].map(arbeiter));
  aktualisiert = false; $('#auffrischen').disabled = false;
  sammlungZeigen();
  const d = Math.round((gesamt() - vorher) * 100) / 100;
  if (fehl) melden(`${fehl} von ${anzahl} Preisen nicht erreichbar, dort bleibt der letzte Stand`);
  else if (alle) melden(d ? `Preise aktualisiert: ${d > 0 ? '+' : ''}${euro(d)}` : 'Preise aktualisiert, der Wert ist unverändert');
}

// Vorgabe für die nächsten Scans; asiatische Karten bringen ihre Sprache selbst mit
const spracheMerken = (s) => { if (!istAsiatisch(s)) merken('sprache', s); };
const neuerEintrag = (k) => {
  const e = { id: k.id, set: k.set, setName: k.setName, nr: nummer(k), name: k.name, en: k.en, asien: k.asien, bild: k.bild, variante: '?', varianteName: '', sprache: !k.asien ? k.sprache ?? gemerkt('sprache', 'de') : modus === 'zh' || !k.ja ? 'zh' : 'ja', zustand: gemerkt('zustand', 'NM'), preis: null, geprueft: 0 };
  e.key = speicher.schluessel(e);
  return e;
};

/* ---------- Sprache von Hand ändern ---------- */
const istAsiatisch = (sprache) => ['ja', 'zh', 'ko'].includes(sprache);
const passtNicht = (e) => istAsiatisch(e.sprache) !== !!e.asien && !e.fremd;
/** Ohne gefundene Ausgabe in der Sprache der Karte wäre der Preis der anderen Ausgabe falsch */
const preisFuer = (e, v) => (e.fremd ? null : v.preis);

/** Karten der anderen Sprachgruppe mit demselben Motiv */
async function andereAusgaben(e, sprache) {
  const k = karten.find((x) => x.id === e.id);
  if (!bereit || !k?.merkmale.length) return [];
  const { liste } = await fragen({ art: 'verwandte', von: k.merkmale });
  const gruppe = MODI[sprache === 'zh' ? 'zh' : istAsiatisch(sprache) ? 'ja' : 'west'];
  const l = [...new Map(liste.flatMap((i) => anVektor[i]).filter(gruppe).map((x) => [x.id, x])).values()];
  const gleicherName = l.filter((x) => x.name === k.name);
  // Ausgaben mit eigenem Bild sind gesichert, die übrigen nur über das Motiv zugeordnet
  return (gleicherName.length ? gleicherName : l).sort((a, b) => a.geliehen - b.geliehen).slice(0, 20);
}
/** Nachfragen, wenn es mehrere Ausgaben gibt. null = abgebrochen */
const CN = {};                // Auswahl „Vereinfachtes Chinesisch“
function ausgabeWaehlen(liste, sprache, cn) {
  return new Promise((ja) => {
    blattZeigen(`<div class="kopf"><div><h2>Welche Ausgabe ist es?</h2><p class="neben">${esc(SPRACHEN[sprache])}. Die Nummer steht unten auf der Karte.</p></div><button data-zu>Abbrechen</button></div>
      <ul class="treffer">${liste.map((k) => `<li><button data-i="${k.i}"><img loading="lazy" src="${esc(bildUrl(k.bild))}" alt=""><span>${esc(k.name)}<small>${esc(nummer(k))}, ${esc(k.setName)}</small></span></button></li>`).join('')}${cn ? `<li><button data-i="cn"><img src="${esc(bildUrl(cn.bild))}" alt=""><span>Vereinfachtes Chinesisch<small>Set-Kürzel endet auf C, zum Beispiel CSV3C</small></span></button></li>` : ''}</ul>`);
    let fertig = false;
    const ende = (k) => { if (fertig) return; fertig = true; blatt.removeEventListener('close', zu); ja(k); };
    const zu = () => ende(null);
    blatt.addEventListener('close', zu);
    $('#blattinhalt .treffer').onclick = (ev) => { const b = ev.target.closest('button'); if (b) ende(b.dataset.i === 'cn' ? CN : karte(+b.dataset.i)); };
  });
}
/** Karten auf vereinfachtem Chinesisch kennt TCGdex nicht: Set und Nummer von der Karte abfragen. null = abgebrochen */
function cnFragen(k) {
  return new Promise((ja) => {
    const zuletzt = gemerkt('cnset', 'CSV3C');
    blattZeigen(`<div class="kopf"><div><h2>${esc(k.name)}</h2><p class="neben">Vereinfachtes Chinesisch. Kürzel und Nummer stehen unten links auf der Karte.</p></div><button data-zu>Abbrechen</button></div>
      <form id="cn"><div class="felder"><label>Set<select id="cn-set">${Object.entries(setsCn).reverse().map(([id, n]) => `<option value="${esc(id)}"${id === zuletzt ? ' selected' : ''}>${esc(id)} ${esc(n)}</option>`).join('')}<option value="">Anderes Set</option></select></label>
      <label>Nummer<input id="cn-nr" inputmode="text" autocomplete="off" required maxlength="12" placeholder="z. B. 138/130"></label></div>
      <p class="neben">Für diese Karten ist kein Cardmarket-Preis hinterlegt. Du kannst danach unter „Details“ einen eigenen eintragen.</p>
      <div class="zeile"><button class="haupt">Speichern</button></div></form>`);
    let fertig = false;
    const ende = (x) => { if (fertig) return; fertig = true; blatt.removeEventListener('close', zu); ja(x); };
    const zu = () => ende(null);
    blatt.addEventListener('close', zu);
    $('#cn').onsubmit = (ev) => {
      ev.preventDefault();
      const set = $('#cn-set').value, nr = $('#cn-nr').value.trim(); if (!nr) return;
      if (set) merken('cnset', set);
      ende({ sprache: 'zh', fremd: true, set, setName: set ? `${set} ${setsCn[set]}` : 'Vereinfachtes Chinesisch', nr, preis: null, geprueft: Date.now() });
    };
  });
}
const angaben = (k) => ({ id: k.id, set: k.set, setName: k.setName, nr: nummer(k), name: k.name, en: k.en, asien: k.asien, bild: k.bild });
/** Änderungen am Eintrag für eine neue Sprache, samt Ausgabe und Preis. null = abgebrochen */
async function fuerSprache(e, sprache) {
  const k0 = karten.find((x) => x.id === e.id);
  // Bei chinesischen Karten stehen eigenes Set und eigene Nummer im Eintrag, zurück zur Ausgabe aus der Datenbank
  let neu = { sprache, fremd: false, ...(e.fremd && k0 ? angaben(k0) : {}) }, id = e.id;
  if (istAsiatisch(sprache) !== !!e.asien || (sprache === 'zh' && k0 && !k0.zh)) {
    if (!bereit) { melden('Kartendaten laden noch, gleich noch einmal versuchen'); return null; }
    let l = await andereAusgaben(e, sprache);
    if (sprache === 'zh' && k0) {
      const k = l.length ? await ausgabeWaehlen(l, sprache, k0) : CN;
      if (!k) return null;
      if (k === CN) { const a = await cnFragen(k0); return a && { ...a, eigen: null }; }
      l = [k];
    }
    if (!l.length) {
      melden(`Keine Ausgabe auf ${SPRACHEN[sprache]} gefunden. Du kannst unter „Details“ einen eigenen Preis eintragen.`);
      return { sprache, fremd: true, preis: null, geprueft: Date.now() };
    }
    const k = l.length === 1 ? l[0] : await ausgabeWaehlen(l, sprache);
    if (!k) return null;
    id = k.id;
    neu = { ...neu, ...angaben(k), variante: '?', varianteName: '', preis: null, eigen: null, geprueft: 0 };
  }
  try {
    const { ausfuehrungen: l } = await karteLaden(id), v = l.find((a) => a.id === e.variante) ?? l[0];
    Object.assign(neu, { variante: v.id, varianteName: v.name, preis: v.preis, geprueft: Date.now() });
    melden(id === e.id ? 'Preis ist aktuell. Cardmarket gibt für diese Sprachen einen gemeinsamen Preis an.' : `Preis für ${SPRACHEN[sprache]}: ${v.preis ? euro(v.preis.preis) : 'nicht hinterlegt'}`);
  } catch (f) { melden(`${f.message}. Der Preis folgt später.`); }
  return neu;
}

/* ---------- Ergebnis unter der Kamera ---------- */
let letzte = [];             // Vorschläge zum letzten Treffer
let ausfuehrungenJetzt = null;   // zur Karte unter der Kamera
let aktuell = null;          // Schlüssel der zuletzt gespeicherten Karte
function leer(t) { aktuell = null; $('#ergebnis').innerHTML = `<p class="leer">${esc(t)}</p>`; }

/** Karte auf vereinfachtem Chinesisch speichern; k ist die bekannte Ausgabe mit demselben Bild */
async function cnUebernehmen(k) {
  const a = await cnFragen(k);
  if (!a) { leer('Nichts gespeichert. Nächste Karte in den Rahmen halten.'); return; }
  await uebernehmen(k, a); if (blatt.open) blatt.close();
}
async function uebernehmen(k, zusatz = {}) {
  merken('zuletzt', k.asien ? 'asien' : 'west');
  const e = Object.assign(neuerEintrag(k), zusatz); e.key = speicher.schluessel(e);
  try {
    let v = null;
    fundZeigen(e, 'Preis wird geladen …');
    try {
      const { ausfuehrungen: l } = await karteLaden(k.id);
      v = e.fremd ? null : l;
      Object.assign(e, { variante: l[0].id, varianteName: l[0].name, preis: preisFuer(e, l[0]), geprueft: Date.now() });
      e.key = speicher.schluessel(e);
    } catch (f) { melden(`${f.message}. Karte ist trotzdem gespeichert.`); }
    const g = await ablegen(e);
    speicher.dauerhaft();
    aktuell = g.key;
    fundZeigen(g, null, v);
  } catch (f) { leer('Speichern fehlgeschlagen: ' + f.message); }
}
const wertVon = (e) => e.preis?.preis ?? e.eigen ?? null;
function preisText(e) { const w = wertVon(e); return w != null ? euro(w) : e.geprueft ? 'kein Preis' : 'Preis folgt'; }
function fundZeigen(e, warten, liste) {
  const s = $('#ergebnis'), viele = liste?.length > 1;
  ausfuehrungenJetzt = liste;
  s.innerHTML = `<div class="fund"><img src="${esc(bildUrl(e.bild))}" alt="">
    <div><h2>${esc(e.name)}</h2><p class="neben">${esc(e.setName)}, ${esc(e.nr)}</p>
    ${warten ? '' : `<select id="f-spr" aria-label="Sprache der Karte">${Object.entries(SPRACHEN).map(([c, n]) => `<option value="${c}"${c === e.sprache ? ' selected' : ''}>${n}</option>`).join('')}</select>`}
    <p class="preis">${warten ? '…' : esc(preisText(e))}</p>
    <p class="neben">${warten ? esc(warten) : `Gespeichert${e.menge > 1 ? `, ${e.menge}× vorhanden` : ''}${viele ? '. Welche Ausführung ist es?' : ''}`}</p></div></div>
    ${warten ? '' : `${viele ? `<div class="chips" role="group" aria-label="Ausführung">${liste.map((v) => `<button data-v="${esc(v.id)}" aria-pressed="${v.id === e.variante}">${esc(v.name)}<b>${esc(preisFuer(e, v) ? euro(v.preis.preis) : 'kein Preis')}</b></button>`).join('')}</div>` : ''}
    <div class="zeile"><button id="f-weg">Entfernen</button><button id="f-plus" aria-label="Noch eine davon">+ 1</button>${letzte.length > 1 ? '<button id="f-andere">Andere Karte</button>' : ''}<button id="f-mehr">Details</button></div>`}`;
  if (warten) return;
  $('#f-weg').onclick = async () => { await mengeAendern(aktuell, -1); leer('Entfernt. Nächste Karte in den Rahmen halten.'); };
  $('#f-plus').onclick = async () => { const g = await mengeAendern(aktuell, 1); if (g) fundZeigen(g, null, liste); };
  $('#f-mehr').onclick = () => detail(aktuell);
  if ($('#f-andere')) $('#f-andere').onclick = async () => { await mengeAendern(aktuell, -1); auswahlZeigen(letzte, 'Welche Karte ist es?'); };
  $('#f-spr').onchange = async (ev) => {
    const key = aktuell, sprache = ev.target.value, e0 = sammlung.get(key); if (!e0) return;
    ev.target.disabled = true;
    const a = await fuerSprache(e0, sprache), jetzt = sammlung.get(key);
    if (!a || !jetzt) { if (blatt.open) blatt.close(); if (jetzt && aktuell === key) fundZeigen(jetzt, null, liste); return; }
    spracheMerken(sprache);
    // nur das eben gescannte Exemplar umstellen, nicht schon vorhandene
    const n = { ...jetzt, ...a, verkauf: 0, vpreis: null }; n.key = speicher.schluessel(n);
    await mengeAendern(key, -1);
    const g = await ablegen(n);
    const l = await karteLaden(g.id).then((x) => x.ausfuehrungen, () => null);
    if (aktuell === key) { aktuell = g.key; fundZeigen(g, null, l); }
    if (blatt.open) blatt.close();
  };
  if (viele) $('#ergebnis .chips').onclick = async (ev) => {
    const b = ev.target.closest('button'); if (!b || b.dataset.v === sammlung.get(aktuell)?.variante) return;
    // nur das eben gescannte Exemplar umstellen, nicht schon vorhandene
    const v = liste.find((a) => a.id === b.dataset.v), e0 = sammlung.get(aktuell); if (!e0) return;
    await mengeAendern(aktuell, -1);
    const n = { ...e0, variante: v.id, varianteName: v.name, preis: preisFuer(e0, v), eigen: null, geprueft: Date.now(), verkauf: 0, vpreis: null };
    n.key = speicher.schluessel(n);
    const g = await ablegen(n); aktuell = g.key; fundZeigen(g, null, liste);
  };
}
function auswahlZeigen(liste, titel, cn) {
  aktuell = null;
  $('#ergebnis').innerHTML = `<div class="titel"><p>${esc(titel)}</p><button id="w-zu">Abbrechen</button></div><div class="wahl">${liste.map((k) => `<button data-i="${k.i}"><img src="${esc(bildUrl(k.bild))}" alt=""><b>${esc(nummer(k))}</b><span class="neben">${k.asien ? (k.ja ? 'JP ' : 'ZH ') + esc(k.set) : esc(k.setName)}</span>${esc(k.name)}</button>`).join('')}${cn ? `<button data-i="cn"><img src="${esc(bildUrl(cn.bild))}" alt=""><b>Chinesisch</b><span class="neben">vereinfacht, Kürzel endet auf C</span></button>` : ''}</div>`;
  $('#w-zu').onclick = () => { for (const x of liste) x.merkmale.forEach((v) => gesperrt.add(v)); unsicher = 0; leer('Nichts gespeichert. Nächste Karte in den Rahmen halten.'); };
  $('#ergebnis .wahl').onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    letzte = liste; for (const x of liste) x.merkmale.forEach((v) => gesperrt.add(v));
    if (b.dataset.i === 'cn') cnUebernehmen(cn); else uebernehmen(karte(+b.dataset.i));
  };
}

/* ---------- Kamera ---------- */
const video = $('#video'), leinwand = document.createElement('canvas');
const lk = leinwand.getContext('2d', { willReadFrequently: true });
const RB = 220, RH = RB * 88 / 63, LUFT = 0.18;
let fotoLaeuft = false;      // solange ruht die Live-Erkennung
let rahmen = null, reihe = 0, strom = null, aktiv = false, verdacht = null, gesperrt = new Set(), ohne = 0, unsicher = 0;

function rahmenSetzen() {
  const s = $('#sucher').getBoundingClientRect();
  if (!s.width) return;
  const oben = 84 + (parseFloat(getComputedStyle($('#sucher')).paddingTop) || 0), unten = 66, hoch = s.height - oben - unten;
  const b = Math.min(s.width * 0.74, hoch * 63 / 88 * 0.97), h = b * 88 / 63;
  rahmen = { x: (s.width - b) / 2, y: oben + (hoch - h) / 2, b, h, W: s.width, H: s.height };
  Object.assign($('#rahmen').style, { left: rahmen.x + 'px', top: rahmen.y + 'px', width: b + 'px', height: h + 'px' });
}
new ResizeObserver(rahmenSetzen).observe($('#sucher'));

function aufnehmen() {
  const w = video.videoWidth, h = video.videoHeight;
  const m = Math.max(rahmen.W / w, rahmen.H / h);          // wie object-fit: cover
  const vx = (rahmen.x - (rahmen.W - w * m) / 2) / m, vy = (rahmen.y - (rahmen.H - h * m) / 2) / m;
  return ausschnitt(video, vx, vy, rahmen.b / m);
}
function ausschnitt(quelle, x, y, b) {
  const f = RB / b, l = RB * LUFT;
  leinwand.width = Math.round(RB + 2 * l); leinwand.height = Math.round(RH + 2 * l);
  lk.imageSmoothingQuality = 'high';
  lk.fillStyle = '#808080'; lk.fillRect(0, 0, leinwand.width, leinwand.height);
  lk.setTransform(f, 0, 0, f, l - x * f, l - y * f);
  lk.drawImage(quelle, 0, 0);
  lk.setTransform(1, 0, 0, 1, 0, 0);
  const d = lk.getImageData(0, 0, leinwand.width, leinwand.height);
  return fragen({ art: 'erkennen', maske: modus, bild: { data: d.data, width: d.width, height: d.height }, rahmen: { x: l, y: l, b: RB, h: RH } }, [d.data.buffer]);
}
/** Aus Bildtreffern Karten machen: Sprache entscheiden, Auflagen mit gleichem Motiv sammeln */
function bewerten(treffer) {
  const top = treffer[0], fremd = treffer.find((e) => !e.gleich), abstand = fremd ? top.s - fremd.s : 1;
  const gleiche = treffer.filter((e) => e.gleich);
  let passt = MODI[modus];
  if (modus === 'auto') {
    // Übersetzungen unterscheiden sich nur in Schrift und Aufteilung, das reicht meist knapp
    const s = (a) => Math.max(-1, ...gleiche.filter((e) => istAsien[e.i] === a).map((e) => e.s));
    const a = s(true), w = s(false), asien = Math.abs(a - w) < 0.008 ? gemerkt('zuletzt') === 'asien' : a > w;
    passt = (k) => k.asien === asien;
  }
  const karten = new Map();
  for (const e of gleiche) for (const k of anVektor[e.i]) {
    // Ohne eigenes Bild ist nur das Motiv bekannt, nicht die Auflage
    const fremdbild = k.geliehen;
    if (passt(k) && (fremdbild || top.s - e.s < 0.1)) karten.set(k.id, { ...k, s: Math.max(e.s, karten.get(k.id)?.s ?? 0), fremdbild });
  }
  const l = [...karten.values()].sort((x, y) => x.fremdbild - y.fremdbild || y.s - x.s), erste = l.find((k) => !k.fremdbild);
  return {
    s: top.s, abstand, gleiche,
    // Ein Treffer mit eigenem Bild geht vor; der Rest steht unter „Andere Karte“
    auflagen: erste ? l.filter((k) => !k.fremdbild && erste.s - k.s < 0.05) : l,
    vorschlaege: [...new Map([...l, ...treffer.flatMap((e) => anVektor[e.i].filter(MODI[modus]))].map((k) => [k.id, k])).values()].slice(0, 12),
    sicher: top.s >= SICHER && abstand >= ABSTAND, ruhig: top.s >= RUHIG && abstand >= RUHIG_ABSTAND,
  };
}

async function schleife() {
  while (aktiv) {
    const start = performance.now();
    if (bereit && !fotoLaeuft && rahmen && video.videoWidth && !document.hidden && !$('#scannen').hidden && !$('#blatt').open) {
      try { await bildPruefen((await aufnehmen()).treffer); } catch (e) { hinweis(e.message); }
    }
    await new Promise((r) => setTimeout(r, Math.max(120, 330 - (performance.now() - start))));
  }
}
async function bildPruefen(treffer) {
  if (!aktiv || fotoLaeuft || $('#scannen').hidden) return;
  const e = bewerten(treffer), bekannt = treffer.some((t) => t.gleich && gesperrt.has(t.i));
  $('#rahmen').classList.toggle('treffer', e.sicher || (bekannt && e.ruhig));
  if ((e.sicher || e.ruhig) && bekannt) { ohne = 0; hinweis('Erfasst. Nächste Karte in den Rahmen halten'); return; }
  const gleich = verdacht !== null && treffer.some((t) => t.gleich && t.i === verdacht);
  if (!e.sicher && !e.ruhig) {
    verdacht = null; reihe = 0;
    if (++ohne === 3) gesperrt = new Set();
    // Karte liegt offenbar ruhig da, bleibt aber unklar: Vorschläge anbieten
    unsicher = e.s > 0.5 && e.abstand > 0.03 && ohne > 2 ? unsicher + 1 : 0;
    hinweis(unsicher > 3 ? 'Karte leicht kippen, damit nichts spiegelt' : 'Karte in den Rahmen halten');
    if (unsicher === 7) auswahlZeigen(e.vorschlaege, 'Nicht ganz sicher. Ist es eine davon?', modus === 'zh' ? anVektor[treffer[0].i][0] : null);
    return;
  }
  ohne = 0; unsicher = 0;
  // Klare Treffer zweimal, schwächere viermal hintereinander sehen
  reihe = (gleich ? reihe : 0) + (e.sicher ? 2 : 1); verdacht = treffer[0].i;
  if (reihe < 4) { hinweis('Kurz stillhalten …'); return; }
  verdacht = null; reihe = 0;
  await annehmen(e, treffer);
}
/** Kartenbild als Bildpunkte; Ergebnis wird für die Sitzung behalten */
const vorlagen = new Map();
function vorlage(pfad) {
  if (!pfad || pfad.startsWith('eigen/')) return Promise.reject(new Error('kein Bild'));
  if (!vorlagen.has(pfad)) {
    const p = (async () => {
      const a = await fetch(bildUrl(pfad), { signal: AbortSignal.timeout?.(6000) });
      if (!a.ok) throw new Error('kein Bild');
      const b = await createImageBitmap(await a.blob()), c = document.createElement('canvas');
      c.width = b.width; c.height = b.height;
      const k = c.getContext('2d', { willReadFrequently: true }); k.fillStyle = '#888'; k.fillRect(0, 0, c.width, c.height); k.drawImage(b, 0, 0);
      const d = k.getImageData(0, 0, c.width, c.height);
      return { data: d.data, width: d.width, height: d.height };
    })();
    vorlagen.set(pfad, p); p.catch(() => vorlagen.delete(pfad));
    if (vorlagen.size > 60) vorlagen.delete(vorlagen.keys().next().value);
  }
  return vorlagen.get(pfad);
}
/**
 * Schrift und Aufteilung mit den echten Kartenbildern vergleichen. Das entscheidet
 * zwischen Japanisch, Deutsch und Englisch und zwischen Nachdrucken. Ohne Netz
 * bleibt es beim groben Ergebnis.
 */
async function verfeinern(e) {
  const proben = [], gesehen = new Set();
  for (const t of e.gleiche) for (const k of anVektor[t.i]) {
    if (!MODI[modus](k) || k.geliehen) continue;
    for (const pfad of new Set([quellen[t.i], k.bild])) {
      if (proben.length === 14 || gesehen.has(k.id + pfad)) continue;
      gesehen.add(k.id + pfad); proben.push({ k, pfad });
    }
  }
  if (!proben.length) return e;
  const bilder = await Promise.all(proben.map((p) => vorlage(p.pfad).catch(() => null)));
  const da = proben.filter((_, i) => bilder[i]), geladen = new Set(da.map((p) => p.k.id));
  if (proben.some((p) => !geladen.has(p.k.id))) return e;       // sonst fehlte ein Kandidat im Vergleich
  const { werte, namen } = await fragen({ art: 'fein', vorlagen: bilder.filter(Boolean) });
  const karten = new Map();
  da.forEach((p, i) => {
    const x = karten.get(p.k.id) ?? { ...p.k, f: 0, je: {} };
    x.je[p.pfad.slice(0, 2)] = werte[i]; x.f = Math.max(x.f, werte[i]); karten.set(p.k.id, x);
  });
  const l = [...karten.values()].sort((a, b) => b.f - a.f);
  if (l[0].f < 0.45) return { ...e, name: Math.max(...namen) };
  const auflagen = l.filter((k) => l[0].f - k.f < 0.06);
  for (const k of auflagen) if (!k.asien && k.je.de && k.je.en && Math.abs(k.je.de - k.je.en) > 0.05) k.sprache = k.je.de > k.je.en ? 'de' : 'en';
  return { ...e, name: Math.max(...namen), auflagen, vorschlaege: [...new Map([...l, ...e.vorschlaege].map((k) => [k.id, k])).values()].slice(0, 12) };
}
// Jubiläumskarten zeigen das Bild des Originals. Die zum 25. tragen ein gelbes
// Pikachu-Logo; wie die Karten zum 30. aussehen, ist nicht geprüft, dort wird gefragt.
const JAHRE_25 = new Set(['cel25cc', '2021swsh']), JAHRE_30 = new Set(['30th-c']);
async function jubilaeumPruefen(e) {
  const l = [...new Map(e.gleiche.flatMap((t) => anVektor[t.i].filter((k) => k.geliehen && MODI[modus](k)).map((k) => [k.id, { ...k, t: t.i }]))).values()];
  const k25 = l.filter((k) => JAHRE_25.has(k.set)), k30 = l.filter((k) => JAHRE_30.has(k.set));
  // Nur wenn das Original westlich ist; japanische Karten haben eigene Jubiläumssets
  if (!(k25.length + k30.length) || e.auflagen.some((k) => k.asien)) return e;
  let wert = 0.4;                    // unklar: nachfragen
  if (k25.length) wert = await vorlage(quellen[k25[0].t]).then((original) => fragen({ art: 'logo', original })).then((a) => a.wert, () => 0.4);
  else wert = 0;
  const auflagen = wert >= 0.6 ? [...k25, ...k30] : wert <= 0.2 ? [...e.auflagen, ...k30] : [...k25, ...k30, ...e.auflagen];
  return { ...e, auflagen, jubilaeum: auflagen.length > 1, vorschlaege: [...new Map([...auflagen, ...e.auflagen, ...k25, ...k30, ...e.vorschlaege].map((k) => [k.id, k])).values()].slice(0, 12) };
}
/** Passt der Name oben zu keinem bekannten Bild, ist es eine Ausgabe in anderer Schrift */
function schriftPruefen(e) {
  const alle = [...new Map(e.gleiche.flatMap((t) => anVektor[t.i]).map((k) => [k.id, k])).values()];
  const eigen = (l) => [...l].sort((a, b) => a.geliehen - b.geliehen || a.asien - b.asien);
  if (modus === 'zh') return { ...e, schrift: true, auflagen: eigen(alle.filter(MODI.zh)), cn: eigen(alle)[0] };
  if (modus !== 'auto' || e.jubilaeum || !(e.name < FREMD)) return e;
  // Asiatische Ausgaben ohne eigenes Bild zuerst, sie konnten nicht verglichen werden
  const asiatisch = alle.filter((k) => k.asien).sort((a, b) => b.geliehen - a.geliehen).slice(0, 6);
  if (!asiatisch.length) return e;          // das Motiv gibt es nur westlich
  return { ...e, schrift: true, auflagen: [...new Map([...asiatisch, ...e.auflagen].map((k) => [k.id, k])).values()], cn: eigen(alle)[0] };
}
async function annehmen(grob, treffer) {
  gesperrt = new Set(treffer.filter((t) => t.gleich).map((t) => t.i));
  navigator.vibrate?.(40);
  const e = await verfeinern(grob).catch((f) => { console.warn('Feinvergleich', f); return grob; }).then(jubilaeumPruefen).then(schriftPruefen);
  letzte = e.vorschlaege;
  if (e.schrift) {
    if (e.auflagen.length) auswahlZeigen(e.auflagen, 'Welche Ausgabe ist es? Kürzel und Nummer stehen unten auf der Karte.', e.cn);
    else await cnUebernehmen(e.cn);
  } else if (e.auflagen.length !== 1) auswahlZeigen(e.auflagen.length ? e.auflagen : e.vorschlaege, e.jubilaeum ? 'Original oder Jubiläumskarte? Achte auf das Logo mit 25 oder 30.' : 'Gleiches Bild in mehreren Sets. Welche Nummer steht unten auf der Karte?');
  else await uebernehmen(e.auflagen[0]);
}
const hinweis = (t) => { if ($('#hinweis').textContent !== t) $('#hinweis').textContent = t; };

async function kameraAn() {
  $('#start').hidden = true;
  if (!navigator.mediaDevices?.getUserMedia) { hinweis('Dieser Browser gibt die Kamera nicht frei. „Foto wählen“ geht trotzdem.'); return; }
  try {
    strom = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if ($('#scannen').hidden) { kameraAus(); return; }          // inzwischen verlassen
    video.srcObject = strom; await video.play();
    const spur = strom.getVideoTracks()[0];
    spur.onended = () => kameraAus();
    $('#licht').hidden = !spur.getCapabilities?.().torch;
    $('#licht').setAttribute('aria-pressed', 'false');
    $('#stopp').hidden = false;
    if (!aktiv) { aktiv = true; schleife(); }
    hinweis(bereit ? 'Karte in den Rahmen halten' : 'Lade Kartendaten …');
  } catch (e) {
    $('#start').hidden = false;
    hinweis(e.name === 'NotAllowedError' ? 'Bitte den Kamerazugriff erlauben' : 'Kamera nicht verfügbar. „Foto wählen“ geht trotzdem.');
  }
}
function kameraAus() {
  aktiv = false; strom?.getTracks().forEach((s) => s.stop()); strom = null; video.srcObject = null;
  $('#start').hidden = false; $('#licht').hidden = true; $('#stopp').hidden = true;
  $('#rahmen').classList.remove('treffer'); verdacht = null; reihe = 0; unsicher = 0;
}
$('#modus').value = modus;
$('#modus').onchange = (ev) => { modus = ev.target.value; merken('modus', modus); verdacht = null; reihe = 0; gesperrt = new Set(); };
$('#start').onclick = kameraAn;
$('#stopp').onclick = () => $('nav [data-ziel=sammlung]').click();   // beendet die Kamera und verlässt den Scanner
$('#licht').onclick = async () => {
  const an = $('#licht').getAttribute('aria-pressed') !== 'true';
  try { await strom.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: an }] }); $('#licht').setAttribute('aria-pressed', an); } catch { melden('Licht lässt sich nicht schalten'); }
};
$('#foto').onchange = async (ev) => {
  const d = ev.target.files[0]; ev.target.value = ''; if (!d) return;
  if (!bereit) { melden('Kartendaten laden noch, gleich noch einmal versuchen'); return; }
  const url = URL.createObjectURL(d);
  fotoLaeuft = true;
  try {
    const b = new Image(); b.src = url; await b.decode();
    leer('Karte im Foto wird gesucht …');
    const f = Math.min(1, 700 / Math.max(b.naturalWidth, b.naturalHeight));
    leinwand.width = Math.round(b.naturalWidth * f); leinwand.height = Math.round(b.naturalHeight * f);
    lk.imageSmoothingQuality = 'high'; lk.drawImage(b, 0, 0, leinwand.width, leinwand.height);
    const p = lk.getImageData(0, 0, leinwand.width, leinwand.height);
    const { treffer } = await fragen({ art: 'erkennen', maske: modus, bild: { data: p.data, width: p.width, height: p.height } }, [p.data.buffer]);
    const e = bewerten(treffer);
    if (e.sicher || e.ruhig) await annehmen(e, treffer); else auswahlZeigen(e.vorschlaege, 'Nicht ganz sicher. Ist es eine davon?', modus === 'zh' ? anVektor[treffer[0].i][0] : null);
  } catch { melden('Das Foto konnte nicht gelesen werden'); } finally { URL.revokeObjectURL(url); fotoLaeuft = false; }
};

/* ---------- Blatt (Details, Suche, Sichern) ---------- */
const blatt = $('#blatt');
let blattNr = 0;             // erkennt, ob inzwischen etwas anderes im Blatt steht
function blattZeigen(html) {
  blattNr++;
  $('#blattinhalt').innerHTML = html;
  $('#blattinhalt [data-zu]').onclick = () => blatt.close();
  if (!blatt.open) blatt.showModal();
}
blatt.onclick = (e) => { if (e.target === blatt) blatt.close(); };
blatt.onclose = () => {
  if (!$('#sammlung').hidden) sammlungZeigen();
  else if (!$('#finanzen').hidden) buch.zeigen();
  else if (aktuell && !sammlung.has(aktuell)) leer('Karte in den Rahmen halten.');
  else if (aktuell) fundZeigen(sammlung.get(aktuell), null, ausfuehrungenJetzt);
};
const kopf = (t, u = '') => `<div class="kopf"><div><h2>${t}</h2>${u}</div><button data-zu>Fertig</button></div>`;

const englisch = (e) => (e.asien ? e.name : e.en || e.name);
async function detail(key, liste) {
  const e = sammlung.get(key); if (!e) { blatt.close(); return; }
  const opt = (o, w) => Object.entries(o).map(([k, n]) => `<option value="${esc(k)}"${k === w ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const p = e.preis, varianten = liste ? Object.fromEntries(liste.map((v) => [v.id, v.name])) : { [e.variante]: e.varianteName || 'Wird geladen …' };
  blattZeigen(`${kopf(esc(e.name), `<p class="neben">${esc(e.setName)}, ${esc(e.nr)}</p>`)}
    <img class="gross" src="${esc(bildUrl(e.bild, 'high'))}" alt="${esc(e.name)}">
    <p class="preis">${esc(preisText(e))}</p>
    ${passtNicht(e) ? `<p class="neben">Dieser Preis gehört zur ${e.asien ? 'asiatischen' : 'westlichen'} Ausgabe.</p><div class="zeile"><button id="d-passt" class="haupt">Preis für ${esc(SPRACHEN[e.sprache])} holen</button></div>` : ''}
    <div class="felder">
      <label>Ausführung<select id="d-var">${opt(varianten, e.variante)}</select></label>
      <label>Sprache<select id="d-spr">${opt(SPRACHEN, e.sprache)}</select></label>
      <label>Zustand<select id="d-zus">${opt(ZUSTAENDE, e.zustand)}</select></label>
      <div><span class="neben">Anzahl</span><div class="menge"><button id="d-minus" aria-label="Eine weniger">−</button><output>${e.menge}</output><button id="d-plus" aria-label="Eine mehr">+</button></div></div>
    </div>
    ${p ? `<table class="werte"><tr><td>Trend</td><td>${euro(p.trend)}</td></tr><tr><td>Ab</td><td>${euro(p.ab)}</td></tr><tr><td>Schnitt 7 Tage</td><td>${euro(p.t7)}</td></tr><tr><td>Schnitt 30 Tage</td><td>${euro(p.t30)}</td></tr></table>
    <p class="neben">Cardmarket, Stand ${esc(new Date(p.stand).toLocaleDateString('de-DE'))}. Der Preis gilt über alle Sprachen und Zustände hinweg${p.gemischt ? ' und fasst hier mehrere Auflagen zusammen, zum Beispiel 1. Edition und Unlimited' : ''}.</p>` : ''}
    ${p ? '' : `<label class="eigen neben">Kein Cardmarket-Preis hinterlegt. Eigener Preis in Euro<input id="d-eigen" inputmode="decimal" value="${e.eigen != null ? esc(e.eigen.toFixed(2).replace('.', ',')) : ''}" placeholder="z. B. 12,50"></label>`}
    <div class="zeile">${p?.produkt ? `<a class="knopf" target="_blank" rel="noopener" href="https://www.cardmarket.com/de/Pokemon/Products?idProduct=${+p.produkt}">Bei Cardmarket ansehen</a>` : `<a class="knopf" target="_blank" rel="noopener" href="https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=${encodeURIComponent(`${englisch(e)} ${e.nr.split('/')[0]}`)}">Bei Cardmarket suchen</a>`}
    <button id="d-kauf">Einkauf eintragen</button><button id="d-verk">Verkauf eintragen</button>
    <button id="d-weg" class="warn">Aus Sammlung entfernen</button></div>`);
  const aendern = async (a) => { const n = await umstellen(key, a); if (aktuell === key) aktuell = n.key; detail(n.key, liste); };
  const wechseln = async (sprache) => {
    $('#d-spr').disabled = true;
    const a = await fuerSprache(e, sprache);
    if (!a || !sammlung.has(key)) { if (blatt.open) detail(key, liste); return; }
    spracheMerken(sprache);
    const n = await umstellen(key, a); if (aktuell === key) { aktuell = n.key; ausfuehrungenJetzt = null; }
    if (blatt.open) detail(n.key); else if (!$('#sammlung').hidden) sammlungZeigen();
  };
  $('#d-spr').onchange = (x) => wechseln(x.target.value);
  if ($('#d-passt')) $('#d-passt').onclick = () => wechseln(e.sprache);
  $('#d-zus').onchange = (x) => { merken('zustand', x.target.value); aendern({ zustand: x.target.value }); };
  $('#d-var').onchange = (x) => { const v = liste?.find((a) => a.id === x.target.value); if (v) aendern({ variante: v.id, varianteName: v.name, preis: preisFuer(e, v), geprueft: Date.now() }); };
  if ($('#d-eigen')) $('#d-eigen').onchange = (x) => {
    const w = parseFloat(x.target.value.replace(/\./g, x.target.value.includes(',') ? '' : '.').replace(',', '.'));
    aendern({ eigen: w >= 0 && w < 1e6 ? w : null });
  };
  $('#d-minus').onclick = async () => { await mengeAendern(key, -1); detail(key, liste); };
  $('#d-plus').onclick = async () => { await mengeAendern(key, 1); detail(key, liste); };
  $('#d-kauf').onclick = () => buch.formular({ art: 'einkauf' }, sammlung.get(key));
  $('#d-verk').onclick = () => buch.formular({ art: 'verkauf' }, sammlung.get(key));
  $('#d-weg').onclick = async () => {
    const weg = sammlung.get(key); await mengeAendern(key, -weg.menge); blatt.close(); melden(`${weg.name} entfernt`);
  };
  if (!liste) {
    const nr = blattNr;
    try {
      const l = (await karteLaden(e.id)).ausfuehrungen;
      if (blatt.open && blattNr === nr && !$('#d-spr').disabled && sammlung.get(key) === e) {
        const n = await preisHolen(key); if (aktuell === key) aktuell = n.key;
        if (blatt.open && blattNr === nr && !$('#d-spr').disabled) detail(n.key, l);
      }
    } catch { /* ohne Netz bleibt der gespeicherte Stand */ }
  }
}

const glatt = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
$('#handsuche').onclick = () => {
  blattZeigen(`${kopf('Karte suchen')}<div class="zeile"><input id="s-text" type="search" placeholder="Name oder Nummer, z. B. Glurak 4/102" aria-label="Name oder Nummer"></div><ul class="treffer"></ul>`);
  const f = $('#s-text'); f.focus();
  f.oninput = () => {
    const w = glatt(f.value).split(/\s+/).filter(Boolean), l = [];
    if (w.join('').length > 1) for (let i = 0; i < karten.length && l.length < 60; i++) {
      const k = karte(i), t = glatt(`${k.name} ${k.en} ${k.setName}`), n = nummer(k).toLowerCase().replace(/^0+/, '');
      if (w.every((x) => t.includes(x) || (/\d/.test(x) && (n === x.replace(/^0+/, '').replace(/\/0+/, '/') || k.nr.toLowerCase().replace(/^0+/, '') === x.replace(/^0+/, ''))))) l.push(k);
    }
    $('.treffer').innerHTML = l.map((k) => `<li><button data-i="${k.i}"><img loading="lazy" src="${esc(bildUrl(k.bild))}" alt=""><span>${esc(k.name)}<small>${k.asien ? (k.ja ? 'Japanisch, ' : 'Chinesisch, ') : ''}${esc(k.setName)}, ${esc(nummer(k))}</small></span></button></li>`).join('')
      || (f.value.length > 1 ? '<li class="neben">Nichts gefunden. Der englische Name oder nur die Nummer hilft manchmal.</li>' : '');
  };
  $('.treffer').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { const k = karte(+b.dataset.i); gesperrt = new Set(k.merkmale); letzte = []; blatt.close(); uebernehmen(k); } };
};

/* ---------- Sichern ---------- */
async function weitergeben(name, text, typ) {
  const d = new File([text], name, { type: typ });
  // Auf dem iPhone öffnet das Teilen-Menü „In Dateien sichern“
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [d] })) {
    try { await navigator.share({ files: [d] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(d); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const heute = () => new Date().toISOString().slice(0, 10);
$('#mehr').onclick = () => {
  blattZeigen(`${kopf('Sammlung sichern')}
    <p>Deine Sammlung liegt nur auf diesem Gerät. Eine Sicherung schützt sie, wenn du Browserdaten löschst oder das Handy wechselst.</p>
    <div class="zeile"><button id="m-aus" class="haupt">Sicherung speichern</button><label class="knopf">Sicherung einlesen<input id="m-ein" type="file" accept=".json,application/json" style="position:absolute;width:1px;opacity:0"></label></div>
    <div class="zeile"><button id="m-csv">Als Tabelle (CSV) ausgeben</button></div>
    <p class="neben" style="margin-top:14px">Auf dem iPhone: in Safari über „Teilen“ zum Home-Bildschirm hinzufügen. Sonst kann Safari die Sammlung nach sieben Tagen ohne Besuch löschen. Die App auf dem Home-Bildschirm hat einen eigenen Speicher, also am besten gleich dort anfangen oder die Sicherung dort einlesen.</p>`);
  $('#m-aus').onclick = () => weitergeben(`kartensammlung-${heute()}.json`, JSON.stringify({ format: 'kartensammlung', version: 1, karten: [...sammlung.values()], buchungen: [...buchungen.values()] }), 'application/json');
  $('#m-csv').onclick = () => {
    const z = (t) => { t = String(t ?? ''); return `"${(/^[=+\-@]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; };
    const n = (x) => (x == null ? '' : x.toFixed(2).replace('.', ','));
    const l = [...sammlung.values()].map((e) => [z(e.name), z(e.setName), z(e.nr), z(e.varianteName), z(SPRACHEN[e.sprache]), z(ZUSTAENDE[e.zustand]), e.menge, n(wertVon(e)), n(wertVon(e) == null ? null : wertVon(e) * e.menge)].join(';'));
    weitergeben(`kartensammlung-${heute()}.csv`, '\ufeff' + ['Name;Set;Nummer;Ausführung;Sprache;Zustand;Anzahl;Preis in Euro;Summe in Euro', ...l].join('\r\n'), 'text/csv');
  };
  $('#m-ein').onchange = async (ev) => {
    const d = ev.target.files[0]; ev.target.value = ''; if (!d) return;
    try {
      const j = JSON.parse(await d.text());
      if (j.format !== 'kartensammlung' || !Array.isArray(j.karten)) throw 0;
      const l = j.karten.filter((e) => typeof e?.id === 'string' && typeof e.name === 'string' && typeof e.bild === 'string' && Number.isInteger(e.menge) && e.menge > 0
        && (!e.preis || typeof e.preis.preis === 'number') && (e.eigen == null || typeof e.eigen === 'number') && e.variante && e.sprache && e.zustand).map((e) => ({ ...e, key: speicher.schluessel(e) }));
      // Gleiche Karten nicht doppelt zählen: die größere Anzahl gilt
      const neu = l.map((e) => { const da = sammlung.get(e.key); return da ? { ...da, menge: Math.max(da.menge, e.menge) } : e; });
      await speicher.sichernAlle(neu); neu.forEach((e) => sammlung.set(e.key, e));
      const b = (Array.isArray(j.buchungen) ? j.buchungen : []).filter((x) => gueltig(x) && !buchungen.has(x.id));
      await speicher.buchen(b); b.forEach((x) => buchungen.set(x.id, x));
      blatt.close(); melden(`${neu.length} Karten${b.length ? ` und ${b.length} Finanzeinträge` : ''} eingelesen`);
    } catch { melden('Das ist keine Sicherung aus dieser App'); }
  };
};

$('#verkaufen').onclick = () => verkaufZeigen({
  esc, blattZeigen, kopf, weitergeben, melden, merken, gemerkt, heute, sprachen: SPRACHEN, zustaende: ZUSTAENDE, sammlung: () => sammlung,
  aendern: async (key, f) => { const neu = { ...sammlung.get(key), ...f }; sammlung.set(key, neu); await speicher.sichern(neu); },
});

/* ---------- Finanzen ---------- */
let buchungen = new Map();
const buch = buchAnlegen({
  esc, blattZeigen, kopf, weitergeben, melden, merken, gemerkt, sprachen: SPRACHEN, zustaende: ZUSTAENDE, mengeAendern, ablegen,
  schliessen: () => blatt.close(), buchungen: () => buchungen,
  aendern: async (key, f) => { const neu = { ...sammlung.get(key), ...f }; sammlung.set(key, neu); await speicher.sichern(neu); },
  buchen: async (b) => { await speicher.buchen([b]); buchungen.set(b.id, b); speicher.dauerhaft(); },
  loeschen: async (id) => { await speicher.buchungLoeschen(id); buchungen.delete(id); },
});

/* ---------- Sammlungsansicht ---------- */
function sammlungZeigen() {
  const a = [...sammlung.values()], stueck = a.reduce((s, e) => s + e.menge, 0);
  $('#summe').textContent = euro(a.reduce((s, e) => s + e.menge * (wertVon(e) ?? 0), 0));
  const ohnePreis = a.filter((e) => wertVon(e) == null).length;
  $('#anzahl').textContent = stueck ? `${stueck} ${stueck === 1 ? 'Karte' : 'Karten'}${ohnePreis ? `, ${ohnePreis} ohne Preis` : ''}` : 'Noch keine Karten';
  $('#auffrischen').hidden = !a.length;
  const st = a.map((e) => e.preis?.stand).filter(Boolean).sort().pop();
  $('#stand').textContent = st ? `Cardmarket-Trendpreise vom ${new Date(st).toLocaleDateString('de-DE')}` : '';
  const w = glatt($('#filtertext').value), wert = (e) => wertVon(e) ?? -1;
  const ord = {
    neu: (x, y) => y.neu - x.neu, wert: (x, y) => wert(y) - wert(x), name: (x, y) => x.name.localeCompare(y.name, 'de'),
    set: (x, y) => x.setName.localeCompare(y.setName, 'de') || x.nr.localeCompare(y.nr, 'de', { numeric: true }),
  }[$('#sortierung').value];
  const l = a.filter((e) => glatt(`${e.name} ${e.en} ${e.setName} ${e.nr}`).includes(w)).sort(ord);
  $('#liste').innerHTML = l.map((e) => `<li><button data-key="${esc(e.key)}"><img loading="lazy" src="${esc(bildUrl(e.bild))}" alt="">${e.menge > 1 ? `<em>${e.menge}×</em>` : ''}<b>${esc(preisText(e))}</b><span>${esc(e.name)}</span><span>${esc(e.setName)}, ${esc(e.nr)}</span></button></li>`).join('')
    || `<li class="leer">${a.length ? 'Keine Karte passt zur Suche.' : 'Scanne deine erste Karte, sie erscheint dann hier.'}</li>`;
}
$('#liste').onclick = (e) => { const b = e.target.closest('button'); if (b) detail(b.dataset.key); };
$('#filtertext').oninput = sammlungZeigen;
$('#sortierung').onchange = sammlungZeigen;
$('#auffrischen').onclick = () => preiseAuffrischen(true);

$('nav').onclick = (e) => {
  const z = e.target.dataset.ziel; if (!z) return;
  for (const b of document.querySelectorAll('nav button')) b.toggleAttribute('aria-current', b.dataset.ziel === z);
  $('#scannen').hidden = z !== 'scannen'; $('#sammlung').hidden = z !== 'sammlung'; $('#finanzen').hidden = z !== 'finanzen';
  if (z === 'sammlung') { kameraAus(); sammlungZeigen(); preiseAuffrischen(); } else if (z === 'finanzen') { kameraAus(); buch.zeigen(); } else { rahmenSetzen(); kameraAn(); }
};

/* ---------- Start ---------- */
leer('Karte in den Rahmen halten. Sie wird von selbst erkannt und gespeichert.');
$('#start').hidden = false;
speicher.alle().then((l) => { sammlung = new Map(l.map((e) => [e.key, e])); if (!$('#sammlung').hidden) sammlungZeigen(); },
  () => melden('Speichern ist in diesem Browser gesperrt, zum Beispiel im privaten Modus.'));
speicher.buchungen().then((l) => { buchungen = new Map(l.map((b) => [b.id, b])); if (!$('#finanzen').hidden) buch.zeigen(); }, () => {});
datenLaden().then(() => hinweis(aktiv ? 'Karte in den Rahmen halten' : 'Bereit'), (e) => hinweis(e.message));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
// Beim Zurückkehren aus dem Hintergrund ist die Kamera auf dem iPhone oft beendet
document.addEventListener('visibilitychange', () => { if (!document.hidden && aktiv && strom?.getVideoTracks()[0]?.readyState === 'ended') { kameraAus(); kameraAn(); } });
