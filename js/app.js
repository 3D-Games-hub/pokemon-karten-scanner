import { euro, karteLaden } from './preise.js';
import * as speicher from './speicher.js';
import { stueck } from './verkauf.js';
import { verkaufZeigen } from './verkaufsblatt.js';
import { gueltig } from './buch.js';
import { buchAnlegen } from './buchblatt.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SPRACHEN = { de: 'Deutsch', en: 'Englisch', fr: 'Französisch', it: 'Italienisch', es: 'Spanisch', pt: 'Portugiesisch' };
const ZUSTAENDE = { MT: 'Mint', NM: 'Near Mint', EX: 'Excellent', GD: 'Good', LP: 'Light Played', PL: 'Played', PO: 'Poor' };
// Ab hier gilt eine Erkennung als sicher (ermittelt mit test/erkennung.mjs)
const SICHER = 0.78, ABSTAND = 0.07;

const merken = (k, v) => { try { localStorage.setItem('karten-' + k, v); } catch { /* privat */ } };
const gemerkt = (k, sonst) => { try { return localStorage.getItem('karten-' + k) ?? sonst; } catch { return sonst; } };
function melden(t) {
  $('#meldung').textContent = t; $('#meldung').hidden = false;
  clearTimeout(melden.z); melden.z = setTimeout(() => { $('#meldung').hidden = true; }, 3200);
}

/* ---------- Kartendaten ---------- */
let karten = [], sets = {}, bereit = false;
const karte = (i) => {
  const [id, set, nr, name, en, bild] = karten[i];
  return { i, id, set, nr, name, en: en || '', bild, setName: sets[set]?.[0] ?? set, von: sets[set]?.[1] };
};
const bildUrl = (b, q = 'low') => (!b ? 'icons/ohne-bild.svg' : `https://assets.tcgdex.net/${b}/${q}.webp`);
const nummer = (k) => (k.von && /^\d+$/.test(k.nr) ? `${k.nr}/${k.von}` : k.nr);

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
  ({ karten, sets } = d);
  await fragen({ art: 'laden', url: new URL(`daten/merkmale.bin?v=${d.stand}`, document.baseURI).href, anzahl: d.mitBild, version: d.version });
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
  return umstellen(key, v ? { variante: v.id, varianteName: v.name, preis: v.preis, geprueft: Date.now() } : { geprueft: Date.now() });
}
let aktualisiert = false;
async function preiseAuffrischen() {
  if (aktualisiert) return;
  const faellig = [...sammlung.values()].filter((e) => !(Date.now() - e.geprueft < 20 * 36e5)).map((e) => e.key);
  if (!faellig.length) return;
  aktualisiert = true;
  let fertig = 0, fehl = 0;
  const arbeiter = async () => {
    while (faellig.length) {
      const key = faellig.pop();
      try { await preisHolen(key); fertig++; } catch { fehl++; }
      $('#stand').textContent = `Preise werden aktualisiert … noch ${faellig.length}`;
    }
  };
  await Promise.all([1, 2, 3, 4, 5].map(arbeiter));
  aktualisiert = false;
  sammlungZeigen();
  if (fehl) melden(`${fehl} Preise nicht erreichbar, letzter Stand bleibt`);
}

const neuerEintrag = (k) => {
  const e = { id: k.id, set: k.set, setName: k.setName, nr: nummer(k), name: k.name, en: k.en, bild: k.bild, variante: '?', varianteName: '', sprache: gemerkt('sprache', 'de'), zustand: gemerkt('zustand', 'NM'), preis: null, geprueft: 0 };
  e.key = speicher.schluessel(e);
  return e;
};

/* ---------- Ergebnis unter der Kamera ---------- */
let aktuell = null;          // Schlüssel der zuletzt gespeicherten Karte
function leer(t) { aktuell = null; $('#ergebnis').innerHTML = `<p class="leer">${esc(t)}</p>`; }

