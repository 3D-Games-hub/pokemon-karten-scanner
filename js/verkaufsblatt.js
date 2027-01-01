// Blatt „Verkaufen“: Karten und Preise wählen, dann als Datei oder Liste ausgeben.
import { euro } from './preise.js';
import { FREI_AM_TAG, REGELN, hinweise, nachSets, powertools, stueck, tabelle, verkaufspreis, zahl } from './verkauf.js';

// Englische Setnamen für PowerTools; ohne Netz bleibt das Feld leer, die Cardmarket-Nummer genügt
let setsEn = {};
const setsLaden = async () => { if (!Object.keys(setsEn).length) setsEn = Object.fromEntries((await (await fetch('https://api.tcgdex.net/v2/en/sets')).json()).map((s) => [s.id, s.name])); };

/** u: Werkzeuge der App (esc, sammlung, aendern, blattZeigen, kopf, weitergeben, melden, merken, gemerkt, heute, sprachen, zustaende) */
export function verkaufZeigen(u) {
  setsLaden().catch(() => {});
  const { esc } = u, $ = (s) => document.querySelector(s), alle = () => [...u.sammlung().values()];
  const regeln = () => ({
    prozent: Math.min(500, Math.max(1, +u.gemerkt('v-prozent', REGELN.prozent) || 100)),
    mindest: Math.max(0.02, zahl(u.gemerkt('v-mindest', '')) ?? REGELN.mindest),
    abschlag: u.gemerkt('v-abschlag-ab', '0') === '1',
  });
  const komma = (n) => (n == null ? '' : n.toFixed(2).replace('.', ','));
  const r0 = regeln();
  u.blattZeigen(`${u.kopf('Verkaufen', '<p id="v-summe" class="neben" role="status"></p>')}
    <div class="zeile"><button data-wahl="alle">Alle</button><button data-wahl="doppelte">Doppelte</button><button data-wahl="keine">Keine</button></div>
    <details><summary>Preisvorschlag anpassen</summary><div class="felder">
      <label>Prozent vom „Ab“-Preis<input id="v-prozent" inputmode="numeric" value="${r0.prozent}"></label>
      <label>Mindestpreis in Euro<input id="v-mindest" inputmode="decimal" value="${komma(r0.mindest)}"></label></div>
      <label class="haken"><input id="v-abschlag" type="checkbox"${r0.abschlag ? ' checked' : ''}> Zusätzlicher Abschlag bei schlechterem Zustand (Faustregel, z. B. Excellent 85 %, Played 40 %)</label></details>
    <p class="neben">Vorgeschlagen wird der „Ab“-Preis, ohne Angebot der Trend. Er ist das günstigste Angebot über alle Sprachen und Zustände.</p>
    <div id="v-liste"></div>
    <div class="zeile"><button id="v-pt" class="haupt">Datei für TCG PowerTools</button><button id="v-tab">Verkaufsliste (CSV)</button></div>
    <p id="v-hinweis" class="neben"></p>
    <p class="neben">Stelle vorher bei jeder Karte den Zustand und die Sprache ein. Die App erkennt den Zustand nicht. Stell dieselbe Datei nicht zweimal ein, sonst stehen die Karten doppelt zum Verkauf.</p>`);

  const reihenfolge = () => nachSets(alle().map((e) => ({ ...e, verkauf: e.menge })));   // alle Karten, nicht nur gewählte
  const zeile = ({ key }) => {
    const e = u.sammlung().get(key), h = hinweise(e), v = verkaufspreis({ ...e, vpreis: null }, regeln());
    return `<li data-key="${esc(key)}"><div><b>${esc(e.name)}</b><small>${esc([e.nr, e.varianteName, u.sprachen[e.sprache] ?? e.sprache, u.zustaende[e.zustand]].filter(Boolean).join(', '))}</small>${h.length ? `<small class="warn">${esc(h.join(', '))}</small>` : ''}</div>
      <div class="menge"><button data-um="-1" aria-label="${esc(e.name)}: eine weniger verkaufen">−</button><output>${stueck(e)}/${e.menge}</output><button data-um="1" aria-label="${esc(e.name)}: eine mehr verkaufen">+</button></div>
      <input inputmode="decimal" aria-label="${esc(e.name)}: Preis in Euro" value="${komma(e.vpreis > 0 ? e.vpreis : null)}" placeholder="${komma(v) || 'Preis'}"></li>`;
  };
  function zeichnen() {
    $('#v-liste').innerHTML = reihenfolge().map(([set, k]) => `<h3>${esc(set)}</h3><ul class="verkauf">${k.map(zeile).join('')}</ul>`).join('') || '<p class="neben">Scanne zuerst Karten, sie erscheinen dann hier.</p>';
    summe();
  }
  function summe() {
    const r = regeln(), l = alle().filter(stueck), p = powertools(l, r), ohnePreis = l.filter((e) => verkaufspreis(e, r) == null).length;
    const n = l.reduce((s, e) => s + stueck(e), 0);
    $('#v-summe').textContent = n ? `${n} ${n === 1 ? 'Karte' : 'Karten'} gewählt, zusammen ${euro(l.reduce((s, e) => s + stueck(e) * (verkaufspreis(e, r) ?? 0), 0))}` : 'Wähle mit + die Karten, die du verkaufen willst';
    $('#v-pt').disabled = !p.zeilen; $('#v-tab').disabled = !n;
    $('#v-hinweis').textContent = [
      p.ohne.length && `Nur in der Verkaufsliste, nicht in der Datei: ${p.ohne.map((e) => e.name).slice(0, 5).join(', ')}${p.ohne.length > 5 ? ` und ${p.ohne.length - 5} weitere` : ''}.`,
      ohnePreis && `${ohnePreis} ohne Preis, bitte selbst eintragen.`,
      p.zeilen > FREI_AM_TAG && `${p.zeilen} Angebote: Kostenlos veröffentlicht TCG PowerTools ${FREI_AM_TAG} Änderungen am Tag.`,
    ].filter(Boolean).join(' ');
  }
  const sichern = async (key, f) => { try { await u.aendern(key, f); } catch (e) { u.melden('Speichern fehlgeschlagen: ' + e.message); } };

  $('#v-liste').onclick = async (ev) => {
    const b = ev.target.closest('[data-um]'); if (!b) return;
    const li = b.closest('li'), e = u.sammlung().get(li.dataset.key);
    const verkauf = Math.min(e.menge, Math.max(0, stueck(e) + +b.dataset.um));
    li.querySelector('output').textContent = `${verkauf}/${e.menge}`;
    await sichern(e.key, { verkauf }); summe();
  };
  $('#v-liste').onchange = async (ev) => {
    const key = ev.target.closest('li').dataset.key, n = zahl(ev.target.value);
    if (ev.target.value.trim() && !(n >= 0.02)) u.melden('Bitte einen Preis ab 0,02 € eingeben, zum Beispiel 1,50');
    const vpreis = n >= 0.02 ? n : null;
    ev.target.value = komma(vpreis);
    await sichern(key, { vpreis }); summe();
  };
  $('#blattinhalt [data-wahl]').parentElement.onclick = async (ev) => {
    const w = ev.target.dataset.wahl; if (!w) return;
    // „Doppelte“: von jeder Karte und Ausführung bleibt das am besten erhaltene Exemplar, egal in welcher Sprache
    const behalten = new Set(), rang = Object.keys(u.zustaende);
    for (const e of alle().sort((a, b) => rang.indexOf(a.zustand) - rang.indexOf(b.zustand))) {
      const k = `${e.id}|${e.variante}`, erstes = !behalten.has(k); behalten.add(k);
      const verkauf = w === 'alle' ? e.menge : w === 'keine' ? 0 : e.menge - (erstes ? 1 : 0);
      if (verkauf !== stueck(e)) await sichern(e.key, { verkauf });
    }
    if ($('#v-liste')) zeichnen();
  };
  $('#v-prozent').onchange = (e) => { u.merken('v-prozent', zahl(e.target.value) ?? 100); e.target.value = regeln().prozent; zeichnen(); };
  $('#v-mindest').onchange = (e) => { u.merken('v-mindest', e.target.value); e.target.value = komma(regeln().mindest); zeichnen(); };
  $('#v-abschlag').onchange = (e) => { u.merken('v-abschlag-ab', e.target.checked ? '1' : '0'); zeichnen(); };
  $('#v-pt').onclick = async () => {
    await Promise.race([setsLaden().catch(() => {}), new Promise((ja) => setTimeout(ja, 2000))]);   // englische Setnamen, notfalls ohne
    u.weitergeben(`powertools-${u.heute()}.csv`, powertools(alle(), regeln(), (e) => ({ name: u.englisch(e), set: e.asien ? '' : setsEn[e.set ?? e.id.replace(/-[^-]*$/, '')] })).text, 'text/csv');
  };
  $('#v-tab').onclick = () => u.weitergeben(`verkaufsliste-${u.heute()}.csv`, tabelle(alle(), regeln(), { sprachen: u.sprachen, zustaende: u.zustaende }), 'text/csv');
  zeichnen();
}
