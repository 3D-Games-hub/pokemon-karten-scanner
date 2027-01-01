import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { H, W, etiketten, laden, lesen, lexikon, zeile } from '../js/lesen.js';
import { rechteck } from '../js/erkennung.js';

const d = JSON.parse(await readFile(new URL('../daten/karten.json', import.meta.url)));
const l = etiketten(d);
test('Aufdruck bekannter Karten', () => {
  const von = (t) => l.filter((e) => e[0] === t).map((e) => e[1]);
  assert.deepEqual(von('m6 080/076'), ['M6-080']); assert.deepEqual(von('SVPde 211'), ['svp-211']); assert.deepEqual(von('SWSH284'), ['swshp-SWSH284']);
  assert.deepEqual(von('TG07/TG30').length, 4); assert.ok(von('136/189').length > 1);
  assert.equal(l.find((e) => e[0] === 'csv3C 138/130')[3], 'CSV3C');
});
test('Netz und Lexikon passen zusammen, eine leere Fläche ergibt nichts', async () => {
  const b = await readFile(new URL('../daten/leser.bin', import.meta.url)); laden(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); lexikon(l.map((e) => e[0]));
  const leer = { data: new Uint8ClampedArray(600 * 838 * 4).fill(128), width: 600, height: 838 }, x = zeile(leer, rechteck(0, 0, 600, 838));
  assert.equal(x.length, W * H); assert.ok(!(lesen(x)[0]?.p > 0.004));
});
