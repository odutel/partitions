// node check.test.mjs : contrôles des transcriptions et reprise des anciennes données
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { check, measures, tidyLyrics, withTitle } from './check.js';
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

// Double barre recopiée dans les paroles (Cantate Domino, mesure 5) : la mesure suivante restait vide
const syl = abc => parseOnly(abc)[0].lines.flatMap(l => l.staff[0].voices[0]).filter(e => e.el_type === 'note').map(e => e.lyric?.[0].syllable ?? null);
const m5 = w => `X:1\nM:3/4\nL:1/16\nK:G\nE12|E12||EEEEE2E2D2D2|\nw: ${w}`;
const want = ['Al', 'ia,', 'al', 'le', 'lu', 'ia', 'al', 'le', 'lu', 'ia.'];
assert.ok(syl(m5('Al- | ia, || al-le-lu-ia al-le-lu-ia. |')).slice(2).every(s => !s), 'le défaut existe bien dans abcjs');
assert.deepEqual(check(parseOnly(m5('Al- | ia, || al-le-lu-ia al-le-lu-ia. |'))[0], 'soprano'), ['mesure 3 sans paroles']);
for (const w of ['Al- | ia, || al-le-lu-ia al-le-lu-ia. |', 'Al-|ia,||al-le-lu-ia al-le-lu-ia.|]', '| Al- | ia, :|: al-le-lu-ia al-le-lu-ia. :|', 'Al- ia, al-le-lu-ia al-le-lu-ia.']) {
  const abc = tidyLyrics(m5(w));
  assert.deepEqual(syl(abc), want, w);
  assert.equal(tidyLyrics(abc), abc, 'stable');
  assert.deepEqual(check(parseOnly(abc)[0], 'soprano'), []);
}
assert.ok(tidyLyrics('E|\nw: ter-ra:|').endsWith('ter-ra:|'), 'ponctuation gardée');
assert.equal(tidyLyrics('X:1\nK:C\nE||F|]'), 'X:1\nK:C\nE||F|]', 'musique intacte');

const titled = withTitle('X:1\nT:Alleluia surrexit\nT:sous-titre\nM:4/4\nK:C\nC4|]\nw: T: a', 'Alleluia 100%');
assert.match(parseOnly(titled)[0].metaText.title, /^Alleluia 100.+$/, 'titre de la bibliothèque'); // abcjs rend « % » par « ％ »
assert.ok(!titled.includes('surrexit') && !titled.includes('sous-titre') && titled.endsWith('w: T: a'));
assert.equal(withTitle(titled, 'Alleluia 100%'), titled, 'stable');
assert.equal(parseOnly(withTitle('X:1\nK:C\nC4|]', 'Ave'))[0].metaText.title, 'Ave', 'titre absent');

const old = { abc: 'X:1', lyrics: [{ n: 0, text: 'Ave' }], voice: 'basse' };
assert.deepEqual(part(old, 'perso'), { abc: 'X:1', lyrics: [{ n: 0, text: 'Ave' }], range: 'basse' }, 'anciennes données reprises');
assert.deepEqual(part(old, 'tenor'), {});
assert.deepEqual(voicesOf(old, [[0, [{ voice: 'basse' }, { voice: 'soprano' }]]]), ['soprano', 'basse'], '« Mon pupitre » masqué quand des voix sont nommées');
assert.deepEqual(voicesOf(old, [[0, [{}]]]), ['perso']);
console.log('check: OK');
