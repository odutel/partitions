// Sauvegarde / restauration de toute la bibliothèque dans un seul fichier .partitions.
// Format : "PARTBK01" | uint32 LE longueur de l'en-tête | en-tête JSON | blobs des pages bout à bout.
// Pas de base64 : les pages restent des blobs, sans grosse chaîne en mémoire sur l'iPad.
// La clé API n'y est jamais mise : le fichier finit dans Dropbox.
import { all, put, deleteScore } from './store.js';

const MAGIC = 'PARTBK01';
const VERSION = 1;
export const BAD_FILE = 'Ce fichier n\'est pas une sauvegarde Partitions.';

// pages : [{ meta, blob }] ; les offsets sont calculés ici.
export function pack(header, pages) {
  let offset = 0;
  const index = pages.map(({ meta, blob }) => {
    const e = { ...meta, offset, size: blob.size, type: blob.type };
    offset += blob.size;
    return e;
  });
  const json = new TextEncoder().encode(JSON.stringify({ ...header, version: VERSION, pages: index }));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, json.length, true);
  return new Blob([MAGIC, len, json, ...pages.map(p => p.blob)], { type: 'application/octet-stream' });
}

// Renvoie l'en-tête et page(entrée) → Blob de la page ; erreur BAD_FILE si ce n'est pas une sauvegarde.
export async function unpack(blob) {
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (head.length < 12 || new TextDecoder().decode(head.subarray(0, 8)) !== MAGIC) throw new Error(BAD_FILE);
  const len = new DataView(head.buffer).getUint32(8, true);
  let header;
  try { header = JSON.parse(await blob.slice(12, 12 + len).text()); } catch { throw new Error(BAD_FILE); }
  if (header?.version !== VERSION || !Array.isArray(header.scores) || !Array.isArray(header.pages)) throw new Error(BAD_FILE);
  const base = 12 + len;
  return { header, page: e => blob.slice(base + e.offset, base + e.offset + e.size, e.type) };
}

export async function exportAll(settings) {
  const [scores, pages, marks] = await Promise.all([all('scores'), all('pages'), all('marks')]);
  const blob = pack({ createdAt: new Date().toISOString(), settings, scores, marks },
    pages.map(({ blob, ...meta }) => ({ meta, blob })));
  return { count: scores.length, blob };
}

// Écrit chaque partition du fichier ; une partition déjà présente (même id) est remplacée entièrement.
export async function restore({ header, page }, onProgress) {
  const group = (list, s) => list.filter(x => x.scoreId === s.id);
  for (const [i, s] of header.scores.entries()) {
    onProgress?.(i, header.scores.length, s.title);
    await deleteScore(s.id);
    for (const e of group(header.pages, s)) {
      // copie en mémoire : ne pas garder dans IndexedDB une référence au fichier choisi
      const blob = new Blob([await page(e).arrayBuffer()], { type: e.type });
      await put('pages', { scoreId: e.scoreId, n: e.n, blob });
    }
    for (const m of group(header.marks ?? [], s)) await put('marks', m);
    await put('scores', s); // en dernier : la partition n'apparaît qu'une fois complète
  }
  return header.settings ?? {};
}
