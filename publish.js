// Publication pour la chorale sur l'hébergement PHP (api.php, même adresse que l'app).
// Envoyé : les pages, les bandes nommées et les pupitres cochés « Vérifié ». Jamais les annotations.
import { get, put } from './store.js';
import { getKey, PUBLISH } from './claude.js';
import { VOICES } from './parts.js';
import { tidyLyrics, withTitle } from './check.js';

async function call(action, id, extra, body) {
  let r;
  try {
    r = await fetch(`api.php?a=${action}&id=${encodeURIComponent(id)}${extra}`, { method: 'POST', headers: { 'X-Key': getKey(PUBLISH) }, body });
  } catch { throw new Error('pas de connexion Internet'); }
  const j = await r.json().catch(() => null);
  if (!j) throw new Error('le serveur de la chorale ne répond pas. Ouvrez l\'app depuis votre hébergement, pas depuis GitHub.');
  if (!r.ok) throw new Error(j.error);
  return j;
}

// Pupitres publiés : nommés, transcrits et cochés « Vérifié ».
export const verified = score => Object.entries(score.parts ?? {})
  .filter(([v, p]) => v !== 'perso' && VOICES[v] && p.checked && p.abc).map(([v]) => v);

export async function publish(score, say) {
  const pages = [], parts = {};
  for (let n = 0; n < score.pageCount; n++) {
    say(`Envoi de la page ${n + 1} / ${score.pageCount}…`);
    await call('page', score.id, `&n=${n}`, (await get('pages', [score.id, n])).blob);
    const bands = (await get('marks', [score.id, n]))?.bands ?? [];
    pages.push({ bands: bands.filter(b => b.voice).map(({ y1, y2, voice }) => ({ y1, y2, voice })) });
  }
  for (const v of verified(score)) parts[v] = { abc: withTitle(tidyLyrics(score.parts[v].abc), score.title) };
  say('Mise en ligne…');
  const r = await call('commit', score.id, '', JSON.stringify({ id: score.id, title: score.title, pageCount: score.pageCount, pages, parts }));
  score.publishedAt = r.publishedAt;
  await put('scores', score);
}

export async function unpublish(score) {
  await call('remove', score.id, '');
  delete score.publishedAt;
  await put('scores', score);
}