async function uebernehmen(k) {
  const e = neuerEintrag(k);
  try {
    let v = null;
    fundZeigen(e, 'Preis wird geladen …');
    try {
      const { ausfuehrungen: l } = await karteLaden(k.id);
      v = l;
      Object.assign(e, { variante: l[0].id, varianteName: l[0].name, preis: l[0].preis, geprueft: Date.now() });
      e.key = speicher.schluessel(e);
    } catch (f) { melden(`${f.message}. Karte ist trotzdem gespeichert.`); }
    const g = await ablegen(e);
    speicher.dauerhaft();
    aktuell = g.key;
    fundZeigen(g, null, v);
  } catch (f) { leer('Speichern fehlgeschlagen: ' + f.message); }
}
function preisText(e) { return e.preis ? euro(e.preis.preis) : e.geprueft ? 'kein Preis' : 'Preis folgt'; }
function fundZeigen(e, warten, liste) {
  const s = $('#ergebnis');
  s.innerHTML = `<div class="fund"><img src="${esc(bildUrl(e.bild))}" alt="">
    <div><h2>${esc(e.name)}</h2><p class="neben">${esc(e.setName)}, ${esc(e.nr)}</p>
    <p class="preis">${warten ? '…' : esc(preisText(e))}</p>
    <p class="neben">${warten ? esc(warten) : `Gespeichert${e.menge > 1 ? `, ${e.menge}× vorhanden` : ''}`}</p></div></div>
    ${warten ? '' : `<div class="zeile">${liste?.length > 1 ? `<select id="f-var" aria-label="Ausführung">${liste.map((v) => `<option value="${esc(v.id)}"${v.id === e.variante ? ' selected' : ''}>${esc(v.name)} (${esc(v.preis ? euro(v.preis.preis) : 'kein Preis')})</option>`).join('')}</select>` : ''}
    <button id="f-weg">Entfernen</button><button id="f-plus">Noch eine</button><button id="f-mehr">Details</button></div>`}`;
  if (warten) return;
  $('#f-weg').onclick = async () => { await mengeAendern(aktuell, -1); leer('Entfernt. Nächste Karte in den Rahmen halten.'); };
  $('#f-plus').onclick = async () => { const g = await mengeAendern(aktuell, 1); if (g) fundZeigen(g, null, liste); };
  $('#f-mehr').onclick = () => detail(aktuell);
  if ($('#f-var')) $('#f-var').onchange = async (ev) => {
    // nur das eben gescannte Exemplar umstellen, nicht schon vorhandene
    const v = liste.find((a) => a.id === ev.target.value), e0 = sammlung.get(aktuell);
    await mengeAendern(aktuell, -1);
    const n = { ...e0, variante: v.id, varianteName: v.name, preis: v.preis, geprueft: Date.now(), verkauf: 0, vpreis: null };
    n.key = speicher.schluessel(n);
    const g = await ablegen(n); aktuell = g.key; fundZeigen(g, null, liste);
  };
}
function auswahlZeigen(liste, titel) {
  aktuell = null;
  $('#ergebnis').innerHTML = `<p>${esc(titel)}</p><div class="wahl">${liste.map((k) => `<button data-i="${k.i}"><img src="${esc(bildUrl(k.bild))}" alt="">${esc(k.name)}<span class="neben">${esc(k.setName)} ${esc(nummer(k))}</span></button>`).join('')}</div>`;
  $('#ergebnis .wahl').onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const k = karte(+b.dataset.i); gesperrt = new Set(liste.map((x) => x.id)); uebernehmen(k);
  };
}

/* ---------- Kamera ---------- */
const video = $('#video'), leinwand = document.createElement('canvas');
const lk = leinwand.getContext('2d', { willReadFrequently: true });
const RB = 220, RH = RB * 88 / 63, LUFT = 0.18;
let rahmen = null, strom = null, aktiv = false, verdacht = null, gesperrt = new Set(), ohne = 0, unsicher = 0;

function rahmenSetzen() {
  const s = $('#sucher').getBoundingClientRect();
  if (!s.width) return;
  const oben = 44, unten = 66, hoch = s.height - oben - unten;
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
  return fragen({ art: 'erkennen', bild: { data: d.data, width: d.width, height: d.height }, rahmen: { x: l, y: l, b: RB, h: RH } }, [d.data.buffer]);
}
function bewerten(treffer) {
  const t = treffer.map((e) => ({ ...karte(e.i), s: e.s, gleich: e.gleich }));
  const fremd = t.find((e) => !e.gleich);
  const sicher = t[0].s >= SICHER && (!fremd || t[0].s - fremd.s >= ABSTAND);
  const auflagen = t.filter((e) => e.gleich && t[0].s - e.s < 0.06);
  return { t, sicher, auflagen };
}

