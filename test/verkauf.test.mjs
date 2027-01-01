import test from 'node:test';
import assert from 'node:assert/strict';
import { folie, hinweise, nachSets, powertools, stueck, tabelle, verkaufspreis, vorschlag, zahl } from '../js/verkauf.js';
const e = (a = {}) => ({ id: 'x', setName: 'Prismatische Entwicklungen', nr: '059/131', name: 'Nachtara', en: 'Umbreon', variante: 'holo', varianteName: 'Holo', sprache: 'de', zustand: 'NM', menge: 3, verkauf: 2, preis: { preis: 0.34, trend: 0.34, ab: 0.3, produkt: 805448 }, ...a });
const R = { prozent: 100, mindest: 0.02, abschlag: true };

test('Datei für PowerTools: Nummer, Zustand, Sprache, Reverse und Preis', () => {
  const { text, zeilen, ohne } = powertools([e(), e({ variante: 'reverse-masterball', zustand: 'EX', sprache: 'ja', verkauf: 1, preis: { preis: 71.59, produkt: 806491 } }),
    e({ variante: 'holo-1st-edition', nr: '100', en: 'A, "B"', vpreis: 5 }), e({ preis: null }), e({ sprache: 'zh' }), e({ verkauf: 0 })], R, (x) => ({ name: x.en, set: 'Prismatic Evolutions' }));
  assert.deepEqual(text.split('\n'), ['\ufeffcardmarketId,quantity,name,set,cn,condition,language,isFirstEd,isReverseHolo,isSigned,price,comment,finishType,buyPrice',
    '805448,2,Umbreon,Prismatic Evolutions,059,NM,German,false,false,false,0.30,,Regular,', '806491,1,Umbreon,Prismatic Evolutions,059,EX,Japanese,false,true,false,60.85,,ReverseMasterballHolo,', '805448,2,"A, ""B""",Prismatic Evolutions,100,NM,German,true,false,false,5.00,,Regular,']);
  assert.equal(zeilen, 3); assert.equal(ohne.length, 2);
});
test('Ohne englischen Namen bleiben die Felder leer', () => assert.match(powertools([e()], R).text, /805448,2,,,059,NM/));
test('Folien-Arten für finishType: nur Werte, die PowerTools annimmt', () => {
  const soll = {
    normal: 'Regular', 'normal-1st-edition': 'Regular', 'normal-snowflake': 'Regular', metal: 'Regular', '?': 'Regular',
    holo: 'Regular', 'holo-unlimited': 'Regular', 'holo-shadowless-1st-edition': 'Regular', 'holo-1st edition': 'Regular', 'holo-tinsel': 'Regular',
    'holo-cosmos': 'CosmosHolo', 'holo-set-logo-cosmos': 'CosmosHolo', 'holo-set-logo': 'StampedHolo', 'holo-cracked-ice': 'IceCrackedHolo',
    reverse: 'ReverseHolo', 'reverse-energy': 'ReverseHolo', 'reverse-team-rocket': 'ReverseHolo', 'reverse-loveball': 'ReverseHolo',
    'reverse-pokeball': 'ReversePokeballHolo', 'reverse-masterball': 'ReverseMasterballHolo', 'reverse-staff': 'ReverseStampedHolo',
  };
  assert.deepEqual(Object.fromEntries(Object.keys(soll).map((variante) => [variante, folie({ variante })])), soll);
});
test('Preisvorschlag: Prozent, Abschlag, Mindestpreis, eigener Preis', () => {
  const p = { preis: 10, produkt: 1 };
  assert.equal(vorschlag(e({ preis: p, zustand: 'PL' }), R), 4);
  assert.equal(vorschlag(e({ preis: p, zustand: 'PL' }), { ...R, abschlag: false, prozent: 90 }), 9);
  assert.equal(vorschlag(e({ preis: { preis: 0.01 } }), R), 0.02);
  assert.equal(vorschlag(e({ preis: null }), R), null);
  assert.equal(verkaufspreis(e({ vpreis: 7.5 }), R), 7.5);
  assert.equal(verkaufspreis(e({ preis: null, eigen: 12 }), R), 12);
});
test('Nie mehr verkaufen als vorhanden', () => assert.deepEqual([e({ verkauf: 9 }), e({ verkauf: undefined }), e({ verkauf: '2' }), e({ verkauf: -1 })].map(stueck), [3, 0, 0, 0]));
test('Sortiert nach Set und Nummer', () => assert.deepEqual(nachSets([e({ setName: 'B', nr: '10/9' }), e({ setName: 'B', nr: '9/9' }), e({ setName: 'A' })]).map(([s, k]) => [s, k.map((x) => x.nr)]), [['A', ['059/131']], ['B', ['9/9', '10/9']]]));
test('Tabelle mit Komma, Link und Hinweis', () => {
  const z = tabelle([e({ variante: 'reverse-pokeball', name: '=A1' })], R, { sprachen: { de: 'Deutsch' }, zustaende: { NM: 'Near Mint' } }).split('\r\n')[1];
  assert.match(z, /;"'=A1";/); assert.match(z, /;2;0,30;0,60;0,34;0,30;"https:.*idProduct=805448";"Sonderausführung, Preis prüfen"$/);
});
test('Preiseingabe', () => assert.deepEqual(['1,50', '1.5 €', '12', 'abc', '', '1.000,00'].map(zahl), [1.5, 1.5, 12, null, null, null]));
test('Grundlage ist „Ab“, ohne Angebot der Trend, und ein auffällig niedriges „Ab“ wird gemeldet', () => {
  const p = (ab) => e({ preis: { preis: 71.59, trend: 71.59, ab, produkt: 1 }, zustand: 'PL' });
  assert.deepEqual([vorschlag(p(31.99)), vorschlag(p(null))], [31.99, 71.59]);
  assert.match(hinweise(p(31.99)).join(), /weit unter Trend \(71,59 €\)/);
  assert.deepEqual([hinweise(p(60)), hinweise(p(null)), hinweise(e())], [[], [], []]);
});
