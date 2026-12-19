import { get, put } from './store.js';
import { openLyrics } from './lyrics.js';
import { openMusic } from './music.js';
import { AuthenticationError, getKey, pickKey, explain, bandedPages } from './claude.js';
import { VOICES, voiceOf } from './parts.js';
import { detectVoices } from './voices.js';

const SWIPE_NEXT = 'left';    // balayer de la droite vers la gauche = page suivante (convention iOS)
const MAX_ZOOM = 5;
const PEN_WIDTH = 0.0025;     // fraction de la largeur de page
const ERASE_R = 0.015;        // rayon de gomme, fraction de la largeur

const $ = s => document.querySelector(s);
const viewer = $('#viewer'), stage = $('#stage'), sheet = $('#sheet'), img = $('#pageimg');
const ink = $('#ink'), ctx = ink.getContext('2d'), preview = $('#bandPreview'), voiceMenu = $('#voiceMenu');

let score, n = 0, onClose, marks, history = [];
const urls = new Map();       // index de page -> Promise<objectURL>, limité à n-1..n+1
let fitW = 0, fitH = 0, z = 1, ox = 0, oy = 0;
let tool = 'pen', color = '#d00000', fingerDraws = false;
let bandsVisible = localStorage.getItem('bandsVisible') !== '0';
$('#eye').classList.toggle('on', bandsVisible);

export async function openViewer(s, close) {
  score = s;
  onClose = close;
  $('#vtitle').textContent = s.title;
  viewer.hidden = false;
  await show(Math.min(s.lastPage ?? 0, s.pageCount - 1));
}

function close() {
  for (const u of urls.values()) u.then(URL.revokeObjectURL);
  urls.clear();
  img.removeAttribute('src');
  viewer.hidden = true;
  onClose();
}

function url(i) {
  if (!urls.has(i)) urls.set(i, get('pages', [score.id, i]).then(p => URL.createObjectURL(p.blob)));
  return urls.get(i);
}

async function show(i) {
  if (i < 0 || i >= score.pageCount) return;
  voiceMenu.hidden = true;
  n = i;
  for (const [k, u] of urls) if (Math.abs(k - i) > 1) { u.then(URL.revokeObjectURL); urls.delete(k); }
  const src = await url(i);
  const m = await get('marks', [score.id, i]);
  if (n !== i) return; // page changée entre-temps
  img.src = src;
  await img.decode().catch(() => {});
  if (n !== i) return;
  marks = m ?? { scoreId: score.id, n: i, strokes: [], bands: [] };
  history = [];
  $('#pageno').textContent = `${i + 1} / ${score.pageCount}`;
  fit();
  if (i + 1 < score.pageCount) url(i + 1);
  if (i > 0) url(i - 1);
  score.lastPage = i;
  put('scores', score);
}

// ---------- géométrie ----------
function fit() {
  if (!img.naturalWidth) return;
  const r = Math.min(stage.clientWidth / img.naturalWidth, stage.clientHeight / img.naturalHeight);
  fitW = img.naturalWidth * r;
  fitH = img.naturalHeight * r;
  ink.width = img.naturalWidth;  // résolution du calque = celle de l'image : net jusqu'au zoom ~2,5x
  ink.height = img.naturalHeight;
  z = 1;
  layout();
  redraw();
}

function layout() {
  const W = stage.clientWidth, H = stage.clientHeight, w = fitW * z, h = fitH * z;
  ox = w <= W ? (W - w) / 2 : Math.min(0, Math.max(W - w, ox));
  oy = h <= H ? (H - h) / 2 : Math.min(0, Math.max(H - h, oy));
  Object.assign(sheet.style, { left: `${ox}px`, top: `${oy}px`, width: `${w}px`, height: `${h}px` });
}

