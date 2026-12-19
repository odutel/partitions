// Pupitres d'une partition : score.parts = { soprano: { abc, lyrics, range, placed, checked }, … }. Sans DOM.
export const VOICES = {
  soprano: { label: 'Soprano', color: 'rgba(255, 120, 160, 0.4)' },
  alto: { label: 'Alto', color: 'rgba(255, 190, 60, 0.45)' },
  tenor: { label: 'Ténor', color: 'rgba(90, 200, 120, 0.4)' },
  basse: { label: 'Basse', color: 'rgba(90, 160, 255, 0.4)' },
  autre: { label: 'Autre voix', color: 'rgba(170, 130, 230, 0.4)' },
  perso: { label: 'Mon pupitre', color: 'rgba(255, 215, 0, 0.45)' }, // bandes tracées à la main, sans voix
};
export const voiceOf = band => band.voice ?? 'perso';

// Données d'un pupitre, créées au besoin. Une partition d'avant les pupitres multiples est reprise sous « Mon pupitre ».
export function part(score, voice) {
  score.parts ??= score.abc || score.lyrics ? { perso: { abc: score.abc, lyrics: score.lyrics, range: score.voice } } : {};
  return score.parts[voice] ??= {};
}

// « Mon pupitre » n'apparaît que si aucune voix n'est nommée ; ses données restent enregistrées.
// Pupitres surlignés (pages = [[n, bands], …]) ou déjà transcrits, dans l'ordre de la partition.
export function voicesOf(score, pages) {
  const banded = new Set(pages.flatMap(([, bands]) => bands.map(voiceOf)));
  const all = Object.keys(VOICES).filter(v => banded.has(v) || part(score, v).abc || part(score, v).lyrics?.length);
  const named = all.filter(v => v !== 'perso');
  return named.length ? named : all;
}
