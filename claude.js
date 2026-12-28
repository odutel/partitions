// Code partagé par les paroles et l'écoute : clé API, client Claude, erreurs, découpe des bandes.
import Anthropic, { AuthenticationError, RateLimitError, APIConnectionError, APIError } from './vendor/anthropic/sdk.mjs';
import { get } from './store.js';
import { VOICES, voiceOf, voicesOf } from './parts.js';

export { AuthenticationError };
export const MODEL = 'claude-opus-5-5';
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };

const CLAUDE = { store: 'claudeApiKey', parse: text => parseKey(text) };
// clé de publication sur l'hébergement (api.php), chargée elle aussi depuis un fichier texte
export const PUBLISH = { store: 'publishKey', parse: text => text.replace(/[\s\uFEFF]/g, '').match(/pub-[A-Za-z0-9]{32,}/)?.[0] ?? null };
const keyFile = document.querySelector('#keyFile');
let onKey = null;

// Extrait la clé d'un fichier texte, quels que soient espaces, retours à la ligne, BOM ou texte autour.
export const parseKey = text => text.replace(/[\s﻿]/g, '').match(/sk-ant-[A-Za-z0-9_-]+/)?.[0] ?? null;
export const getKey = (kind = CLAUDE) => localStorage.getItem(kind.store);

// Ouvre le sélecteur Fichiers ; à appeler de façon synchrone dans un toucher, sinon iOS le bloque.
// then(clé) reçoit la clé chargée, ou null si le fichier n'en contient pas.
export function pickKey(then, kind = CLAUDE) {
  onKey = { then, kind };
  keyFile.click();
}

keyFile.onchange = async () => {
  const f = keyFile.files[0], { then, kind } = onKey ?? {};
  keyFile.value = '';
  onKey = null;
  if (!f || !kind) return;
  const k = kind.parse(await f.text());
  if (k) localStorage.setItem(kind.store, k);
  then?.(k);
};

export const newClient = () => new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });

export function explain(e) {
  if (e instanceof RateLimitError) return 'trop de requêtes, réessayez dans une minute';
  if (e instanceof APIConnectionError) return 'pas de connexion Internet';
  if (e instanceof APIError) return `erreur ${e.status ?? ''} de l'API Claude`;
  return e.message;
}

// Découpe les bandes d'une page, de haut en bas, en blocs image pour Claude.
export async function cropBands(score, n, bands) {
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
  return images;
}

// Pages qui ont au moins une bande (de ce pupitre, si voice est donné) : [[n, bands], ...]
export async function bandedPages(score, voice) {
  const pages = [];
  for (let n = 0; n < score.pageCount; n++) {
    const bands = (await get('marks', [score.id, n]))?.bands.filter(b => !voice || voiceOf(b) === voice) ?? [];
    if (bands.length) pages.push([n, bands]);
  }
  return pages;
}

// Remplit une liste déroulante avec les pupitres de la partition ; renvoie celui à afficher (le dernier choisi, sinon le premier).
// extra(pupitres) : choix à ajouter en fin de liste, [[valeur, texte], …].
export async function fillVoices(select, score, text = v => VOICES[v].label, extra = () => []) {
  const voices = voicesOf(score, await bandedPages(score));
  if (!voices.length) voices.push('perso');
  const options = [...voices.map(v => [v, text(v)]), ...extra(voices)];
  select.replaceChildren(...options.map(([v, label]) => new Option(label, v)));
  select.value = options.some(([v]) => v === score.part) ? score.part : voices[0];
  return select.value;
}

// Coût d'une réponse en dollars, au tarif de MODEL (4 $ / 20 $ par million de jetons en entrée / sortie).
export const cost = u => (u.input_tokens * 4 + u.output_tokens * 20) / 1e6;
