// Contrôles automatiques d'une transcription, sans IA, sur la partition analysée par abcjs. Sans DOM.
// Étendues larges (notes MIDI réelles) : seul un vrai décalage, d'une octave ou de clé, doit alerter.
const RANGE = { soprano: [57, 86], alto: [50, 79], tenor: [45, 74], basse: [36, 67] };
const EPS = 0.004;

// Barres des lignes w: réduites à un simple « | » : abcjs compte une mesure vide de plus pour « || », « |] » ou « |: »,
// et laisse la mesure suivante sans paroles. Une barre en tête de ligne décalerait aussi tout d'une mesure.
export function tidyLyrics(abc) {
  let music = '';
  return abc.split('\n').map(line => {
    if (!/^\s*w:/.test(line)) { music = line; return line; }
    const text = line.replace(/^\s*w:/, '').replace(/(^|\s):+(?=\|)/g, '$1').replace(/[[\]|]*\|[[\]|:]*/g, '|').trim();
    return `w: ${/^\s*[[:]*\|/.test(music) ? text : text.replace(/^\|\s*/, '')}`;
  }).join('\n');
}

// Titre de la bibliothèque à la place de celui lu par Claude (souvent un sous-titre ou le début des paroles).
export function withTitle(abc, title) {
  const lines = abc.split('\n').filter(l => !/^\s*T:/.test(l));
  const x = lines.findIndex(l => /^\s*X:/.test(l));
  lines.splice(x + 1, 0, `T:${title.replace(/%/g, '\\%')}`); // « % » ouvre un commentaire en ABC
  return lines.join('\n');
}

// Mesures de la 1re voix : { dur, expected (null si inconnue), from, to (position dans le texte ABC), no, notes, sung (notes avec une syllabe) }
export function measures(tune) {
  const out = [];
  let expected = null, dur = 0, ratio = 1, from = null, to = 0, notes = 0, sung = 0;
  const end = (count = 1) => {
    for (let k = 0; k < count && from !== null; k++) out.push({ dur: dur / count, expected, from, to, notes, sung });
    dur = notes = sung = 0;
    from = null;
  };
  let rests = 1;
  for (const line of tune.lines) {
    const staff = line.staff?.[0];
    if (!staff) continue;
    if (staff.meter) expected = meterLength(staff.meter);
    for (const e of staff.voices[0]) {
      if (e.el_type === 'meter') expected = meterLength(e);
      else if (e.el_type === 'bar') { end(rests); rests = 1; }
      else if (e.el_type === 'note') {
        if (e.startTriplet) ratio = e.tripletMultiplier;
        if (e.rest?.type === 'multimeasure') { rests = +e.rest.text || 1; dur += rests * (expected ?? 1); }
        else dur += e.duration * ratio;
        if (e.endTriplet) ratio = 1;
        if (!e.rest) notes++;
        if (e.lyric?.some(l => l.syllable)) sung++;
        from ??= e.startChar;
        to = e.endChar;
      }
    }
  }
  end(rests);
  const pickup = out.length > 1 && out[0].expected && out[0].dur < out[0].expected - EPS;
  out.forEach((m, i) => { m.no = i + (pickup ? 0 : 1); }); // une levée est la mesure 0
  return out;
}

function meterLength(m) {
  if (m.type === 'common_time' || m.type === 'cut_time') return 1;
  const v = m.value?.[0];
  const n = v && String(v.num).split('+').reduce((s, x) => s + +x, 0) / +(v.den ?? 1);
  return n > 0 ? n : null;
}

// Anomalies d'un pupitre, en clair. others : nombres de mesures des autres pupitres transcrits.
export function check(tune, voice, others = []) {
  const ms = measures(tune), out = [];
  ms.forEach((m, i) => {
    if (!m.expected || Math.abs(m.dur - m.expected) < EPS) return;
    const short = m.dur < m.expected, next = ms[i + 1], prev = ms[i - 1];
    if (short && (i === 0 || i === ms.length - 1)) return;                       // levée, dernière mesure
    if (short && [next, prev].some(o => o && Math.abs(o.dur + m.dur - m.expected) < EPS)) return; // coupée par une reprise
    out.push(`mesure ${m.no} trop ${short ? 'courte' : 'longue'}`);
  });

  if (ms.some(m => m.sung)) {
    // 4 notes ou plus sans une seule syllabe : rarement une simple tenue
    for (const m of ms) if (m.notes >= 4 && !m.sung) out.push(`mesure ${m.no} sans paroles`);
  }

  const range = RANGE[voice];
  if (range) {
    const notes = tune.setUpAudio({}).tracks[0]?.filter(n => n.cmd === 'note') ?? [];
    const odd = new Set(notes.filter(n => n.pitch < range[0] || n.pitch > range[1])
      .map(n => ms.find(m => n.startChar >= m.from && n.startChar < m.to)?.no ?? '?'));
    for (const no of odd) out.push(`mesure ${no} : note hors de la voix`);
  }

  if (others.length) {
    const freq = n => others.filter(o => o === n).length;
    const usual = others.reduce((a, b) => freq(b) > freq(a) ? b : a);
    if (usual !== ms.length) out.unshift(`${ms.length} mesures, contre ${usual} pour les autres pupitres`);
  }
  return out;
}
