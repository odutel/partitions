// Vue « Écouter » : Claude transcrit le pupitre surligné en notation ABC, abcjs l'affiche et la joue.
// abcjs est chargé par <script> (UMD) et exposé en window.ABCJS.
import { put } from './store.js';
import { MODEL, FALLBACK, AuthenticationError, getKey, pickKey, newClient, explain, cropBands, bandedPages, fillVoices, cost } from './claude.js';
import { VOICES, part, voicesOf } from './parts.js';
import { tutti } from './tutti.js';
import { check, measures, tidyLyrics, withTitle } from './check.js';

const SOUNDFONT = new URL('./vendor/soundfont/', location.href).href; // abcjs ajoute « <instrument>-mp3/<note>.mp3 »
const PROGRAM = 0;      // 0 = piano. Pour un autre instrument (52 = choir_aahs), copier ses notes dans vendor/soundfont/.
const MAX_IMAGES = 90;  // l'API accepte 100 images par requête

const prompt = (name, range) => `Ces images sont, dans l'ordre de lecture, des bandes découpées dans une partition de chœur. Chacune couvre la portée d'un seul pupitre (avec sa ligne de paroles). Un texte « Page N » précède les bandes de chaque page.${name ? ` Pupitre : ${name}.` : ''} Si un bout de portée ou de paroles d'un pupitre voisin dépasse en haut ou en bas d'une image, ignore-le.
Transcris en notation ABC (standard 2.1) la ligne mélodique de ce pupitre, pour qu'elle puisse être jouée.
- En-têtes : X:1, M: (mesure), L:1/8, Q: (tempo indiqué, sinon une valeur raisonnable comme 1/4=80), puis K: avec la tonalité de l'armure et la clé (clef=treble, clef=bass, ou clef=treble-8 pour une clé de sol octaviée de ténor).
- Hauteurs exactes à l'octave près, en tenant compte de la clé, de l'armure et des altérations accidentelles (valables jusqu'à la fin de la mesure).
- Durées exactes : notes pointées, silences (z), liaisons de prolongation (-), triolets ((3), levée éventuelle. Chaque mesure complète doit totaliser la durée indiquée par la mesure.
- Indique les changements de mesure, de tonalité ou de tempo à l'endroit où ils apparaissent.
- Une ligne ABC par bande, avec les barres de mesure et les reprises (|: :|) si présentes.
- Si la portée contient deux voix (hampes vers le haut et vers le bas), ne transcris que la voix ${range === 'basse' ? 'basse (hampes vers le bas)' : 'haute (hampes vers le haut)'}.
- N'inclus ni paroles ni accords.
Réponds uniquement avec le code ABC, sans commentaire.`;

const lyricsPrompt = (abc, ref) => `Voici la transcription ABC de ce pupitre. Les images ci-dessus sont les bandes de la partition d'origine, dans l'ordre (une ligne de musique ABC par bande).
Ajoute les paroles sous les notes : après chaque ligne de musique, ajoute une ligne « w: » qui attribue une syllabe à chaque note, en suivant exactement la position des syllabes sous les notes dans les images.
- Sépare les syllabes d'un même mot par « - » et les mots par une espace.
- Mélisme (une syllabe tenue sur plusieurs notes) : « _ » pour chaque note supplémentaire.
- Note sans parole : « * ». Respecte les règles d'alignement ABC 2.1 (notes liées, notes d'agrément, silences).
- Mets un seul « | » dans la ligne w: à chaque barre de mesure, même si la musique porte une double barre ou une reprise (jamais « || », « |] » ni « |: »). Pas de « | » en début de ligne.
- Plusieurs couplets superposés : une ligne « w: » par couplet, dans l'ordre.
- Ne modifie aucune ligne de musique ni d'en-tête : recopie-les à l'identique, ajoute seulement les lignes w:.
${ref ? `Paroles de référence, déjà vérifiées (respecte leur orthographe) :\n${ref}\n` : ''}
Transcription ABC :
${abc}

Réponds uniquement avec le code ABC complet.`;

const $ = s => document.querySelector(s);
const view = $('#music'), status = $('#status'), btn = $('#transcribe'), lyrBtn = $('#lyricsAbc'), abcText = $('#abcText');
const allBtn = $('#transcribeAll'), partSel = $('#part'), checked = $('#checked');
let score, onClose, controller, voice, spent = 0;

export async function openMusic(s, close) {
  score = s;
  onClose = close;
  $('#mtitle').textContent = s.title;
  view.hidden = false;
  await fillList();
  show();
}

