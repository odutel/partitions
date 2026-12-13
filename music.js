// Vue « Écouter » : Claude transcrit le pupitre surligné en notation ABC, abcjs l'affiche et la joue.
// abcjs est chargé par <script> (UMD) et exposé en window.ABCJS.
import { put } from './store.js';
import { MODEL, FALLBACK, AuthenticationError, getKey, pickKey, newClient, explain, cropBands, bandedPages } from './claude.js';

const SOUNDFONT = new URL('./vendor/soundfont/', location.href).href; // abcjs ajoute « <instrument>-mp3/<note>.mp3 »
const PROGRAM = 0;      // 0 = piano. Pour un autre instrument (52 = choir_aahs), copier ses notes dans vendor/soundfont/.
const MAX_IMAGES = 90;  // l'API accepte 100 images par requête

const prompt = voice => `Ces images sont, dans l'ordre de lecture, des bandes découpées dans une partition de chœur. Chacune couvre la portée d'un seul pupitre (avec sa ligne de paroles). Un texte « Page N » précède les bandes de chaque page.
Transcris en notation ABC (standard 2.1) la ligne mélodique de ce pupitre, pour qu'elle puisse être jouée.
- En-têtes : X:1, T:, M: (mesure), L:1/8, Q: (tempo indiqué, sinon une valeur raisonnable comme 1/4=80), puis K: avec la tonalité de l'armure et la clé (clef=treble, clef=bass, ou clef=treble-8 pour une clé de sol octaviée de ténor).
- Hauteurs exactes à l'octave près, en tenant compte de la clé, de l'armure et des altérations accidentelles (valables jusqu'à la fin de la mesure).
- Durées exactes : notes pointées, silences (z), liaisons de prolongation (-), triolets ((3), levée éventuelle. Chaque mesure complète doit totaliser la durée indiquée par la mesure.
- Indique les changements de mesure, de tonalité ou de tempo à l'endroit où ils apparaissent.
- Une ligne ABC par bande, avec les barres de mesure et les reprises (|: :|) si présentes.
- Si la portée contient deux voix (hampes vers le haut et vers le bas), ne transcris que la voix ${voice === 'basse' ? 'basse (hampes vers le bas)' : 'haute (hampes vers le haut)'}.
- N'inclus ni paroles ni accords.
Réponds uniquement avec le code ABC, sans commentaire.`;

const $ = s => document.querySelector(s);
const view = $('#music'), status = $('#status'), btn = $('#transcribe'), abcText = $('#abcText');
let score, onClose, controller;

export function openMusic(s, close) {
  score = s;
  onClose = close;
  $('#mtitle').textContent = s.title;
  $('#voice').value = s.voice ?? 'haute';
  view.hidden = false;
  show();
}

// Garde seulement le code ABC si Claude l'a entouré d'un bloc ```.
export const cleanAbc = text => (text.match(/```(?:abc)?[^\n]*\n([\s\S]*?)```/)?.[1] ?? text).trim();

function msg(text) {
  $('#musicMsg').textContent = text;
  $('#musicMsg').hidden = !text;
}

function show() {
  const abc = score.abc ?? '';
  btn.textContent = abc ? 'Re-transcrire' : 'Transcrire les notes';
  abcText.value = abc;
  $('#musicBody').hidden = !abc;
  // Lecteur recréé à chaque notation : setTune() d'abcjs garde sinon le son de la partition précédente.
  stopPlayer();
  if (!abc) return msg('Touchez « Transcrire les notes ». Le pupitre doit être surligné avec l\'outil Pupitre. Vérifiez ensuite la partition transcrite : l\'IA peut se tromper de note ou de rythme.');
  const visual = ABCJS.renderAbc('abcScore', abc, { responsive: 'resize', add_classes: true })[0];
  const warnings = visual.warnings?.length ?? 0;
  msg(warnings ? `Notation à vérifier : ${warnings} avertissement(s). Corrigez les notes si besoin.` : '');
  controller = new ABCJS.synth.SynthController();
  controller.load('#abcPlayer', cursor, { displayPlay: true, displayProgress: true, displayWarp: true, displayRestart: true, displayLoop: true });
  Promise.resolve(controller.setTune(visual, false, { soundFontUrl: SOUNDFONT, program: PROGRAM }))
    .catch(e => msg(`Son indisponible : ${e?.message ?? e}`));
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

async function transcribe() {
  const pages = await bandedPages(score);
  if (!pages.length) return msg('Surlignez d\'abord votre pupitre avec l\'outil Pupitre.');
  if (pages.reduce((s, [, b]) => s + b.length, 0) > MAX_IMAGES) return msg(`Trop de bandes (plus de ${MAX_IMAGES}) : retirez-en quelques-unes.`);

  const voice = $('#voice').value;
  btn.disabled = true;
  status.hidden = false;
  msg('');
  try {
    const content = [];
    for (const [i, [n, bands]] of pages.entries()) {
      status.textContent = `Préparation : page ${i + 1} / ${pages.length}…`;
      content.push({ type: 'text', text: `Page ${n + 1}` }, ...await cropBands(score, n, bands));
    }
    content.push({ type: 'text', text: prompt(voice) });
    status.textContent = 'Transcription des notes… (une à deux minutes)';
    // Streaming : la réponse peut être longue sur plusieurs pages.
    const res = await newClient().beta.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      output_config: { effort: 'high' },
      ...FALLBACK,
      messages: [{ role: 'user', content }],
    }).finalMessage();
    if (res.stop_reason === 'refusal') throw new Error('Claude a refusé de lire cette partition');
    if (res.stop_reason === 'max_tokens') throw new Error('partition trop longue : surlignez moins de pages');
    const abc = cleanAbc(res.content.filter(b => b.type === 'text').map(b => b.text).join(''));
    if (!/^K:/m.test(abc)) throw new Error('la réponse ne contient pas de notation ABC');
    score.abc = abc;
    score.voice = voice;
    await put('scores', score);
    show();
  } catch (e) {
    msg(e instanceof AuthenticationError
      ? 'Clé refusée par Claude : chargez une clé valide depuis la vue Paroles (« Charger la clé »).'
      : `Transcription impossible : ${explain(e)}`);
  } finally {
    status.hidden = true;
    btn.disabled = false;
  }
}

btn.onclick = () => {
  if (getKey()) return transcribe();
  pickKey(k => k ? transcribe() : msg('Ce fichier ne contient pas de clé Claude (elle commence par sk-ant-).'));
};

$('#abcUpdate').onclick = async () => {
  score.abc = abcText.value.trim();
  await put('scores', score);
  show();
};

$('#musicBack').onclick = () => {
  stopPlayer();
  view.hidden = true;
  onClose();
};
