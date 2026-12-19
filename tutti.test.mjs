// node tutti.test.mjs : les notes, durées et paroles de chaque voix sont identiques seules et réunies
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { tutti } from './tutti.js';

const { parseOnly } = createRequire(import.meta.url)('./vendor/abcjs/abcjs-basic-min.js');
const notes = track => track.filter(n => n.cmd === 'note').map(n => [n.pitch, +n.start.toFixed(3), +n.duration.toFixed(3)]);
const words = (tune, v) => tune.lines.flatMap(l => l.staff.flatMap(s => s.voices)[v] ?? []).filter(e => e.el_type === 'note' && !e.rest).map(e => (e.lyric ?? []).map(l => l.syllable).filter(Boolean).join('/'));

const S = `X:1\nT:faux\nM:3/4\nL:1/8\nQ:1/4=66\nK:Em\nE6 | E6 | E6 | E6 || E/E/E/E/ EE DD |\nw: Al- le- lu- ia, | al-le-lu-ia al-le-lu-ia.\nw: Deux- i- è- me\n|: (3GAB ^c2 d2- | d6 :|\nM:2/4\nG4 | z4 |]\nw: can- ta- te Do- mi _ no`;
const T = `X:1\nM:3/4\nL:1/16\nK:Em clef=treble-8\nB12|B12|\nw: Al- le-\nB12|B12||GGGG G2G2 F2F2|\nw: lu- ia, al-le-lu-ia al-le-lu-ia.\n|:B4 B4 B4|B12:|[M:2/4]B8|B8|]\nw: do mi no a a`;
const B = `X:1\nM:3/4\nL:1/4\nK:Em clef=bass\nZ4||E, E, E,|E,3|E,3|[M:2/4]E,2|E,2|]\nw: al- le- lu`; // silences groupés, reprise oubliée
const abc = tutti([{ label: 'Soprano', abc: S }, { label: 'Ténor', abc: T }, { label: 'Basse', abc: B }], 'Cantate', parseOnly);
const all = parseOnly(abc)[0], audio = all.setUpAudio({}).tracks.filter(t => notes(t).length);

assert.equal(all.warnings, undefined);
assert.equal(all.metaText.title, 'Cantate');
assert.deepEqual(all.lines[0].staff.map(s => s.clef.type), ['treble', 'treble-8', 'bass']);
assert.equal(audio.length, 3);
for (const [i, abc1] of [S, T].entries()) {
  const solo = parseOnly(abc1)[0];
  assert.deepEqual(notes(audio[i]), notes(solo.setUpAudio({}).tracks[0]), `voix ${i + 1} : notes identiques`);
  assert.deepEqual(words(all, i), words(solo, 0), `voix ${i + 1} : paroles identiques`);
}
const ends = audio.map(t => { const n = notes(t).filter(x => x[1] >= 0).at(-1); return n[1] + n[2]; });
assert.equal(ends[1], ends[2], 'la reprise oubliée par la basse est rétablie : fin commune');
assert.equal(notes(audio[2])[0][1], 3, 'la basse entre après 4 mesures de silence');

const shorter = parseOnly(tutti([{ label: 'A', abc: 'X:1\nM:4/4\nL:1/4\nK:C\nC4|D4|E4|F4|G4|]' }, { label: 'B', abc: 'X:1\nM:4/4\nL:1/4\nK:C\nC4|D4|]' }], 'x', parseOnly))[0];
assert.equal(notes(shorter.setUpAudio({}).tracks[0]).length, 5, 'voix plus courte : complétée par des silences');
console.log('tutti: OK');