const state = p => p.checked ? ' ✓ vérifié' : p.abc ? ' · à vérifier' : ' · à transcrire';
const TOGETHER = 'ensemble'; // choix d'écoute, pas un pupitre : rien n'est enregistré sous ce nom
const transcribed = () => Object.keys(VOICES).filter(v => v !== 'perso' && part(score, v).abc);
const fillList = async () => {
  voice = await fillVoices(partSel, score, v => VOICES[v].label + state(part(score, v)),
    () => transcribed().length > 1 ? [[TOGETHER, 'Ensemble (choisir les pupitres)']] : []);
};
const hasLyrics = abc => /^\s*w:/m.test(abc);

// Garde seulement le code ABC si Claude l'a entouré d'un bloc ```.
export const cleanAbc = text => (text.match(/```(?:abc)?[^\n]*\n([\s\S]*?)```/)?.[1] ?? text).trim();

function msg(text) {
  $('#musicMsg').textContent = text;
  $('#musicMsg').hidden = !text;
}

// Titre et barres remis en ordre ; enregistré si la partition a été renommée ou si la transcription est plus ancienne.
function tidy(p) {
  const abc = p.abc ? withTitle(tidyLyrics(p.abc), score.title) : '';
  if (p.abc && abc !== p.abc) { p.abc = abc; put('scores', score); }
  return abc;
}

function show() {
  const all = voice === TOGETHER;
  for (const el of [btn, $('#voice'), $('#checkedBox'), $('#musicBody details')]) el.hidden = all;
  $('#together').hidden = !all;
  if (all) return showTogether();
  const p = part(score, voice), abc = p.abc ? tidy(p) : '';
  $('#voice').value = p.range ?? 'haute';
  checked.checked = !!p.checked;
  btn.textContent = abc ? 'Re-transcrire' : 'Transcrire les notes';
  lyrBtn.hidden = !abc;
  lyrBtn.textContent = hasLyrics(abc) ? 'Replacer les paroles' : 'Paroles sous les notes';
  abcText.value = abc;
  $('#musicBody').hidden = !abc;
  if (!abc) stopPlayer();
  if (!abc) return msg('Touchez « Transcrire les notes ». Le pupitre doit être surligné avec l\'outil Pupitre. Vérifiez ensuite la partition transcrite : l\'IA peut se tromper de note ou de rythme.');
  const bad = problems(play(abc));
  msg(bad.length ? `À contrôler : ${bad.slice(0, 5).join(' ; ')}${bad.length > 5 ? ` ; et ${bad.length - 5} autre(s)` : ''}.` : '');
}

// Pupitres cochés joués ensemble. Refusé tant qu'une mesure est fausse : les voix se décaleraient.
function showTogether() {
  lyrBtn.hidden = true;
  $('#musicBody').hidden = false;
  const names = transcribed();
  score.together = (score.together ?? names).filter(v => names.includes(v));
  $('#together').replaceChildren(...names.map(v => {
    const label = document.createElement('label'), box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = score.together.includes(v);
    box.onchange = () => {
      score.together = names.filter(n => n === v ? box.checked : score.together.includes(n));
      put('scores', score);
      showTogether();
    };
    label.append(box, ` ${VOICES[v].label}`);
    return label;
  }));
  const chosen = score.together, parts = chosen.map(v => ({ label: VOICES[v].label, abc: tidy(part(score, v)) }));
  const tunes = parts.map(p => ABCJS.parseOnly(p.abc)[0]), counts = tunes.map(t => measures(t).length);
  const wrong = chosen.flatMap((v, i) => check(tunes[i], v).filter(x => / trop /.test(x)).map(x => `${VOICES[v].label} ${x}`));
  if (new Set(counts).size > 1) wrong.unshift(`nombres de mesures différents (${chosen.map((v, i) => `${VOICES[v].label} ${counts[i]}`).join(', ')})`);
  if (!chosen.length || wrong.length) {
    stopPlayer();
    $('#abcScore').replaceChildren();
    return msg(chosen.length
      ? `Corrigez d'abord : ${wrong.slice(0, 5).join(' ; ')}${wrong.length > 5 ? ` ; et ${wrong.length - 5} autre(s)` : ''}. Sinon les voix se décaleraient.`
      : 'Cochez les pupitres à écouter ensemble.');
  }
  const visual = play(tutti(parts, score.title, ABCJS.parseOnly));
  const unchecked = chosen.filter(v => !part(score, v).checked).map(v => VOICES[v].label);
  msg([
    visual.warnings?.length && `${visual.warnings.length} erreur(s) de notation.`,
    unchecked.length && `Pas encore vérifié : ${unchecked.join(', ')}.`,
  ].filter(Boolean).join(' '));
}

