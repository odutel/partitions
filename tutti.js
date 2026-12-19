// Réunit les transcriptions des pupitres en une seule partition ABC à plusieurs portées. Ni IA, ni DOM.
const PER_LINE = 4; // mesures par système

// parts : [{ label, abc }, …], de haut en bas. parse : ABCJS.parseOnly.
export function tutti(parts, title, parse) {
  const voices = parts.map(p => ({ label: p.label, ...split(p.abc, parse(p.abc)[0]) }));
  const count = Math.max(...voices.map(v => v.measures.length)), [first] = voices;
  // mêmes barres et reprises pour tous, sinon une reprise oubliée par un pupitre le décalerait des autres
  const barsOf = v => v.measures.length === first.measures.length ? first : v;
  const head = (k, fallback) => voices.map(v => v.head[k]).find(Boolean) ?? fallback;
  const out = ['X:1', `T:${title}`, `M:${head('M', '4/4')}`, 'L:1/8', `Q:${head('Q', '1/4=80')}`, `K:${first.head.K.replace(/\s+clef=\S+|\s+(treble|bass|alto|tenor)\S*/g, '') || 'C'}`,
    ...voices.map((v, i) => `V:${i + 1} name="${v.label}" clef=${v.clef}`)];
  for (let from = 0; from < count; from += PER_LINE) {
    for (const [i, v] of voices.entries()) {
      const bars = barsOf(v);
      let music = `[V:${i + 1}][L:${v.head.L ?? '1/8'}]`;
      const words = [];
      for (let k = from; k < Math.min(count, from + PER_LINE); k++) {
        const m = v.measures[k], b = bars.measures[k];
        music += m ? `${b.lead} ${m.text} ${b.bar} ` : 'Z | ';
        for (const syllables of m?.lyrics ?? []) words.push(syllables);
      }
      out.push(music.trim());
      const verses = Math.max(0, ...words.map(w => w.length));
      for (let c = 0; c < verses; c++) out.push(`w: ${words.map(w => w[c] ?? '*').join(' ')}`);
    }
  }
  return out.join('\n');
}

// Découpe une voix en mesures : { lead (barres avant), text, bar, lyrics: [[syllabe du couplet 1, 2…], par note] }
function split(abc, tune) {
  const head = {};
  let pos = 0;
  for (const line of abc.split('\n')) {
    pos += line.length + 1;
    const f = line.match(/^\s*([A-Za-z]):\s*(.*?)\s*$/);
    if (f) head[f[1]] ??= f[2];
    if (f?.[1] === 'K') break; // K: termine l'en-tête
  }
  head.K ??= 'C';
  const measures = [];
  let lead = '', pre = '', lyrics = [], notes = 0, rests = 0;
  const end = (to, bar) => {
    const text = `${pre} ${music(abc.slice(pos, to))}`.trim();
    if (!notes) { pre = text; lead = `${lead} ${bar}`.trim(); return; }
    if (rests > 1) for (let k = 0; k < rests; k++) measures.push({ lead: k ? '' : lead, text: 'Z', bar: k < rests - 1 ? '|' : bar, lyrics: [] });
    else measures.push({ lead, text, bar, lyrics });
    lead = pre = '';
    lyrics = [];
    notes = rests = 0;
  };
  const elements = tune.lines.flatMap(l => l.staff?.[0].voices[0] ?? []);
  for (const e of elements) {
    if (e.el_type === 'bar') {
      end(e.startChar, abc.slice(e.startChar, e.endChar).trim());
      pos = e.endChar;
    } else if (e.el_type === 'note') {
      notes++;
      if (e.rest?.type === 'multimeasure') rests = +e.rest.text || 1;
      if (!e.rest) lyrics.push((e.lyric ?? []).map(l => l.syllable ? l.syllable.replace(/\s+/g, '~') + (l.divider === '-' ? '-' : '') : '*'));
    }
  }
  end(abc.length, '|]');
  const clef = tune.lines.find(l => l.staff)?.staff[0].clef.type ?? 'treble';
  return { head, clef, measures };
}

// Musique seule : sans paroles, commentaires ni voix ; les changements écrits sur leur propre ligne passent en ligne.
const music = text => text.split('\n')
  .filter(l => !/^\s*([wWTV]:|%)/.test(l))
  .map(l => l.replace(/^\s*([KLMQ]):\s*(.*?)\s*$/, '[$1:$2]').replace(/\[V:[^\]]*\]/g, ''))
  .join(' ').trim();
