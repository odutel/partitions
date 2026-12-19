// Surlignage automatique : detect.js trouve les portées, Claude leur donne un nom de pupitre.
import { get, put } from './store.js';
import { MODEL, FALLBACK, newClient } from './claude.js';
import { findStaves, staffBands } from './detect.js';

export const VOICES = {
  soprano: { label: 'Soprano', color: 'rgba(255, 120, 160, 0.4)' },
  alto: { label: 'Alto', color: 'rgba(255, 190, 60, 0.45)' },
  tenor: { label: 'Ténor', color: 'rgba(90, 200, 120, 0.4)' },
  basse: { label: 'Basse', color: 'rgba(90, 160, 255, 0.4)' },
  autre: { label: 'Autre voix', color: 'rgba(170, 130, 230, 0.4)' },
};

const MAX_PAGES = 60;     // images d'une même requête : reste sous 100 images et 32 Mo
const SEND_W = 1400;      // largeur envoyée : moins de 2000 px de côté, exigé au-delà de 20 images

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['staves', 'missed'],
  properties: {
    staves: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['page', 'staff', 'voice'],
        properties: {
          page: { type: 'integer' },
          staff: { type: 'integer' },
          voice: { type: 'string', enum: [...Object.keys(VOICES), 'instrument'] },
        },
      },
    },
    missed: { type: 'array', items: { type: 'integer' } },
  },
};

const PROMPT = `Ces images sont les pages d'une partition de chœur, dans l'ordre. Un texte « Page N » précède chaque page. Chaque portée détectée porte un numéro rouge dans la marge gauche.
Indique pour chaque portée numérotée de chaque page qui la chante ou la joue :
- soprano, alto, tenor ou basse pour une portée de chœur ;
- autre pour une partie chantée qui n'est aucune de ces quatre voix (soliste, voix d'enfants, portée partagée par plusieurs voix…) ;
- instrument pour le piano, l'orgue, une réduction ou tout autre instrument.
Appuie-toi sur les noms et abréviations en début de système, les clés, les accolades, la présence de paroles et l'ordre des voix. Les noms ne figurent souvent qu'au premier système : suis chaque voix d'un système à l'autre.
Attention : une voix qui se tait peut disparaître d'un système. Ne déduis donc pas la voix de sa seule position.
La détection peut aussi avoir manqué une portée : elle n'a alors aucun numéro. Vérifie chaque système, et ne décale pas les voix suivantes.
Réponds pour toutes les portées numérotées, sans en oublier (staves). Dans missed, donne le numéro de chaque page où une portée chantée n'a pas de numéro (liste vide sinon).`;

async function readStaves(scoreId, n) {
  const { blob } = await get('pages', [scoreId, n]);
  const bmp = await createImageBitmap(blob), { width: w, height: h } = bmp;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(bmp, 0, 0);
  const { data } = cx.getImageData(0, 0, w, h);
  const staves = findStaves(data, w, h), bands = staffBands(data, w, h, staves);

  // copie réduite pour Claude, avec une marge gauche qui porte les numéros
  const r = Math.min(1, SEND_W / w, 1900 / h), margin = 70;
  c.width = Math.round(w * r) + margin;
  c.height = Math.round(h * r);
  cx.fillStyle = '#fff';
  cx.fillRect(0, 0, c.width, c.height);
  cx.drawImage(bmp, margin, 0, c.width - margin, c.height);
  bmp.close();
  cx.fillStyle = '#d00000';
  cx.font = 'bold 34px sans-serif';
  cx.textBaseline = 'middle';
  staves.forEach((s, i) => cx.fillText(i + 1, 8, (s.top + s.bottom) / 2 * r));
  const data64 = c.toDataURL('image/png').split(',')[1];
  c.width = c.height = 0; // libère la mémoire tout de suite (iOS)
  return { bands, image: { type: 'image', source: { type: 'base64', media_type: 'image/png', data: data64 } } };
}

// Remplace les bandes de toute la partition par une bande nommée par portée chantée. Renvoie { sung, total, missed } (missed : pages à compléter).
// Rien n'est écrit tant que la réponse de Claude n'est pas complète.
export async function detectVoices(score, progress) {
  if (score.pageCount > MAX_PAGES) throw new Error(`partition trop longue (plus de ${MAX_PAGES} pages)`);
  const found = [], content = [];
  for (let n = 0; n < score.pageCount; n++) {
    progress(`Recherche des portées : page ${n + 1} / ${score.pageCount}…`);
    const { bands, image } = await readStaves(score.id, n);
    if (bands.length) content.push({ type: 'text', text: `Page ${n + 1} (${bands.length} portées)` }, image);
    found.push(bands);
  }
  const total = found.reduce((s, b) => s + b.length, 0);
  if (!total) throw new Error('aucune portée trouvée sur cette partition');

  progress('Claude nomme les pupitres… (environ une minute)');
  const res = await newClient().beta.messages.stream({
    model: MODEL,
    max_tokens: 32000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    ...FALLBACK,
    messages: [{ role: 'user', content: [...content, { type: 'text', text: PROMPT }] }],
  }).finalMessage();
  if (res.stop_reason === 'refusal') throw new Error('Claude a refusé de lire cette partition');
  if (res.stop_reason === 'max_tokens') throw new Error('réponse de Claude incomplète, réessayez');
  const { staves, missed } = JSON.parse(res.content.filter(b => b.type === 'text').map(b => b.text).join(''));
  const voice = new Map(staves.map(s => [`${s.page}/${s.staff}`, s.voice]));
  const missing = found.flatMap((bands, n) => bands.filter((_, i) => !voice.has(`${n + 1}/${i + 1}`)));
  if (missing.length) throw new Error(`Claude a oublié ${missing.length} portée(s), réessayez`);

  let sung = 0;
  for (const [n, bands] of found.entries()) {
    const named = bands.map((b, i) => ({ ...b, voice: voice.get(`${n + 1}/${i + 1}`) })).filter(b => b.voice !== 'instrument');
    const m = await get('marks', [score.id, n]) ?? { scoreId: score.id, n, strokes: [] };
    await put('marks', { ...m, bands: named });
    sung += named.length;
  }
  return { sung, total, missed: [...new Set(missed)].sort((a, b) => a - b) };
}