// Affiche la notation et prépare sa lecture. Lecteur recréé à chaque fois : setTune() d'abcjs garde sinon le son précédent.
function play(abc) {
  stopPlayer();
  const visual = ABCJS.renderAbc('abcScore', abc, { responsive: 'resize', add_classes: true })[0];
  controller = new ABCJS.synth.SynthController();
  controller.load('#abcPlayer', cursor, { displayPlay: true, displayProgress: true, displayWarp: true, displayRestart: true, displayLoop: true });
  Promise.resolve(controller.setTune(visual, false, { soundFontUrl: SOUNDFONT, program: PROGRAM }))
    .catch(e => msg(`Son indisponible : ${e?.message ?? e}`));
  return visual;
}

function problems(visual) {
  const bad = check(visual, voice, Object.entries(score.parts)
    .filter(([v, p]) => v !== voice && v !== 'perso' && p.abc).map(([, p]) => measures(ABCJS.parseOnly(p.abc)[0]).length));
  const warnings = visual.warnings?.length ?? 0;
  return warnings ? [`${warnings} erreur(s) de notation`, ...bad] : bad;
}

// Arrête le son en cours et oublie l'ancien lecteur.
function stopPlayer() {
  controller?.destroy();
  controller = null;
  $('#abcPlayer').replaceChildren();
}

// Tête de lecture : une barre verticale dans le SVG de la partition, et la note jouée en couleur.
const cursor = {
  line: () => {
    const svg = $('#abcScore svg');
    let l = svg?.querySelector('.abcjs-cursor'); // le SVG est recréé à chaque mise à jour
    if (svg && !l) {
      l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      l.setAttribute('class', 'abcjs-cursor');
      svg.appendChild(l);
    }
    return l;
  },
  clear: () => document.querySelectorAll('#abcScore .playing').forEach(e => e.classList.remove('playing')),
  onStart() { cursor.line(); },
  onEvent(ev) {
    if (ev.measureStart && ev.left === null) return; // simple début de mesure, sans note
    cursor.clear();
    for (const note of ev.elements ?? []) for (const el of note) el.classList.add('playing');
    const l = cursor.line(), x = ev.left - 2;
    if (!l) return;
    for (const [k, v] of Object.entries({ x1: x, x2: x, y1: ev.top, y2: ev.top + ev.height })) l.setAttribute(k, v);
    l.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // suit la lecture sur les longues partitions
  },
  onFinished() {
    cursor.clear();
    cursor.line()?.setAttribute('y2', cursor.line().getAttribute('y1') ?? 0); // barre masquée en fin de lecture
  },
};

// Envoie toutes les bandes (chaque page précédée de « Page N »), puis la consigne ; renvoie l'ABC de la réponse.
async function askAbc(v, instructions, waitText) {
  const pages = await bandedPages(score, v);
  if (!pages.length) throw new Error('surlignez d\'abord ce pupitre avec l\'outil Pupitre');
  if (pages.reduce((s, [, b]) => s + b.length, 0) > MAX_IMAGES) throw new Error(`trop de bandes (plus de ${MAX_IMAGES}) : retirez-en quelques-unes`);
  const content = [];
  for (const [i, [n, bands]] of pages.entries()) {
    status.textContent = `Préparation : page ${i + 1} / ${pages.length}…`;
    content.push({ type: 'text', text: `Page ${n + 1}` }, ...await cropBands(score, n, bands));
  }
  content.push({ type: 'text', text: instructions });
  status.textContent = waitText;
  // Streaming : la réponse peut être longue sur plusieurs pages.
  const res = await newClient().beta.messages.stream({
    model: MODEL,
    max_tokens: 32000,
    output_config: { effort: 'high' },
    ...FALLBACK,
    messages: [{ role: 'user', content }],
  }).finalMessage();
  spent += cost(res.usage);
  if (res.stop_reason === 'refusal') throw new Error('Claude a refusé de lire cette partition');
  if (res.stop_reason === 'max_tokens') throw new Error('partition trop longue : surlignez moins de pages');
  const abc = cleanAbc(res.content.filter(b => b.type === 'text').map(b => b.text).join(''));
  if (!/^K:/m.test(abc)) throw new Error('la réponse ne contient pas de notation ABC');
  return abc;
}

// Vue bloquée pendant une requête (la partition ne doit pas changer) ; erreurs affichées dans la vue.
async function run(label, task) {
  const controls = [btn, lyrBtn, allBtn, partSel, checked, $('#musicBack'), $('#abcUpdate')];
  for (const c of controls) c.disabled = true;
  status.hidden = false;
  msg('');
  spent = 0;
  const lock = await navigator.wakeLock?.request('screen').catch(() => null); // l'iPad en veille couperait la requête
  let note = '';
  try {
    await task();
  } catch (e) {
    note = e instanceof AuthenticationError
      ? 'Clé refusée par Claude : chargez une clé valide depuis la vue Paroles (« Charger la clé »).'
      : `${label} impossible : ${explain(e)}.`;
  } finally {
    lock?.release();
    for (const c of controls) c.disabled = false;
    status.hidden = true;
  }
  await fillList();
  show();
  if (spent) note += ` Coût de l'opération : environ ${spent.toFixed(2).replace('.', ',')} $.`;
  if (note) msg(`${note.trim()} ${$('#musicMsg').textContent}`.trim());
}

