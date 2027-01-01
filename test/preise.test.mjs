import test from 'node:test';
import assert from 'node:assert/strict';
import { abPreis, ausfuehrungen, preisAngabe } from '../js/preise.js';
const cm = (idProduct, trend, holo) => ({ cardmarket: { idProduct, trend, 'trend-holo': holo, updated: '2027-01-01T00:00:00Z' } });
const preise = (k) => ausfuehrungen(k).map((v) => [v.id, v.preis?.preis ?? null]);

test('Normal und Reverse teilen ein Produkt', () => assert.deepEqual(preise({ variants_detailed: [
  { type: 'normal', size: 'standard', pricing: cm(1, 0.14, 0.38) }, { type: 'reverse', size: 'standard', pricing: cm(1, 0.14, 0.38) },
] }), [['normal', 0.14], ['reverse', 0.38]]));
test('Nur Holo nimmt den Hauptpreis, Stempel ohne Produkt bleibt ohne Preis', () => assert.deepEqual(preise({ pricing: cm(2, 205, 28), variants_detailed: [
  { type: 'normal', stamp: ['x'] }, { type: 'holo', pricing: cm(2, 205, 28) },
] }), [['holo', 205], ['normal-x', null]]));
test('1. Edition und Unlimited mit gemeinsamem Preis sind markiert', () => {
  const l = ausfuehrungen({ variants_detailed: [{ type: 'holo', stamp: ['1st-edition'], pricing: cm(3, 427, 48) }, { type: 'holo', pricing: cm(3, 427, 48) }] });
  assert.equal(l[0].id, 'holo'); assert.ok(l.every((v) => v.preis.gemischt && v.preis.preis === 427));
});
test('Eigenes Folienprodukt ohne Hauptpreis nimmt den Folienpreis', () => assert.deepEqual(preise({ variants_detailed: [{ type: 'reverse', foil: 'masterball', pricing: cm(4, 0, 1.81) }] }), [['reverse-masterball', 1.81]]));
test('Reverse ohne eigene Angabe nutzt den Folienpreis der Normalkarte, der Meisterball nicht', () => assert.deepEqual(preise({ variants_detailed: [
  { type: 'normal', pricing: cm(6, 0.05, 1.32) }, { type: 'reverse', foil: 'masterball' }, { type: 'reverse' },
] }), [['normal', 0.05], ['reverse', 1.32], ['reverse-masterball', null]]));
test('Ohne Einzelangaben gelten die einfachen Ausführungen', () => assert.deepEqual(preise({ variants: { normal: false, holo: true, reverse: true }, pricing: cm(5, 3, 2) }), [['holo', 3], ['reverse', 2]]));
test('Karte ohne Cardmarket-Daten', () => assert.deepEqual(preise({ variants: { normal: true } }), [['normal', null]]));
test('Kartenwert ist der Ab-Preis, auch bei Folie, sonst der Trend', () => {
  const p = { cardmarket: { idProduct: 1, trend: 0.14, low: 0.02, 'trend-holo': 0.38, 'low-holo': 0.08 } };
  const l = ausfuehrungen({ variants_detailed: [{ type: 'normal', pricing: p }, { type: 'reverse', pricing: p }] });
  assert.deepEqual(l.map((v) => abPreis(v.preis)), [0.02, 0.08]);
  assert.match(preisAngabe(l[0].preis), /^ab 0,02/);
  assert.match(preisAngabe({ preis: 3, trend: 3, ab: null }), /^3,00/);
  assert.equal(abPreis(ausfuehrungen({ pricing: { cardmarket: { low: 2, trend: 0 } } })[0].preis), 2);
  assert.equal(preisAngabe(null), 'kein Preis');
});
test('Produkt nur bei der Karte: gilt für die gewöhnliche Ausführung, nicht für Sonderdrucke', () => {
  const pricing = cm(7, 9.35);
  assert.deepEqual(preise({ pricing, variants_detailed: [{ type: 'holo', size: 'standard' }] }), [['holo', 9.35]]);
  assert.deepEqual(preise({ pricing, variants_detailed: [{ type: 'holo' }, { type: 'holo', stamp: ['x'] }] }), [['holo', 9.35], ['holo-x', null]]);
  assert.deepEqual(preise({ pricing, variants_detailed: [{ type: 'holo', stamp: ['x'] }, { type: 'holo', foil: 'cosmos' }] }).map((v) => v[1]), [null, null]);
  assert.deepEqual(preise({ pricing, variants_detailed: [{ type: 'holo', pricing: cm(8, 1) }] }), [['holo', 1]]);
});
