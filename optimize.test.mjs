// node optimize.test.mjs : vérifie optimizePixels sur une page synthétique
import assert from 'node:assert/strict';
import { optimizePixels } from './optimize.js';

const w = 100, h = 100, d = new Uint8ClampedArray(w * h * 4);
const set = (x, y, v) => d.set([v, v, v, 255], 4 * (y * w + x));
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(x, y, 230);    // papier jauni/gris
for (let y = 40; y < 50; y++) for (let x = 40; x < 50; x++) set(x, y, 40); // encre
set(45, 60, 129);                                                          // gris moyen (trait fin)

const crop = optimizePixels(d, w, h);
const at = (x, y) => d[4 * (y * w + x)];

assert.equal(at(0, 0), 255, 'papier -> blanc pur');
assert.equal(at(45, 45), 0, 'encre -> noir');
assert.ok(at(45, 60) < 129, 'gris moyen foncé par le gamma');
assert.deepEqual(crop, { x: 36, y: 36, w: 18, h: 29 }, 'recadrage autour de l\'encre + marge 4 px');

console.log('optimize: OK', crop);
