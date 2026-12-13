import { all, put, deleteScore } from './store.js';
import { importFile } from './optimize.js';
import { openViewer } from './viewer.js';

const $ = s => document.querySelector(s);
const list = $('#list'), search = $('#search'), status = $('#status'), fileInput = $('#file');
let scores = [];

const norm = s => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

async function refresh() {
  scores = (await all('scores')).sort((a, b) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base', numeric: true }));
  render();
}

function render() {
  const q = norm(search.value.trim());
  const shown = scores.filter(s => norm(s.title).includes(q));
  $('#empty').hidden = scores.length > 0;
  list.replaceChildren(...shown.map(s => {
    const li = document.createElement('li');
    const open = button('', 'open', () => open_(s));
    const title = document.createElement('span');
    const pages = document.createElement('small');
    title.textContent = s.title;
    pages.textContent = `${s.pageCount} p.`;
    open.append(title, pages);
    li.append(open, button('✎', 'Renommer', () => rename(s)), button('🗑', 'Supprimer', () => remove(s)));
    return li;
  }));
}

function button(text, label, onclick) {
  const b = document.createElement('button');
  b.textContent = text;
  if (label === 'open') b.className = 'open'; else b.setAttribute('aria-label', label);
  b.onclick = onclick;
  return b;
}

function open_(s) {
  $('#library').hidden = true;
  openViewer(s, () => { $('#library').hidden = false; refresh(); });
}

async function rename(s) {
  const t = prompt('Nouveau titre :', s.title)?.trim();
  if (t) { s.title = t; await put('scores', s); refresh(); }
}

async function remove(s) {
  if (confirm(`Supprimer « ${s.title} » et ses annotations ?`)) { await deleteScore(s.id); refresh(); }
}

async function importOne(f) {
  const id = crypto.randomUUID();
  const title = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Sans titre';
  status.hidden = false;
  status.textContent = `Import de « ${title} »…`;
  try {
    const pageCount = await importFile(f, (blob, i, total) => {
      status.textContent = `Import de « ${title} » : page ${i + 1} / ${total}`;
      return put('pages', { scoreId: id, n: i, blob });
    });
    await put('scores', { id, title, pageCount, createdAt: Date.now(), lastPage: 0 });
  } catch (err) {
    await deleteScore(id);
    alert(`Échec de l'import de ${f.name} : ${err.message}`);
  } finally {
    status.hidden = true;
  }
}

$('#import').onclick = () => fileInput.click();
fileInput.onchange = async () => {
  const files = [...fileInput.files];
  fileInput.value = '';
  for (const f of files) await importOne(f);
  refresh();
};
search.oninput = render;

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js');
  // nouvelle version installée : recharger une fois pour l'utiliser tout de suite
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
}
navigator.storage?.persist?.(); // évite qu'iOS purge les partitions
document.addEventListener('gesturestart', e => e.preventDefault()); // pas de zoom natif Safari : le lecteur gère le pinch

refresh();