function zoomAt(cx, cy, nz) {
  const r = stage.getBoundingClientRect(), sx = cx - r.left, sy = cy - r.top;
  const px = (sx - ox) / z, py = (sy - oy) / z;
  z = nz;
  ox = sx - px * z;
  oy = sy - py * z;
  layout();
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// ---------- dessin ----------
function redraw() {
  const W = ink.width, H = ink.height;
  ctx.clearRect(0, 0, W, H);
  if (bandsVisible) {
    ctx.font = `bold ${Math.round(W * 0.016)}px sans-serif`;
    ctx.textBaseline = 'top';
    for (const b of marks.bands) {
      const v = VOICES[voiceOf(b)];
      ctx.fillStyle = v.color;
      ctx.fillRect(0, b.y1 * H, W, (b.y2 - b.y1) * H);
      ctx.fillStyle = '#1f2a37';
      ctx.fillText(v.label, W * 0.004, b.y1 * H + W * 0.003);
    }
  }
  for (const s of marks.strokes) drawStroke(s, 0);
}

function drawStroke(s, from) {
  const W = ink.width, H = ink.height, p = s.pts, k = Math.max(0, from - 1);
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.w * W;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(p[k][0] * W, p[k][1] * H);
  if (p.length === 1) ctx.lineTo(p[0][0] * W + 0.1, p[0][1] * H); // un simple point
  for (let j = k + 1; j < p.length; j++) ctx.lineTo(p[j][0] * W, p[j][1] * H);
  ctx.stroke();
}

function toPage(e) {
  const r = sheet.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
}

const snapshot = () => JSON.stringify({ strokes: marks.strokes, bands: marks.bands });
const restore = snap => Object.assign(marks, JSON.parse(snap));
const save = () => put('marks', marks);

function erase([x, y]) {
  const before = marks.strokes.length + marks.bands.length, aspect = ink.height / ink.width;
  marks.strokes = marks.strokes.filter(s => !s.pts.some(q => Math.hypot(q[0] - x, (q[1] - y) * aspect) < ERASE_R));
  if (bandsVisible) marks.bands = marks.bands.filter(b => y < b.y1 || y > b.y2);
  if (marks.strokes.length + marks.bands.length !== before) redraw();
}

function showPreview(a, b) {
  preview.style.top = `${Math.min(a, b) * 100}%`;
  preview.style.height = `${Math.abs(b - a) * 100}%`;
  preview.hidden = false;
}

function startDraw(e) {
  const pt = toPage(e);
  gesture = { kind: 'draw', id: e.pointerId, pen: e.pointerType === 'pen', tool, y0: pt[1], snap: snapshot() };
  if (tool === 'pen') {
    gesture.stroke = { color, w: PEN_WIDTH, pts: [pt] };
    drawStroke(gesture.stroke, 0);
  } else if (tool === 'band') showPreview(pt[1], pt[1]);
  else erase(pt);
}

function moveDraw(e) {
  const evs = e.getCoalescedEvents?.() ?? [];
  for (const ev of evs.length ? evs : [e]) {
    const pt = toPage(ev);
    if (gesture.tool === 'pen') {
      const s = gesture.stroke;
      s.pts.push(pt);
      drawStroke(s, s.pts.length - 1);
    } else if (gesture.tool === 'band') showPreview(gesture.y0, pt[1]);
    else erase(pt);
  }
}

function endDraw(e, cancel) {
  const g = gesture;
  gesture = null;
  preview.hidden = true;
  if (cancel) { restore(g.snap); redraw(); return; }
  if (g.tool === 'pen') marks.strokes.push(g.stroke);
  else if (g.tool === 'band') {
    const y = clamp(toPage(e)[1], 0, 1), y1 = Math.min(g.y0, y), y2 = Math.max(g.y0, y);
    if (y2 - y1 > 0.005) {
      marks.bands.push({ y1, y2 });
      if (!bandsVisible) toggleBands();
      if (marks.bands.some(b => b.voice)) chooseVoice(marks.bands.at(-1)); // partition à plusieurs pupitres
    } else chooseVoice(bandAt([0, y]));
  }
  if (snapshot() === g.snap) return;
  history.push(g.snap);
  redraw();
  save();
}

// ---------- voix d'une bande ----------
const LABEL_W = 0.12, LABEL_H = 0.03; // zone de toucher de l'étiquette, en fraction de la page

// Bandes qui se recouvrent : celle du dessous, dont l'étiquette est visible à cet endroit.
const bandAt = ([, y], h = Infinity) => bandsVisible
  ? marks.bands.filter(b => y >= b.y1 && y <= Math.min(b.y2, b.y1 + h)).sort((a, b) => b.y1 - a.y1)[0]
  : undefined;

function chooseVoice(band) {
  if (!band) return;
  voiceMenu.replaceChildren(...Object.entries(VOICES).map(([v, { label, color }]) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.background = color;
    b.classList.toggle('on', v === voiceOf(band));
    b.onclick = () => {
      voiceMenu.hidden = true;
      if (v === voiceOf(band) || !marks.bands.includes(band)) return;
      history.push(snapshot());
      if (v === 'perso') delete band.voice; else band.voice = v;
      redraw();
      save();
    };
    return b;
  }));
  voiceMenu.hidden = false;
}

