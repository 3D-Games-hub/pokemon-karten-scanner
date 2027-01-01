import test from 'node:test';
import assert from 'node:assert/strict';
import { buchTabelle, einkaufspreis, gueltig, jahre, uebersicht } from '../js/buch.js';
const karte = { id: 'a', variante: 'holo' };
const v = (a = {}) => ({ id: 'v', art: 'verkauf', datum: '2027-02-01', text: 'Glurak', menge: 1, betrag: 20.1, versand: 1.6, gebuehr: 1.01, porto: 1.1, einkauf: 10, wo: 'Cardmarket', karte, ...a });
const k = (a = {}) => ({ id: 'k', art: 'einkauf', datum: '2027-01-05', text: 'Glurak', menge: 2, betrag: 15, wo: 'Flohmarkt', karte, ...a });

test('Jahresübersicht rechnet centgenau', () => {
  const s = uebersicht([v(), v({ einkauf: null, betrag: 0.2, versand: null, gebuehr: null, porto: null }), v({ datum: '2026-12-31' }), k(), { ...k(), art: 'ausgabe', betrag: 5 }], '2027');
  assert.equal(s.gewinn, 4.79); assert.equal(s.umsatz, 21.9); assert.equal(s.verkaeufe, 2); assert.equal(s.einkaeufe, 15); assert.equal(s.ohneEinkauf, 1);
});
test('Meldegrenze ab 30 Verkäufen oder 2.000 €, je Plattform', () => {
  const m = (l) => uebersicht(l, '2027').orte.map((o) => [o.wo, o.meldung]);
  assert.deepEqual(m(Array(29).fill(v({ betrag: 1 }))), [['Cardmarket', false]]);
  assert.deepEqual(m(Array(30).fill(v({ betrag: 1 }))), [['Cardmarket', true]]);
  assert.deepEqual(m([v({ betrag: 2000 }), v({ wo: 'Whatnot' })]), [['Cardmarket', true], ['Whatnot', false]]);
});
test('Einkaufspreis ist der Schnitt je Stück, nur dieselbe Ausführung', () => {
  assert.equal(einkaufspreis([k(), k({ menge: 1, betrag: 3 }), k({ karte: { id: 'a', variante: 'normal' }, betrag: 99 })], karte), 6);
  assert.equal(einkaufspreis([k({ karte: undefined })], karte), null);
});
test('Sicherung: unvollständige Buchungen fallen weg', () => assert.deepEqual([v(), v({ art: 'toString' }), v({ betrag: '5' }), v({ gebuehr: 'x' }), v({ datum: 'heute' }), v({ menge: 0 }), null].map(gueltig), [true, false, false, false, false, false, false]));
test('Tabelle', () => assert.equal(buchTabelle([v({ text: '=x' }), k()], '2027').split('\r\n').slice(1).join('\n'),
  '05.01.2027;Einkauf;"Glurak";2;"Flohmarkt";;15,00;;;;;""\n01.02.2027;Verkauf;"\'=x";1;"Cardmarket";21,70;;1,01;1,10;10,00;9,59;""'));
test('Jahre', () => assert.deepEqual(jahre([v({ datum: '2025-01-01' })], 2027), ['2027', '2025']));
