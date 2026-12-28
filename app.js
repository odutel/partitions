import { all, put, deleteScore } from './store.js';
import { importFile } from './optimize.js';
import { openViewer } from './viewer.js';
import { exportAll, unpack, restore } from './backup.js';
import { publish, unpublish, verified } from './publish.js';
import { getKey, pickKey, PUBLISH } from './claude.js';
import { VOICES } from './parts.js';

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
    pages.textContent = `${s.pageCount} p.${s.publishedAt ? ' · publiée' : ''}`;
    open.append(title, pages);
    li.append(open, button('✎', 'Renommer', () => rename(s)), button('🗑', 'Supprimer', () => remove(s)));
    const pub = button(s.publishedAt ? 'Mettre à jour' : 'Publier', '', () => share_(s));
    pub.title = 'Publier pour la chorale';
    li.append(pub);
    if (s.publishedAt) li.append(button('Retirer', '', () => withdraw(s)));
    return li;
  }));
}

function button(text, label, onclick) {
  const b = document.createElement('button');
  b.textContent = text;
  if (label === 'open') b.className = 'open'; else if (label) b.setAttribute('aria-label', label);
  b.onclick = onclick;
  return b;
}

function open_(s) {
  $('#library').hidden = true;
  openViewer(s, () => { $('#library').hidden = false; refresh(); });
}

// Publication : la clé se charge depuis un fichier, dans le même toucher (sinon iOS bloque le sélecteur).
function share_(s) {
  if (!getKey(PUBLISH)) return pickKey(k => k ? share_(s) : alert('Ce fichier ne contient pas de clé de publication (elle commence par pub-).'), PUBLISH);
  const v = verified(s).map(x => VOICES[x].label);
  if (!confirm(`Publier « ${s.title} » pour la chorale ?\n${v.length ? `Pupitres à écouter : ${v.join(', ')}.` : 'Aucun pupitre vérifié : seules les pages seront visibles.'}\nVos annotations restent privées.`)) return;
  busy(() => publish(s, t => { status.textContent = t; }), 'Publication');
}

function withdraw(s) {
  if (confirm(`Retirer « ${s.title} » ? Les choristes ne la verront plus. Elle reste dans votre bibliothèque.`)) busy(() => unpublish(s), 'Retrait');
}

async function busy(task, what) {
  status.hidden = false;
  status.textContent = `${what}…`;
  try { await task(); } catch (e) { alert(`${what} impossible : ${e.message}`); } finally { status.hidden = true; refresh(); }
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

// ---------- sauvegarde / restauration ----------
const backupBtn = $('#backup'), restoreInput = $('#restoreFile');
let readyFile = null; // sauvegarde prête, si iOS a refusé le partage hors du toucher initial

async function share(file) {
  if (!navigator.canShare?.({ files: [file] })) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return;
  }
  try {
    await navigator.share({ files: [file] }); // feuille de partage iOS : « Enregistrer dans Fichiers » → Dropbox
  } catch (e) {
    if (e.name === 'NotAllowedError') { // trop de temps depuis le toucher : un second toucher partage tout de suite
      readyFile = file;
      backupBtn.textContent = 'Enregistrer la sauvegarde';
      return;
    }
    if (e.name !== 'AbortError') alert(`Sauvegarde non enregistrée : ${e.message}`);
  }
  readyFile = null;
  backupBtn.textContent = 'Sauvegarder';
}

backupBtn.onclick = async () => {
  if (readyFile) return share(readyFile);
  status.hidden = false;
  status.textContent = 'Préparation de la sauvegarde…';
  try {
    const { count, blob } = await exportAll({ bandsVisible: localStorage.getItem('bandsVisible') });
    if (!count) return alert('Rien à sauvegarder : la bibliothèque est vide.');
    await share(new File([blob], `partitions-${new Date().toISOString().slice(0, 10)}.partitions`, { type: 'application/octet-stream' }));
  } finally {
    status.hidden = true;
  }
};

$('#restore').onclick = () => restoreInput.click();
restoreInput.onchange = async () => {
  const f = restoreInput.files[0];
  restoreInput.value = '';
  if (!f) return;
  let backup;
  try { backup = await unpack(f); } catch (e) { return alert(e.message); }
  const ids = new Set(scores.map(s => s.id)), n = backup.header.scores.length;
  const replaced = backup.header.scores.filter(s => ids.has(s.id)).length;
  if (!confirm(`Restaurer ${n} partition(s) : ${n - replaced} ajoutée(s), ${replaced} remplacée(s) par la version sauvegardée. Continuer ?`)) return;
  status.hidden = false;
  try {
    const settings = await restore(backup, (i, total, title) => { status.textContent = `Restauration ${i + 1} / ${total} : ${title}`; });
    if (settings.bandsVisible != null) localStorage.setItem('bandsVisible', settings.bandsVisible);
  } catch (e) {
    alert(`Restauration interrompue : ${e.message}`);
  } finally {
    status.hidden = true;
    refresh();
  }
};

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js');
  // nouvelle version installée : recharger une fois pour l'utiliser tout de suite
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
}
navigator.storage?.persist?.(); // évite qu'iOS purge les partitions
document.addEventListener('gesturestart', e => e.preventDefault()); // pas de zoom natif Safari : le lecteur gère le pinch

refresh();
