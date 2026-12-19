// Repérage des portées sur une page optimisée (encre noire, papier blanc). Sans DOM : testable sous Node.
const DARK = 170;        // seuil de gris de l'encre
const STRIPS = 32;       // colonnes analysées séparément : une portée penchée reste droite dans chacune
const FILL = 0.6;        // part de la colonne couverte par une ligne de portée
const MIN_COVER = 0.3;   // part des colonnes où une portée doit apparaître
const MIN_SPACE = 5;     // interligne minimal, en pixels

// data : RGBA. Renvoie les portées de haut en bas, en pixels : [{ top, bottom, space, slope, y0 }].
// top/bottom = extrêmes si penchée ; ligne du haut : y = y0 + slope * x.
export function findStaves(data, w, h) {
  const sw = Math.floor(w / STRIPS);
  const strips = Array.from({ length: STRIPS }, (_, s) => stripLines(data, w, h, s * sw, sw));
  const staves = addStaves([], strips.map(l => quintets(l, h)), sw);
  if (staves.length) {
    // 2e passe, plus tolérante, là où rien n'a été trouvé : portées aux lignes inégales (photocopies déformées)
    const space = staves.map(s => s.space).sort((a, b) => a - b)[staves.length >> 1];
    addStaves(staves, strips.map(l => quintets(l, h, space)), sw);
  }
  return staves.sort((a, b) => a.top - b.top);
}

// Relie les groupes de 5 lignes d'une colonne à l'autre ; ajoute à staves les portées qui n'en chevauchent aucune.
function addStaves(staves, groups, sw) {
  const chains = [];
  for (const [s, qs] of groups.entries()) {
    for (const q of qs) {
      // rattachée à la portée la plus proche vue dans les colonnes précédentes
      let best = null, bestD = Infinity;
      for (const c of chains) {
        const last = c.at(-1), d = Math.abs(last.top - q.top);
        if (last.s < s && d < bestD && d < 0.6 * q.space && Math.abs(last.space - q.space) < 0.2 * q.space) { best = c; bestD = d; }
      }
      if (best) best.push({ ...q, s }); else chains.push([{ ...q, s }]);
    }
  }
  for (const c of chains.filter(c => c.length >= MIN_COVER * STRIPS).sort((a, b) => b.length - a.length)) {
    const tops = c.map(q => q.top), space = c.map(q => q.space).sort((a, b) => a - b)[c.length >> 1];
    const top = Math.min(...tops), bottom = Math.max(...tops) + 4 * space;
    // doublon décalé d'un interligne (lignes supplémentaires, liaisons) : la chaîne la plus longue l'emporte
    if (!staves.some(o => top < o.bottom && bottom > o.top)) staves.push({ top, bottom, space, ...fitLine(c.map(q => [(q.s + 0.5) * sw, q.top])) });
  }
  return staves;
}

// Droite des moindres carrés
function fitLine(pts) {
  const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  const slope = pts.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / (pts.reduce((s, [x]) => s + (x - mx) ** 2, 0) || 1);
  return { slope, y0: my - slope * mx };
}

// Centres des traits horizontaux fins qui remplissent la colonne [x0, x0 + sw[.
function stripLines(data, w, h, x0, sw) {
  const lines = [];
  for (let y = 0, start = -1; y <= h; y++) {
    let n = 0;
    if (y < h) for (let x = x0, i = 4 * (y * w + x0); x < x0 + sw; x++, i += 4) if (data[i] < DARK) n++;
    if (n >= FILL * sw) { if (start < 0) start = y; }
    else if (start >= 0) { lines.push((start + y - 1) / 2); start = -1; }
  }
  return lines;
}

// Groupes de 5 lignes équidistantes. Avec space (interligne connu), accepte des écarts irréguliers.
function quintets(lines, h, space) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length && lines[j] - lines[i] < h / 20; j++) {
      const g = space ?? lines[j] - lines[i];
      if (g < MIN_SPACE) continue;
      const tol = space ? 0.4 * g : Math.max(1.5, 0.15 * g);
      if (Math.abs(lines[j] - lines[i] - g) > tol) continue;
      let y = lines[j], k = 2;
      for (; k < 5; k++) {
        const off = l => Math.abs(l - y - g);
        const next = lines.reduce((a, l) => off(l) < off(a) ? l : a);
        if (off(next) > tol) break;
        y = next;
      }
      if (k < 5) continue;
      out.push({ top: lines[i], space: (y - lines[i]) / 4 });
      while (i + 1 < lines.length && lines[i + 1] <= y) i++;
      break;
    }
  }
  return out;
}

// Une bande par portée (fractions de la hauteur) : la portée, ses notes aiguës et ses paroles en dessous.
// shortcut: des paroles écrites au-dessus de la portée tombent dans la bande voisine ; à corriger à la main.
export function staffBands(data, w, h, staves) {
  // encre le long d'une ligne parallèle aux portées, partant de y au bord gauche
  const ink = (y, slope) => {
    let n = 0;
    for (let x = 0; x < w; x++) {
      const r = Math.round(y + slope * x);
      if (r >= 0 && r < h && data[4 * (r * w + x)] < DARK) n++;
    }
    return n;
  };
  const cuts = staves.slice(1).map((b, k) => cutRow(ink, w, staves[k], b));
  // page penchée : deux bandes voisines se recouvrent un peu, pour ne couper ni notes ni paroles
  return staves.map((s, k) => ({
    y1: Math.max(0, cuts[k - 1]?.min ?? 0, s.top - 6 * s.space) / h,
    y2: Math.min(h, cuts[k]?.max ?? h, s.bottom + 10 * s.space) / h,
  }));
}

// Coupe entre deux portées : le blanc le plus bas (sous les paroles de a), sinon la ligne la moins encrée.
function cutRow(ink, w, a, b) {
  const slope = (a.slope + b.slope) / 2, aEnd = a.y0 + 4 * a.space;
  const from = Math.ceil(Math.max((aEnd + b.y0) / 2, b.y0 - 6 * b.space)), to = Math.floor(b.y0 - 0.5 * b.space);
  let min = Infinity, cut = from, end = -1;
  for (let y = to; y >= from; y--) {
    const n = ink(y, slope);
    if (n < min) { min = n; cut = y; }
    if (n <= w * 0.01) { if (end < 0) end = y; }   // 1 % : le haut d'une clé ou une queue de note, pas une ligne de paroles
    else if (end >= 0) {
      if (end - y >= 0.3 * b.space) { cut = (y + 1 + end) / 2; end = -1; break; }
      end = -1;
    }
  }
  if (end >= 0) cut = (from + end) / 2; // blanc jusqu'en haut : pas de paroles entre les deux portées
  return { min: cut + Math.min(0, slope * w), max: cut + Math.max(0, slope * w) };
}