async function transcribe(v, range, say) {
  const name = v === 'perso' || v === 'autre' ? '' : VOICES[v].label;
  const abc = await askAbc(v, prompt(name, range), say);
  Object.assign(part(score, v), { abc, range, placed: false, checked: false });
  await put('scores', score);
}

// L'ABC sans titre, lignes de paroles ni espaces : sert à vérifier que Claude n'a touché aucune note.
const musicOnly = abc => abc.split('\n').filter(l => !/^\s*[wWT]:/.test(l)).map(l => l.replace(/\s+/g, '')).filter(Boolean).join('\n');

async function addLyrics(v, say) {
  const p = part(score, v);
  const notes = p.abc.split('\n').filter(l => !/^\s*[wW]:/.test(l)).join('\n'); // anciennes paroles retirées
  const ref = (p.lyrics ?? []).map(l => l.text).join('\n');
  const abc = await askAbc(v, lyricsPrompt(notes, ref), say);
  if (musicOnly(abc) !== musicOnly(notes)) throw new Error('Claude a modifié des notes en posant les paroles. Rien n\'a été changé : réessayez');
  Object.assign(p, { abc: tidyLyrics(abc), placed: true, checked: false });
  await put('scores', score);
}

// Notes puis paroles de chaque pupitre surligné, en parallèle. Ce qui est déjà fait n'est pas refait.
async function transcribeAll() {
  const pages = await bandedPages(score);
  const banded = voicesOf({ parts: {} }, pages); // seulement les pupitres surlignés
  const todo = banded.filter(v => { const p = part(score, v); return !p.abc || !(p.placed || hasLyrics(p.abc)); });
  if (!banded.length) return msg('Surlignez d\'abord les pupitres : bouton « Détecter » de la partition.');
  if (!todo.length) return msg('Tous les pupitres surlignés sont déjà transcrits.');
  const names = todo.map(v => VOICES[v].label).join(', ');
  if (!confirm(`Transcrire : ${names} ?\n\nDeux requêtes payantes au plus par pupitre. Gardez l'app ouverte pendant l'opération.`)) return;
  await run('Transcription', async () => {
    let done = 0;
    const errors = [], say = () => `Transcription de ${todo.length} pupitre(s) : ${done} terminé(s)… (quelques minutes)`;
    const results = await Promise.allSettled(todo.map(async v => {
      try {
        if (!part(score, v).abc) await transcribe(v, part(score, v).range ?? 'haute', say());
        await addLyrics(v, say());
      } catch (e) {
        if (e instanceof AuthenticationError) throw e;
        errors.push(`${VOICES[v].label} : ${explain(e)}`);
      }
      done++;
      status.textContent = say();
    }));
    const refused = results.find(r => r.status === 'rejected'); // attendu jusqu'au bout : aucune requête ne reste en cours
    if (refused) throw refused.reason;
    if (errors.length) throw new Error(`${errors.join(' ; ')}. Touchez « Tout transcrire » pour reprendre ce qui manque`);
  });
}

// Ces actions demandent une clé ; sans clé, ouvrir le sélecteur dans le même toucher (iOS).
const withKey = action => () => {
  if (getKey()) return action();
  pickKey(k => k ? action() : msg('Ce fichier ne contient pas de clé Claude (elle commence par sk-ant-).'));
};
btn.onclick = withKey(() => run('Transcription', () => transcribe(voice, $('#voice').value, 'Transcription des notes… (une à deux minutes)')));
lyrBtn.onclick = withKey(() => run('Pose des paroles', () => addLyrics(voice, 'Pose des paroles sous les notes… (une à deux minutes)')));
allBtn.onclick = withKey(transcribeAll);

partSel.onchange = () => {
  voice = score.part = partSel.value;
  put('scores', score);
  show();
};

checked.onchange = async () => {
  part(score, voice).checked = checked.checked;
  await put('scores', score);
  await fillList();
};

$('#abcUpdate').onclick = async () => {
  part(score, voice).abc = abcText.value.trim(); // correction à la main : « Vérifié » reste tel quel
  await put('scores', score);
  await fillList();
  show();
};

$('#musicBack').onclick = () => {
  stopPlayer();
  view.hidden = true;
  onClose();
};
