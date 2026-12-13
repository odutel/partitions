import Anthropic, { AuthenticationError, RateLimitError, APIConnectionError, APIError } from './vendor/anthropic/sdk.mjs';
import { get, put } from './store.js';

const MODEL = 'claude-opus-5-5';
const KEY = 'claudeApiKey';
const PROMPT = `Ces images sont, dans l'ordre de lecture, des bandes découpées dans une partition de chœur. Chacune couvre la portée d'un seul pupitre et la ligne de paroles qui l'accompagne.
Transcris uniquement les paroles chantées de ce pupitre.
- Recolle les syllabes séparées par des tirets ou des espaces en mots entiers (« ve - rum » devient « verum »).
- Ignore les notes, nuances, indications de tempo, numéros de mesure, titres et noms de pupitres.
- Écris une ligne de texte par image, dans l'ordre des images. S'il y a plusieurs couplets superposés, écris chaque couplet sur sa propre ligne, précédée de son numéro.
- Garde la langue d'origine (latin, français, anglais…) et sa ponctuation.
- Si une image ne contient aucune parole, écris une ligne vide pour elle.
Réponds seulement avec les paroles, sans commentaire.`;

const $ = s => document.querySelector(s);
const view = $('#lyrics'), list = $('#lyricsList'), status = $('#status'), keyFile = $('#keyFile'), extractBtn = $('#extract');
let score, onClose, pendingExtract = false;

export function openLyrics(s, close) {
  score = s;
  onClose = close;
  $('#ltitle').textContent = s.title;
  view.hidden = false;
  showKey();
  render();
  msg(score.lyrics?.length ? '' : 'Touchez « Extraire les paroles ». La bande Pupitre doit couvrir la portée et la ligne de paroles en dessous.');
}

// Extrait la clé d'un fichier texte, quels que soient espaces, retours à la ligne, BOM ou texte autour.
export const parseKey = text => text.replace(/[\s﻿]/g, '').match(/sk-ant-[A-Za-z0-9_-]+/)?.[0] ?? null;

function msg(text) {
  $('#lyricsMsg').textContent = text;
  $('#lyricsMsg').hidden = !text;
}

function showKey() {
  const k = localStorage.getItem(KEY);
  $('#keyInfo').textContent = k ? `Clé …${k.slice(-4)}` : 'Aucune clé';
}

function render() {
  const ls = score.lyrics ?? [];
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

function explain(e) {
  if (e instanceof RateLimitError) return 'trop de requêtes, réessayez dans une minute';
  if (e instanceof APIConnectionError) return 'pas de connexion Internet';
  if (e instanceof APIError) return `erreur ${e.status ?? ''} de l'API Claude`;
  return e.message;
}

// Découpe chaque bande de la page et demande à Claude d'en lire les paroles.
async function readPage(client, n, bands) {
  const { blob } = await get('pages', [score.id, n]);
  const bmp = await createImageBitmap(blob);
  const images = [];
  for (const b of [...bands].sort((a, c) => a.y1 - c.y1)) {
    const y = Math.max(0, Math.floor(b.y1 * bmp.height));
    const h = Math.min(bmp.height - y, Math.ceil((b.y2 - b.y1) * bmp.height));
    if (h < 4) continue;
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = h;
    c.getContext('2d').drawImage(bmp, 0, y, bmp.width, h, 0, 0, bmp.width, h);
    images.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: c.toDataURL('image/png').split(',')[1] } });
    c.width = c.height = 0;
  }
  bmp.close();
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [{ role: 'user', content: [...images, { type: 'text', text: PROMPT }] }],
  });
  if (res.stop_reason === 'refusal') throw new Error('Claude a refusé de lire cette page');
  return res.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
}

async function extract() {
  const pages = [];
  for (let n = 0; n < score.pageCount; n++) {
    const m = await get('marks', [score.id, n]);
    if (m?.bands.length) pages.push([n, m.bands]);
  }
  if (!pages.length) return msg('Surlignez d\'abord votre pupitre avec l\'outil Pupitre, en couvrant la portée et la ligne de paroles.');

  const client = new Anthropic({ apiKey: localStorage.getItem(KEY), dangerouslyAllowBrowser: true });
  const byPage = new Map((score.lyrics ?? []).map(l => [l.n, l])); // une page en échec garde son ancien texte
  const errors = [];
  extractBtn.disabled = true;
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
    score.lyrics = [...byPage.values()].sort((a, b) => a.n - b.n);
    await put('scores', score);
    render();
    msg(errors.length ? `Pas pu lire ${errors.join(' ; ')}` : '');
  } finally {
    status.hidden = true;
    extractBtn.disabled = false;
  }
}

extractBtn.onclick = () => {
  if (localStorage.getItem(KEY)) return extract();
  pendingExtract = true;
  keyFile.click(); // synchrone dans le geste : sinon iOS bloque le sélecteur
};

$('#loadKey').onclick = () => keyFile.click();
keyFile.onchange = async () => {
  const f = keyFile.files[0];
  keyFile.value = '';
  if (!f) return;
  const k = parseKey(await f.text());
  if (!k) return msg('Ce fichier ne contient pas de clé Claude (elle commence par sk-ant-).');
  localStorage.setItem(KEY, k);
  showKey();
  msg(`Clé …${k.slice(-4)} chargée. Vous pouvez supprimer le fichier de Dropbox.`);
  if (pendingExtract) { pendingExtract = false; extract(); }
};

$('#copy').onclick = async () => {
  await navigator.clipboard.writeText(score.lyrics.map(l => l.text).join('\n\n'));
  msg('Paroles copiées.');
};

$('#lyricsBack').onclick = () => { view.hidden = true; onClose(); };
