import { put } from './store.js';
import { MODEL, FALLBACK, AuthenticationError, getKey, pickKey, newClient, explain, cropBands, bandedPages, fillVoices } from './claude.js';
import { part } from './parts.js';

const PROMPT = `Ces images sont, dans l'ordre de lecture, des bandes découpées dans une partition de chœur. Chacune couvre la portée d'un seul pupitre et la ligne de paroles qui l'accompagne.
Transcris uniquement les paroles chantées de ce pupitre.
- Recolle les syllabes séparées par des tirets ou des espaces en mots entiers (« ve - rum » devient « verum »).
- Ignore les bouts de portée ou de paroles d'un pupitre voisin qui dépassent en haut ou en bas d'une image.
- Ignore les notes, nuances, indications de tempo, numéros de mesure, titres et noms de pupitres.
- Écris une ligne de texte par image, dans l'ordre des images. S'il y a plusieurs couplets superposés, écris chaque couplet sur sa propre ligne, précédée de son numéro.
- Garde la langue d'origine (latin, français, anglais…) et sa ponctuation.
- Si une image ne contient aucune parole, écris une ligne vide pour elle.
Réponds seulement avec les paroles, sans commentaire.`;

const $ = s => document.querySelector(s);
const view = $('#lyrics'), list = $('#lyricsList'), status = $('#status'), extractBtn = $('#extract');
let score, onClose, voice;

export async function openLyrics(s, close) {
  score = s;
  onClose = close;
  $('#ltitle').textContent = s.title;
  view.hidden = false;
  showKey();
  voice = await fillVoices($('#lyricsPart'), s);
  start();
}

function start() {
  render();
  msg(part(score, voice).lyrics?.length ? '' : 'Touchez « Extraire les paroles ». La bande Pupitre doit couvrir la portée et la ligne de paroles en dessous.');
}

function msg(text) {
  $('#lyricsMsg').textContent = text;
  $('#lyricsMsg').hidden = !text;
}

function showKey() {
  const k = getKey();
  $('#keyInfo').textContent = k ? `Clé …${k.slice(-4)}` : 'Aucune clé';
}

// Après un choix de fichier de clé ; renvoie true si la clé est utilisable.
function keyLoaded(k) {
  if (!k) { msg('Ce fichier ne contient pas de clé Claude (elle commence par sk-ant-).'); return false; }
  showKey();
  msg(`Clé …${k.slice(-4)} chargée. Vous pouvez supprimer le fichier de Dropbox.`);
  return true;
}

function render() {
  const ls = part(score, voice).lyrics ?? [];
  extractBtn.textContent = ls.length ? 'Ré-extraire' : 'Extraire les paroles';
  $('#copy').hidden = !ls.length;
  list.replaceChildren(...ls.map(l => {
    const box = document.createElement('div');
    const h = document.createElement('h2');
    const t = document.createElement('textarea');
    h.textContent = `Page ${l.n + 1}`;
    t.value = l.text;
    t.rows = Math.max(3, l.text.split('\n').length + 1);
    t.onchange = () => { l.text = t.value; put('scores', score); };
    box.append(h, t);
    return box;
  }));
}

// Demande à Claude de lire les paroles des bandes d'une page.
async function readPage(client, n, bands) {
  const images = await cropBands(score, n, bands);
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium' },
    ...FALLBACK,
    messages: [{ role: 'user', content: [...images, { type: 'text', text: PROMPT }] }],
  });
  if (res.stop_reason === 'refusal') throw new Error('Claude a refusé de lire cette page');
  return res.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
}

async function extract() {
  const p = part(score, voice), pages = await bandedPages(score, voice);
  if (!pages.length) return msg('Surlignez d\'abord votre pupitre avec l\'outil Pupitre, en couvrant la portée et la ligne de paroles.');

  const client = newClient();
  const byPage = new Map((p.lyrics ?? []).map(l => [l.n, l])); // une page en échec garde son ancien texte
  const errors = [];
  extractBtn.disabled = $('#lyricsPart').disabled = $('#lyricsBack').disabled = true;
  status.hidden = false;
  msg('');
  try {
    for (const [i, [n, bands]] of pages.entries()) {
      status.textContent = `Lecture des paroles : page ${i + 1} / ${pages.length}…`;
      try {
        byPage.set(n, { n, text: await readPage(client, n, bands) });
      } catch (e) {
        if (e instanceof AuthenticationError) return msg('Clé refusée par Claude : touchez « Charger la clé » et choisissez un fichier avec une clé valide.');
        errors.push(`page ${n + 1} : ${explain(e)}`);
      }
    }
    p.lyrics = [...byPage.values()].sort((a, b) => a.n - b.n);
    await put('scores', score);
    render();
    msg(errors.length ? `Pas pu lire ${errors.join(' ; ')}` : '');
  } finally {
    status.hidden = true;
    extractBtn.disabled = $('#lyricsPart').disabled = $('#lyricsBack').disabled = false;
  }
}

extractBtn.onclick = () => {
  if (getKey()) return extract();
  pickKey(k => { if (keyLoaded(k)) extract(); });
};
$('#loadKey').onclick = () => pickKey(keyLoaded);

$('#lyricsPart').onchange = e => { voice = score.part = e.target.value; put('scores', score); start(); };

$('#copy').onclick = async () => {
  await navigator.clipboard.writeText(part(score, voice).lyrics.map(l => l.text).join('\n\n'));
  msg('Paroles copiées.');
};

$('#lyricsBack').onclick = () => { view.hidden = true; onClose(); };
