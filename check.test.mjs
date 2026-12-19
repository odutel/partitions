// node check.test.mjs : contrôles des transcriptions et reprise des anciennes données
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { check, measures } from './check.js';
import { part, voicesOf } from './parts.js';

const { parseOnly } = createRequire(import.meta.url)('./vendor/abcjs/abcjs-basic-min.js');
const tune = (body, head = 'M:4/4\nL:1/4\nK:C') => parseOnly(`X:1\n${head}\n${body}`)[0];
const ok = (body, voice, others, head) => check(tune(body, head), voice, others);

assert.deepEqual(ok('C D E F|G4|(3GAB c2|z4|]', 'soprano'), [], 'juste, avec triolet');
assert.deepEqual(ok('G|C D E F|G4|c3|]', 'soprano'), [], 'levée et dernière mesure courte');
assert.deepEqual(ok('C D E F|G3:|G|c4|d4|]', 'soprano'), [], 'mesure coupée par une reprise');
assert.deepEqual(ok('C D E F|[M:3/4]G3|c3|]', 'soprano'), [], 'changement de mesure');
assert.deepEqual(ok('C D E F|G4|\nw: a b c d e\nG4|A4|]', 'soprano'), [], 'plusieurs lignes et paroles');
assert.deepEqual(ok('C D E F|G5|c3|d4|]', 'soprano'), ['mesure 2 trop longue', 'mesure 3 trop courte']);
assert.deepEqual(ok('G|C D E F|G5|d4|]', 'soprano'), ['mesure 2 trop longue'], 'la levée ne compte pas');
assert.equal(measures(tune('C4|Z3|C4|]')).length, 5, 'silence de 3 mesures');
assert.deepEqual(ok('C D E F|G4|]', 'soprano', [3, 3, 2]), ['2 mesures, contre 3 pour les autres pupitres']);
assert.deepEqual(ok("C D E F|c'' G3|]", 'soprano'), ['mesure 2 : note hors de la voix']);
assert.deepEqual(ok('c d e f|]', 'tenor', [], 'M:4/4\nL:1/4\nK:C clef=treble-8'), [], 'ténor en clé octaviée');
assert.deepEqual(ok('c d e f|]', 'basse', [], 'M:4/4\nL:1/4\nK:C clef=bass').length, 1, 'basse écrite trop haut');

const old = { abc: 'X:1', lyrics: [{ n: 0, text: 'Ave' }], voice: 'basse' };
assert.deepEqual(part(old, 'perso'), { abc: 'X:1', lyrics: [{ n: 0, text: 'Ave' }], range: 'basse' }, 'anciennes données reprises');
assert.deepEqual(part(old, 'tenor'), {});
assert.deepEqual(voicesOf(old, [[0, [{ voice: 'basse' }, { voice: 'soprano' }]]]), ['soprano', 'basse', 'perso']);
console.log('check: OK');