async function schleife() {
  while (aktiv) {
    const start = performance.now();
    if (bereit && rahmen && video.videoWidth && !document.hidden && !$('#scannen').hidden && !$('#blatt').open) {
      try { bildPruefen((await aufnehmen()).treffer); } catch (e) { hinweis(e.message); }
    }
    await new Promise((r) => setTimeout(r, Math.max(120, 330 - (performance.now() - start))));
  }
}
function bildPruefen(treffer) {
  if (!aktiv || $('#scannen').hidden) return;
  const { t, sicher, auflagen } = bewerten(treffer), id = t[0].id;
  $('#rahmen').classList.toggle('treffer', sicher);
  if (sicher && gesperrt.has(id)) { ohne = 0; hinweis('Erfasst. Nächste Karte in den Rahmen halten'); return; }
  if (!sicher) {
    verdacht = null;
    if (++ohne === 3) gesperrt = new Set();
    // Karte liegt offenbar ruhig da, bleibt aber unklar: Vorschläge anbieten
    unsicher = t[0].s > 0.66 && ohne > 2 ? unsicher + 1 : 0;
    hinweis(unsicher > 3 ? 'Näher heran, Spiegelungen vermeiden' : 'Karte in den Rahmen halten');
    if (unsicher === 7) auswahlZeigen(t.slice(0, 8), 'Nicht ganz sicher. Ist es eine davon?');
    return;
  }
  ohne = 0; unsicher = 0;
  if (verdacht !== id) { verdacht = id; return; }          // zweimal hintereinander gleich
  verdacht = null;
  annehmen(t, auflagen);
}
function annehmen(t, auflagen) {
  gesperrt = new Set(t.filter((e) => e.gleich).map((e) => e.id));
  navigator.vibrate?.(40);
  if (auflagen.length > 1) auswahlZeigen(auflagen, 'Gleiches Bild in mehreren Sets. Welche Nummer steht unten auf der Karte?');
  else uebernehmen(t[0]);
}
const hinweis = (t) => { if ($('#hinweis').textContent !== t) $('#hinweis').textContent = t; };

async function kameraAn() {
  $('#start').hidden = true;
  if (!navigator.mediaDevices?.getUserMedia) { hinweis('Dieser Browser gibt die Kamera nicht frei. „Foto wählen“ geht trotzdem.'); return; }
  try {
    strom = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
    video.srcObject = strom; await video.play();
    const spur = strom.getVideoTracks()[0];
    spur.onended = () => kameraAus();
    $('#licht').hidden = !spur.getCapabilities?.().torch;
    $('#licht').setAttribute('aria-pressed', 'false');
    if (!aktiv) { aktiv = true; schleife(); }
    hinweis(bereit ? 'Karte in den Rahmen halten' : 'Lade Kartendaten …');
  } catch (e) {
    $('#start').hidden = false;
    hinweis(e.name === 'NotAllowedError' ? 'Bitte den Kamerazugriff erlauben' : 'Kamera nicht verfügbar. „Foto wählen“ geht trotzdem.');
  }
}
function kameraAus() {
  aktiv = false; strom?.getTracks().forEach((s) => s.stop()); strom = null; video.srcObject = null;
  $('#start').hidden = false; $('#licht').hidden = true;
}
$('#start').onclick = kameraAn;
$('#licht').onclick = async () => {
  const an = $('#licht').getAttribute('aria-pressed') !== 'true';
  try { await strom.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: an }] }); $('#licht').setAttribute('aria-pressed', an); } catch { melden('Licht lässt sich nicht schalten'); }
};
$('#foto').onchange = async (ev) => {
  const d = ev.target.files[0]; ev.target.value = ''; if (!d) return;
  if (!bereit) { melden('Kartendaten laden noch, gleich noch einmal versuchen'); return; }
  const url = URL.createObjectURL(d);
  try {
    const b = new Image(); b.src = url; await b.decode();
    // Karte kann unterschiedlich groß im Foto liegen: mehrere Rahmengrößen probieren
    let best = null;
    const voll = Math.min(b.naturalWidth, b.naturalHeight * 63 / 88);
    for (const f of [1, 0.88, 0.76, 0.66, 0.57, 0.49]) {
      const w = voll * f, r = await ausschnitt(b, (b.naturalWidth - w) / 2, (b.naturalHeight - w * 88 / 63) / 2, w);
      if (!best || r.treffer[0].s > best[0].s) best = r.treffer;
    }
    const { t, sicher, auflagen } = bewerten(best);
    if (sicher) annehmen(t, auflagen); else auswahlZeigen(t.slice(0, 8), 'Nicht ganz sicher. Ist es eine davon?');
  } catch { melden('Das Foto konnte nicht gelesen werden'); } finally { URL.revokeObjectURL(url); }
};