// ---------- gestes ----------
const pts = new Map();   // pointerId -> {x, y, x0, y0, t}
let gesture = null;      // {kind: 'draw' | 'pinch' | 'pan', ...}
let lastTap = 0;

stage.addEventListener('pointerdown', e => {
  voiceMenu.hidden = true;
  stage.setPointerCapture(e.pointerId);
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp });
  if (gesture?.kind === 'draw' && gesture.pen) return; // la paume est ignorée pendant que le Pencil écrit
  if (e.pointerType === 'pen' || (fingerDraws && pts.size === 1)) return startDraw(e);
  if (pts.size === 2) {
    if (gesture?.kind === 'draw') endDraw(e, true); // 2e doigt : on annule le trait et on zoome
    const [a, b] = pts.values();
    gesture = { kind: 'pinch', d0: dist(a, b), z0: z, m0: mid(a, b), ox0: ox, oy0: oy };
  } else if (pts.size === 1) gesture = { kind: 'pan', ox0: ox, oy0: oy, x0: e.clientX, y0: e.clientY };
});

stage.addEventListener('pointermove', e => {
  const p = pts.get(e.pointerId);
  if (!p || !gesture) return;
  p.x = e.clientX;
  p.y = e.clientY;
  if (gesture.kind === 'draw') {
    if (gesture.id === e.pointerId) moveDraw(e);
  } else if (gesture.kind === 'pinch') {
    const [a, b] = pts.values(), g = gesture, r = stage.getBoundingClientRect();
    if (!b) return;
    const px = (g.m0.x - r.left - g.ox0) / g.z0, py = (g.m0.y - r.top - g.oy0) / g.z0, m = mid(a, b);
    z = clamp(g.z0 * dist(a, b) / g.d0, 1, MAX_ZOOM);
    ox = m.x - r.left - px * z;
    oy = m.y - r.top - py * z;
    layout();
  } else if (z > 1.01) {
    ox = gesture.ox0 + p.x - gesture.x0;
    oy = gesture.oy0 + p.y - gesture.y0;
    layout();
  }
});

