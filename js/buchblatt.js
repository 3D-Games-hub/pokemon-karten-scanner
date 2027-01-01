// Ansicht „Finanzen“ und Formular für Einkauf, Verkauf und Ausgabe.
import { euro } from './preise.js';
import { stueck, zahl } from './verkauf.js';
import { ARTEN, DIENSTE, MELDUNG, VERSAND, buchTabelle, einkaufspreis, einnahme, gewinn, imJahr, jahre, laufend, nachziehen, nummerGlatt, uebersicht, verfolgen, zurKarte } from './buch.js';

/** u: Werkzeuge der App; u.buchungen() liefert die Map aller Buchungen */
export function buchAnlegen(u) {
  const { esc } = u, $ = (s) => document.querySelector(s), alle = () => [...u.buchungen().values()];
  const tag = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const komma = (n) => (n == null ? '' : n.toFixed(2).replace('.', ','));
  const schoen = (d) => d.split('-').reverse().join('.');
  let jahr = tag().slice(0, 4);

  const paket = (b) => { const link = verfolgen(b); return `<li><button data-id="${esc(b.id)}"><span><b>${esc(b.text)}</b><small>${esc([b.status === 'offen' ? `Verkauft am ${schoen(b.datum)}` : b.verschickt ? `Verschickt am ${schoen(b.verschickt)}` : 'Verschickt', b.dienst, b.sendung].filter(Boolean).join(', '))}</small></span></button>
    <div class="zeile">${b.status === 'offen' ? `<button data-sendung="${esc(b.id)}">Sendung eintragen</button>` : `${link ? `<a class="knopf" target="_blank" rel="noopener" href="${esc(link)}">Verfolgen</a>` : ''}${b.sendung ? `<button data-kopie="${esc(b.sendung)}">Nummer kopieren</button>` : ''}<button data-da="${esc(b.id)}">Angekommen</button>`}</div></li>`; };

  function zeigen() {
    const l = alle(), pakete = laufend(l), s = uebersicht(l, jahr), reihe = (t, n) => `<tr><td>${t}</td><td>${euro(n || 0)}</td></tr>`;
    $('#finanzen').innerHTML = `<header><div><p class="betrag">${euro(s.gewinn)}</p><p class="neben">Gewinn ${esc(jahr)}, ${s.verkaeufe} ${s.verkaeufe === 1 ? 'Verkauf' : 'Verkäufe'}</p></div>
      <select id="b-jahr" aria-label="Jahr">${jahre(l, tag().slice(0, 4)).map((j) => `<option${j === jahr ? ' selected' : ''}>${esc(j)}</option>`).join('')}</select></header>
      <div class="zeile">${Object.entries(ARTEN).map(([k, n]) => `<button data-neu="${k}" aria-label="${n} eintragen">+ ${n}</button>`).join('')}</div>
      ${pakete.length ? `<h3>Sendungen</h3><ul class="buchungen pakete">${pakete.map(paket).join('')}</ul>` : ''}
      <table class="werte">${reihe('Einnahmen mit Versand', s.umsatz)}${reihe('Gebühren', -s.gebuehren)}${reihe('Porto', -s.porto)}${reihe('Einkaufspreis der verkauften Karten', -s.wareneinsatz)}${reihe('Sonstige Ausgaben', -s.ausgaben)}${reihe('<b>Gewinn</b>', s.gewinn)}</table>
      <p class="neben">Für Einkäufe ausgegeben: ${euro(s.einkaeufe)}. Sie mindern den Gewinn hier erst, wenn die Karte verkauft ist.${s.ohneEinkauf ? ` <span class="warn">Bei ${s.ohneEinkauf} ${s.ohneEinkauf === 1 ? 'Verkauf' : 'Verkäufen'} fehlt der Einkaufspreis, der Gewinn ist also zu hoch.</span>` : ''}</p>
      ${s.orte.length ? `<h3>Meldung ans Finanzamt</h3><table class="werte">${s.orte.map((o) => `<tr><td>${esc(o.wo)}</td><td${o.meldung ? ' class="warn"' : ''}>${o.verkaeufe} von ${MELDUNG.verkaeufe} Verkäufen<br>${euro(o.umsatz)} von ${euro(MELDUNG.umsatz)}</td></tr>`).join('')}</table>
      <p class="neben">Plattformen melden dich, sobald eine der beiden Grenzen im Jahr erreicht ist. Das sagt nicht, ob du Steuern zahlst oder ein Gewerbe brauchst. Trag jede Bestellung einzeln ein, damit die Zahl stimmt.</p>` : ''}
      <h3>Einträge</h3><p class="neben">Tippe auf einen Eintrag, um Preis, Gebühren, Porto oder Einkaufspreis zu ändern.</p><ul class="buchungen">${imJahr(l, jahr).map((b) => `<li><button data-id="${esc(b.id)}"><span><b>${esc(b.text)}</b><small>${esc([schoen(b.datum), ARTEN[b.art], b.wo, b.menge > 1 && `${b.menge} Stück`].filter(Boolean).join(', '))}</small></span><span class="zahl">${b.art === 'verkauf' ? `${euro(einnahme(b))}<small>Gewinn ${b.einkauf == null ? 'offen' : euro(gewinn(b))}</small>` : euro(-b.betrag)}</span></button></li>`).join('') || '<li class="neben">Noch nichts eingetragen. Bei einer Karte aus deiner Sammlung geht es am schnellsten über ihre Details.</li>'}</ul>
      <div class="zeile"><button id="b-tab"${imJahr(l, jahr).length ? '' : ' disabled'}>${esc(jahr)} als Tabelle (CSV) ausgeben</button></div>
      <p class="neben">Die Einträge liegen nur auf diesem Gerät und sind in der Sicherung unter „Sammlung → Sichern“ enthalten. Rechnungen und Belege hebst du bitte selbst auf.</p>`;
    $('#b-jahr').onchange = (e) => { jahr = e.target.value; zeigen(); };
    $('#b-tab').onclick = () => u.weitergeben(`finanzen-${jahr}.csv`, buchTabelle(alle(), jahr), 'text/csv');
  }
  $('#finanzen').onclick = async (ev) => {
    const d = ev.target.closest('[data-kopie],[data-da],[data-sendung]')?.dataset;
    if (d?.kopie) { try { await navigator.clipboard.writeText(d.kopie); u.melden('Sendungsnummer kopiert'); } catch { u.melden(d.kopie); } return; }
    if (d?.sendung) { formular(u.buchungen().get(d.sendung), null, true); return; }
    if (d?.da) { try { await u.buchen({ ...u.buchungen().get(d.da), status: 'da' }); zeigen(); u.melden('Als angekommen markiert'); } catch (x) { u.melden('Speichern fehlgeschlagen: ' + x.message); } return; }
    const b = ev.target.closest('[data-neu],[data-id]'); if (!b) return;
    if (b.dataset.neu) formular({ art: b.dataset.neu }); else formular(u.buchungen().get(b.dataset.id));
  };

  /** Buchungen zu einer Karte für deren Details */
  const liste = (id) => {
    const l = zurKarte(alle(), id);
    return l.length ? `<h3>Kosten und Verkäufe</h3><ul class="buchungen">${l.map((b) => `<li><button data-buchung="${esc(b.id)}"><span>${ARTEN[b.art]}<small>${esc([schoen(b.datum), b.wo, b.menge > 1 && `${b.menge} Stück`].filter(Boolean).join(', '))}</small></span><span class="zahl">${b.art === 'verkauf' ? euro(einnahme(b)) : euro(-b.betrag)}<small>Ändern</small></span></button></li>`).join('')}</ul>` : '';
  };
  /** Nach Änderungen an einem Einkauf die Verkäufe derselben Karte neu rechnen; liefert einen Zusatz für die Meldung */
  async function anpassen(vorher, karte) {
    let n = 0;
    if (karte) for (const v of nachziehen(vorher, alle(), karte)) { await u.buchen(v); n++; }
    return n ? `, Gewinn bei ${n} ${n === 1 ? 'Verkauf' : 'Verkäufen'} neu berechnet` : '';
  }

  /** b: vorhandene Buchung oder {art}; e: Eintrag der Sammlung, um den es geht */
  function formular(b, e, sendung) {
    const neu = !b.id, v = b.art === 'verkauf', karte = b.karte ?? (e && { id: e.id, variante: e.variante });
    const schnitt = v && karte ? einkaufspreis(alle(), karte) : null;
    const text = b.text ?? (e ? [e.name, e.setName, e.nr, e.varianteName, u.sprachen[e.sprache], u.zustaende[e.zustand]].filter(Boolean).join(', ') : '');
    const menge = b.menge ?? 1;
    const wo = b.wo ?? u.gemerkt('b-wo-' + b.art, v ? 'Cardmarket' : '');
    const geld = (id, t, w, pflicht) => `<label>${t}<input id="${id}" inputmode="decimal" value="${komma(w)}" placeholder="${pflicht ? 'Betrag' : '0,00'}"></label>`;
    u.blattZeigen(`${u.kopf(`${ARTEN[b.art]} ${neu ? 'eintragen' : 'ändern'}`)}
      <form id="b-form" autocomplete="off"><div class="felder">
      <label class="breit">Bezeichnung<input id="b-text" required value="${esc(text)}" placeholder="${v ? 'z. B. Glurak, Grundset 4/102' : b.art === 'einkauf' ? 'z. B. Display oder Sammlung vom Flohmarkt' : 'z. B. Hüllen oder Umschläge'}"></label>
      <label>Datum<input id="b-datum" type="date" required value="${esc(b.datum ?? tag())}"></label>
      <label>Anzahl<input id="b-menge" inputmode="numeric" value="${menge}"></label>
      <label class="breit">${v ? 'Verkauft über' : 'Gekauft bei'}<input id="b-wo" list="b-orte" value="${esc(wo)}"></label>
      <datalist id="b-orte">${[...new Set(['Cardmarket', 'Whatnot', 'eBay', 'Kleinanzeigen', ...alle().map((x) => x.wo)])].filter(Boolean).map((o) => `<option value="${esc(o)}">`).join('')}</datalist>
      ${geld('b-betrag', v ? 'Verkaufspreis gesamt' : 'Bezahlt gesamt', b.betrag, true)}
      ${v ? `${geld('b-versand', 'Versand vom Käufer', b.versand)}${geld('b-gebuehr', 'Gebühren der Plattform', b.gebuehr)}${geld('b-porto', 'Dein Porto', b.porto)}<label class="breit">Einkaufspreis gesamt (leer, wenn unbekannt)<input id="b-einkauf" inputmode="decimal" value="${komma(neu && schnitt != null ? schnitt * menge : b.einkauf)}" placeholder="unbekannt"></label>` : ''}
      ${v ? `<label>Versand<select id="b-status">${b.status || neu ? '' : '<option value="">Nicht angegeben</option>'}${Object.entries(VERSAND).map(([k, n]) => `<option value="${k}"${k === (sendung ? 'unterwegs' : b.status ?? (neu ? 'offen' : '')) ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Verschickt am<input id="b-verschickt" type="date" value="${esc(b.verschickt ?? (sendung ? tag() : ''))}"></label>
      <label>Versanddienst<input id="b-dienst" list="b-dienste" value="${esc(b.dienst ?? u.gemerkt('b-dienst', 'Deutsche Post'))}"></label><datalist id="b-dienste">${DIENSTE.map((o) => `<option value="${o}">`).join('')}</datalist>
      <label>Sendungsnummer<input id="b-sendung" autocapitalize="characters" spellcheck="false" value="${esc(b.sendung ?? '')}" placeholder="falls vorhanden"></label>` : ''}
      <label class="breit">Notiz<input id="b-notiz" value="${esc(b.notiz ?? '')}" placeholder="z. B. Bestellnummer"></label></div>
      ${neu && v && e ? `<label class="haken"><input id="b-raus" type="checkbox" checked> Aus der Sammlung nehmen (${e.menge} vorhanden)</label>` : ''}
      <div class="zeile"><button class="haupt">Speichern</button>${neu ? '' : `<button type="button" id="b-weg" class="warn">${b.entnommen ? 'Löschen und Karte zurücklegen' : 'Löschen'}</button>`}</div></form>`);
    $('#blattinhalt [data-zu]').textContent = 'Abbrechen';
    if (v) {
      // Nummer eingetragen heißt: verschickt
      const weg = () => { if (['', 'offen'].includes($('#b-status').value)) $('#b-status').value = 'unterwegs'; if (!$('#b-verschickt').value) $('#b-verschickt').value = tag(); };
      $('#b-sendung').onchange = (x) => { if (x.target.value.trim()) weg(); };
      $('#b-status').onchange = (x) => { if (x.target.value === 'unterwegs') weg(); };
      if (sendung) $('#b-sendung').focus();
    }
    const anzahl = () => { const t = $('#b-menge').value.trim(); return /^[1-9]\d{0,4}$/.test(t) ? +t : null; };
    if (neu && schnitt != null) {
      let selbst = false; $('#b-einkauf').oninput = () => { selbst = true; };
      $('#b-menge').oninput = () => { if (!selbst && anzahl()) $('#b-einkauf').value = komma(Math.round(schnitt * anzahl() * 100) / 100); };
    }
    let laeuft = false;
    $('#b-form').onsubmit = async (ev) => {
      ev.preventDefault(); if (laeuft) return;
      const n = anzahl(), raus = $('#b-raus')?.checked, feld = (id) => $(id)?.value.trim() ?? '', falsch = (t) => u.melden(t);
      if (!n) return falsch('Bitte eine ganze Anzahl ab 1 eingeben');
      if (raus && n > e.menge) return falsch(`Davon sind nur ${e.menge} in der Sammlung`);
      if (zahl(feld('#b-betrag')) == null) return falsch('Bitte den Betrag eingeben, zum Beispiel 12,50');
      for (const id of ['#b-versand', '#b-gebuehr', '#b-porto', '#b-einkauf']) if (feld(id) && zahl(feld(id)) == null) { $(id).focus(); return falsch('Bitte Beträge wie 12,50 eingeben'); }
      const f = { ...b, id: b.id ?? crypto.randomUUID(), neu: b.neu ?? Date.now(), karte, text: feld('#b-text'), datum: feld('#b-datum'), menge: n, wo: feld('#b-wo'), notiz: feld('#b-notiz'), betrag: zahl(feld('#b-betrag')) };
      if (v) Object.assign(f, { versand: zahl(feld('#b-versand')), gebuehr: zahl(feld('#b-gebuehr')), porto: zahl(feld('#b-porto')), einkauf: zahl(feld('#b-einkauf')),
        status: feld('#b-status') || null, dienst: DIENSTE.find((x) => x.toLowerCase() === feld('#b-dienst').toLowerCase()) ?? feld('#b-dienst'), sendung: nummerGlatt(feld('#b-sendung')), verschickt: feld('#b-verschickt') || null });
      if (raus) f.entnommen = { eintrag: { ...e, verkauf: 0, vpreis: null }, menge: n };
      laeuft = true;
      try {
        const vorher = alle();
        await u.buchen(f);
        const zusatz = v ? '' : await anpassen(vorher, karte);
        if (raus) {
          const rest = Math.max(0, stueck(e) - n);
          if (await u.mengeAendern(e.key, -n)) await u.aendern(e.key, { verkauf: rest });
        }
        if (v && f.sendung) u.merken('b-dienst', f.dienst);
        u.merken('b-wo-' + b.art, f.wo); jahr = f.datum.slice(0, 4);
        u.schliessen(); u.melden(`${ARTEN[b.art]} gespeichert${zusatz}`);
      } catch (x) { laeuft = false; u.melden('Speichern fehlgeschlagen: ' + x.message); }
    };
    if (!neu) $('#b-weg').onclick = async () => {
      if (laeuft) return; laeuft = true;
      try {
        const vorher = alle();
        await u.loeschen(b.id);
        const zusatz = v ? '' : await anpassen(vorher, karte);
        if (b.entnommen) await u.ablegen(b.entnommen.eintrag, b.entnommen.menge);
        u.schliessen(); u.melden(b.entnommen ? 'Gelöscht, Karte ist wieder in der Sammlung' : `Eintrag gelöscht${zusatz}`);
      } catch (x) { laeuft = false; u.melden('Löschen fehlgeschlagen: ' + x.message); }
    };
  }
  return { zeigen, formular, liste, oeffnen: (id) => formular(u.buchungen().get(id)) };
}