/* ---------- Blatt (Details, Suche, Sichern) ---------- */
const blatt = $('#blatt');
function blattZeigen(html) {
  $('#blattinhalt').innerHTML = html;
  $('#blattinhalt [data-zu]').onclick = () => blatt.close();
  if (!blatt.open) blatt.showModal();
}
blatt.onclick = (e) => { if (e.target === blatt) blatt.close(); };
blatt.onclose = () => {
  if (!$('#sammlung').hidden) sammlungZeigen();
  else if (!$('#finanzen').hidden) buch.zeigen();
  else if (aktuell && !sammlung.has(aktuell)) leer('Karte in den Rahmen halten.');
  else if (aktuell) fundZeigen(sammlung.get(aktuell));
};
const kopf = (t, u = '') => `<div class="kopf"><div><h2>${t}</h2>${u}</div><button data-zu>Fertig</button></div>`;

async function detail(key, liste) {
  const e = sammlung.get(key); if (!e) { blatt.close(); return; }
  const opt = (o, w) => Object.entries(o).map(([k, n]) => `<option value="${esc(k)}"${k === w ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const p = e.preis, varianten = liste ? Object.fromEntries(liste.map((v) => [v.id, v.name])) : { [e.variante]: e.varianteName || 'Wird geladen …' };
  blattZeigen(`${kopf(esc(e.name), `<p class="neben">${esc(e.setName)}, ${esc(e.nr)}</p>`)}
    <img class="gross" src="${esc(bildUrl(e.bild, 'high'))}" alt="${esc(e.name)}">
    <p class="preis">${esc(preisText(e))}</p>
    <div class="felder">
      <label>Ausführung<select id="d-var">${opt(varianten, e.variante)}</select></label>
      <label>Sprache<select id="d-spr">${opt(SPRACHEN, e.sprache)}</select></label>
      <label>Zustand<select id="d-zus">${opt(ZUSTAENDE, e.zustand)}</select></label>
      <div><span class="neben">Anzahl</span><div class="menge"><button id="d-minus" aria-label="Eine weniger">−</button><output>${e.menge}</output><button id="d-plus" aria-label="Eine mehr">+</button></div></div>
    </div>
    ${p ? `<table class="werte"><tr><td>Trend</td><td>${euro(p.trend)}</td></tr><tr><td>Ab</td><td>${euro(p.ab)}</td></tr><tr><td>Schnitt 7 Tage</td><td>${euro(p.t7)}</td></tr><tr><td>Schnitt 30 Tage</td><td>${euro(p.t30)}</td></tr></table>
    <p class="neben">Cardmarket, Stand ${esc(new Date(p.stand).toLocaleDateString('de-DE'))}. Der Preis gilt über alle Sprachen und Zustände hinweg${p.gemischt ? ' und fasst hier mehrere Auflagen zusammen, zum Beispiel 1. Edition und Unlimited' : ''}.</p>` : ''}
    <div class="zeile">${p?.produkt ? `<a class="knopf" target="_blank" rel="noopener" href="https://www.cardmarket.com/de/Pokemon/Products?idProduct=${+p.produkt}">Bei Cardmarket ansehen</a>` : ''}
    <button id="d-kauf">Einkauf eintragen</button><button id="d-verk">Verkauf eintragen</button>
    <button id="d-weg" class="warn">Aus Sammlung entfernen</button></div>`);
  const aendern = async (a) => { const n = await umstellen(key, a); if (aktuell === key) aktuell = n.key; detail(n.key, liste); };
  $('#d-spr').onchange = (x) => { merken('sprache', x.target.value); aendern({ sprache: x.target.value }); };
  $('#d-zus').onchange = (x) => { merken('zustand', x.target.value); aendern({ zustand: x.target.value }); };
  $('#d-var').onchange = (x) => { const v = liste?.find((a) => a.id === x.target.value); if (v) aendern({ variante: v.id, varianteName: v.name, preis: v.preis, geprueft: Date.now() }); };
  $('#d-minus').onclick = async () => { await mengeAendern(key, -1); detail(key, liste); };
  $('#d-plus').onclick = async () => { await mengeAendern(key, 1); detail(key, liste); };
  $('#d-kauf').onclick = () => buch.formular({ art: 'einkauf' }, sammlung.get(key));
  $('#d-verk').onclick = () => buch.formular({ art: 'verkauf' }, sammlung.get(key));
  $('#d-weg').onclick = async () => {
    const weg = sammlung.get(key); await mengeAendern(key, -weg.menge); blatt.close(); melden(`${weg.name} entfernt`);
  };
  if (!liste) {
    try {
      const l = (await karteLaden(e.id)).ausfuehrungen;
      if (blatt.open && $('#d-var') && sammlung.get(key) === e) {
        const n = await preisHolen(key); if (aktuell === key) aktuell = n.key;
        detail(n.key, l);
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
    $('.treffer').innerHTML = l.map((k) => `<li><button data-i="${k.i}"><img loading="lazy" src="${esc(bildUrl(k.bild))}" alt=""><span>${esc(k.name)}<small>${esc(k.setName)}, ${esc(nummer(k))}</small></span></button></li>`).join('')
      || (f.value.length > 1 ? '<li class="neben">Nichts gefunden. Der englische Name oder nur die Nummer hilft manchmal.</li>' : '');
  };
  $('.treffer').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { const k = karte(+b.dataset.i); gesperrt = new Set([k.id]); blatt.close(); uebernehmen(k); } };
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
    const l = [...sammlung.values()].map((e) => [z(e.name), z(e.setName), z(e.nr), z(e.varianteName), z(SPRACHEN[e.sprache]), z(ZUSTAENDE[e.zustand]), e.menge, n(e.preis?.preis), n(e.preis && e.preis.preis * e.menge)].join(';'));
    weitergeben(`kartensammlung-${heute()}.csv`, '\ufeff' + ['Name;Set;Nummer;Ausführung;Sprache;Zustand;Anzahl;Preis in Euro;Summe in Euro', ...l].join('\r\n'), 'text/csv');
  };
  $('#m-ein').onchange = async (ev) => {
    const d = ev.target.files[0]; ev.target.value = ''; if (!d) return;
    try {
      const j = JSON.parse(await d.text());
      if (j.format !== 'kartensammlung' || !Array.isArray(j.karten)) throw 0;
      const l = j.karten.filter((e) => typeof e?.id === 'string' && typeof e.name === 'string' && typeof e.bild === 'string' && Number.isInteger(e.menge) && e.menge > 0
        && (!e.preis || typeof e.preis.preis === 'number') && e.variante && e.sprache && e.zustand).map((e) => ({ ...e, key: speicher.schluessel(e) }));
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
  $('#summe').textContent = euro(a.reduce((s, e) => s + e.menge * (e.preis?.preis ?? 0), 0));
  const ohnePreis = a.filter((e) => !e.preis).length;
  $('#anzahl').textContent = stueck ? `${stueck} ${stueck === 1 ? 'Karte' : 'Karten'}${ohnePreis ? `, ${ohnePreis} ohne Preis` : ''}` : 'Noch keine Karten';
  const st = a.map((e) => e.preis?.stand).filter(Boolean).sort().pop();
  $('#stand').textContent = st ? `Cardmarket-Trendpreise vom ${new Date(st).toLocaleDateString('de-DE')}` : '';
  const w = glatt($('#filtertext').value), wert = (e) => e.preis?.preis ?? -1;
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
