// Karte ohne Bild bei TCGdex aus einem Foto aufnehmen. Gespeichert werden nur die
// Merkmale für den Vergleich, nicht das Foto.
// Aufruf: node werkzeug/eigene.mjs <Foto> <Karten-ID> <x,y der 4 Ecken: ol or ur ul>
//   z. B. node werkzeug/eigene.mjs foto.jpg svp-208 514,469 1589,461 1694,2040 540,2057
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { merkmale, packen } from '../js/erkennung.js';

const [foto, id, ...ecken] = process.argv.slice(2), q = ecken.join(',').split(',').map(Number);
if (!foto || !id || q.length !== 8 || q.some(Number.isNaN)) throw new Error('Aufruf: eigene.mjs <Foto> <Karten-ID> <4 Ecken x,y>');
const B = 245, m = await sharp(foto).rotate().metadata(), breite = (m.orientation ?? 1) > 4 ? m.height : m.width;
const f = Math.min(1, B / (q[2] - q[0]));    // auf die Größe der Kartenbilder verkleinern
const { data, info } = await sharp(foto).rotate().resize(Math.round(breite * f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const datei = new URL('eigene.json', import.meta.url), alle = JSON.parse(await readFile(datei, 'utf8').catch(() => '{}'));
alle[id] = Buffer.from(packen(merkmale({ data, width: info.width, height: info.height }, q.map((x) => x * f)))).toString('base64');
await writeFile(datei, JSON.stringify(alle, null, 1) + '\n');
console.log(id, 'aufgenommen,', Object.keys(alle).length, 'eigene');