function pointerEnd(e) {
  const p = pts.get(e.pointerId);
  if (!p) return;
  pts.delete(e.pointerId);
  if (!gesture) return;
  if (gesture.kind === 'draw') {
    if (gesture.id === e.pointerId) endDraw(e, e.type === 'pointercancel');
    return;
  }
  if (gesture.kind === 'pinch') {
    const [q] = pts.values();
    gesture = q ? { kind: 'pan', ox0: ox, oy0: oy, x0: q.x, y0: q.y, noSwipe: true } : null;
    return;
  }
  const g = gesture;
  gesture = null;
  if (g.noSwipe || e.type === 'pointercancel') return;
  const dx = p.x - p.x0, dy = p.y - p.y0, dt = e.timeStamp - p.t;
  if (z <= 1.01 && Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy) && dt < 800) {
    show(n + ((dx > 0) === (SWIPE_NEXT === 'right') ? 1 : -1));
  } else if (Math.hypot(dx, dy) < 10 && dt < 300) {
    const at = toPage(e), band = at[0] >= 0 && at[0] < LABEL_W && bandAt(at, LABEL_H);
    if (band) return chooseVoice(band);
    if (e.timeStamp - lastTap < 350) {
      lastTap = 0;
      if (z > 1.01) { z = 1; layout(); } else zoomAt(p.x, p.y, 2.5);
    } else lastTap = e.timeStamp;
  }
}
stage.addEventListener('pointerup', pointerEnd);
stage.addEventListener('pointercancel', pointerEnd);

// ---------- barre d'outils ----------
function toggleBands() {
  bandsVisible = !bandsVisible;
  localStorage.setItem('bandsVisible', bandsVisible ? '1' : '0');
  $('#eye').classList.toggle('on', bandsVisible);
  redraw();
}

for (const b of viewer.querySelectorAll('[data-tool]')) {
  b.onclick = () => {
    tool = b.dataset.tool;
    if (b.dataset.color) color = b.dataset.color;
    if (tool === 'band') $('#finger').classList.toggle('on', fingerDraws = true); // une bande se trace au doigt
    for (const o of viewer.querySelectorAll('[data-tool]')) o.classList.toggle('on', o === b);
  };
}
$('#finger').onclick = () => $('#finger').classList.toggle('on', fingerDraws = !fingerDraws);
$('#undo').onclick = () => { voiceMenu.hidden = true; if (history.length) { restore(history.pop()); redraw(); save(); } };
$('#eye').onclick = toggleBands;
$('#back').onclick = close;
$('#lyricsBtn').onclick = () => {
  viewer.hidden = true;
  openLyrics(score, () => { viewer.hidden = false; fit(); });
};
$('#musicBtn').onclick = () => {
  viewer.hidden = true;
  openMusic(score, () => { viewer.hidden = false; fit(); });
};

// Surlignage automatique de tous les pupitres, sur toute la partition
async function detect() {
  const status = $('#status'), btn = $('#detect');
  if ((await bandedPages(score)).length && !confirm('Remplacer tous les pupitres déjà surlignés de cette partition ?')) return;
  btn.disabled = $('#back').disabled = true;
  status.hidden = false;
  try {
    const { sung, total, missed } = await detectVoices(score, t => { status.textContent = t; });
    if (!bandsVisible) toggleBands();
    await show(n);
    alert(`${sung} portées chantées surlignées sur ${total} portées trouvées. Vérifiez les couleurs page par page.`
      + (missed.length ? `\n\nPortée chantée non repérée, page ${missed.join(', ')} : ajoutez-la avec l'outil Pupitre.` : ''));
  } catch (e) {
    alert(e instanceof AuthenticationError
      ? 'Clé refusée par Claude : chargez une clé valide depuis la vue Paroles (« Charger la clé »).'
      : `Détection impossible : ${explain(e)}`);
  } finally {
    status.hidden = true;
    btn.disabled = $('#back').disabled = false;
  }
}
$('#detect').onclick = () => {
  if (getKey()) return detect();
  pickKey(k => k ? detect() : alert('Ce fichier ne contient pas de clé Claude (elle commence par sk-ant-).'));
};

// Pédalier Bluetooth / clavier
document.addEventListener('keydown', e => {
  if (viewer.hidden) return;
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) show(n + 1);
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) show(n - 1);
  else return;
  e.preventDefault();
});

window.addEventListener('resize', () => { if (!viewer.hidden) fit(); });
