// node detect.test.mjs : portées synthétiques droites, penchées, avec piano, notes et paroles
import assert from 'node:assert/strict';
import { findStaves, staffBands } from './detect.js';

const w = 1600, h = 1400, TOPS = [150, 350, 550, 750, 950, 1080], S = 14; // S A T B + piano (2 portées)

function page(slope, thick = 2) {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  const dot = (x, y) => { const i = 4 * (Math.round(y) * w + x); d[i] = d[i + 1] = d[i + 2] = 0; };
  for (const top of TOPS) {
    for (let x = 80; x < w - 60; x++) for (let l = 0; l < 5; l++) for (let t = 0; t < thick; t++) dot(x, top + l * S + t + slope * x);
    for (let k = 0; k < 14; k++) for (let dx = 0; dx < 16; dx++) for (let dy = 0; dy < 12; dy++) dot(150 + k * 95 + dx, top + (k % 6) * 7 - 7 + dy + slope * (150 + k * 95)); // notes
    if (top < 900) for (let x = 100; x < w - 100; x++) if (x % 24 < 12) for (let dy = 0; dy < 18; dy++) dot(x, top + 95 + dy + slope * x); // paroles
  }
  for (let x = 400; x < 1200; x++) for (let t = 0; t < 4; t++) dot(x, 60 + t); // trait de titre
  return d;
}

for (const deg of [0, 0.5, -1, 1.5]) {
  const slope = Math.tan(deg * Math.PI / 180), d = page(slope), staves = findStaves(d, w, h);
  assert.equal(staves.length, TOPS.length, `${deg}° : ${staves.length} portées trouvées`);
  staves.forEach((s, k) => {
    assert.ok(Math.abs(s.space - S) < 1, `${deg}° : interligne`);
    const mid = TOPS[k] + 2 * S + slope * w / 2;
    assert.ok(s.top < mid && s.bottom > mid, `${deg}° : portée ${k + 1} au bon endroit`);
  });
  if (deg) continue;
  staffBands(d, w, h, staves).slice(0, 4).forEach((b, k) => {
    assert.ok(b.y1 * h < TOPS[k] - 7 && b.y2 * h > TOPS[k] + 113, `bande ${k + 1} : notes et paroles incluses`);
    assert.ok(b.y2 * h <= TOPS[k + 1] - 7, `bande ${k + 1} : s'arrête avant la portée suivante`);
  });
}
// Portées serrées et page penchée : paroles juste au-dessus de la clé de la portée suivante
for (const deg of [0, 0.7, -0.7]) {
  const slope = Math.tan(deg * Math.PI / 180), d = new Uint8ClampedArray(w * h * 4).fill(255), tops = [200, 390, 580, 770];
  const box = (x0, x1, y0, y1) => { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) { const i = 4 * (Math.round(y + slope * x) * w + x); d[i] = d[i + 1] = d[i + 2] = 0; } };
  for (const top of tops) {
    for (let l = 0; l < 5; l++) box(80, w - 60, top + l * S, top + l * S + 2);
    box(95, 103, top - 22, top + 70);                                              // clé, dépasse en haut et en bas
    for (let x = 200; x < w - 150; x += 160) box(x, x + 60, top + 138, top + 158);   // paroles
  }
  const staves = findStaves(d, w, h);
  assert.equal(staves.length, 4);
  staffBands(d, w, h, staves).forEach((b, k) => {
    const lo = Math.min(200 * slope, (w - 150) * slope), hi = Math.max(200 * slope, (w - 150) * slope);
    assert.ok(b.y2 * h >= tops[k] + 158 + hi, `${deg}° : paroles de la portée ${k + 1} incluses`);
    assert.ok(b.y1 * h <= tops[k] - 7 + lo, `${deg}° : haut de la portée ${k + 1} inclus`);
  });
}
// Photocopie déformée : une portée aux lignes inégalement espacées (écarts relevés sur un vrai scan)
for (const gaps of [[16, 16, 15, 10], [14, 17, 16, 18], [10, 16, 16, 15]]) {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  const line = y => { for (let x = 80; x < w - 60; x++) for (let t = 0; t < 3; t++) { const i = 4 * ((y + t) * w + x); d[i] = d[i + 1] = d[i + 2] = 0; } };
  for (const top of [200, 400, 800]) for (let l = 0; l < 5; l++) line(top + l * 16);
  let y = 600;
  line(y);
  for (const g of gaps) line(y += g);
  const tops = findStaves(d, w, h).map(s => Math.round(s.top / 10) * 10);
  assert.deepEqual(tops, [200, 400, 600, 800], `écarts ${gaps}`);
}
assert.equal(findStaves(new Uint8ClampedArray(w * h * 4).fill(255), w, h).length, 0, 'page blanche');
console.log('detect: OK');
