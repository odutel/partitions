# Partitions

[English](#english) · [Français](#français)

---

## English

A web app for choir singers to read sheet music on an iPad. It works offline and needs no account or backend.

### Features

- **Import** PDF or image scores from the iOS Files picker, including Dropbox, iCloud Drive and Google Drive.
- **Optimise readability.** Pages are converted to grayscale, yellowed paper is turned pure white, ink is darkened and blank margins are cropped.
- **Offline library.** Scores are stored on the device (IndexedDB) and sorted by title, with search.
- **Page turning.** Swipe right-to-left for the next page and left-to-right for the previous one. Arrow and Page Up/Down keys also work, so a Bluetooth page-turner pedal can be used.
- **Pinch to zoom.** Double-tap resets the zoom.
- **Highlight your voice part.** The *Pupitre* tool draws a translucent yellow band across a staff, and the 👁 button shows or hides the bands.
- **Annotate** with Apple Pencil (always active) or with a finger (*Doigt* mode). The app has red and blue pens, an eraser and undo.
- **Lyrics as text (optional).** The *Paroles* button reads the lyrics under your highlighted voice part with Claude (Anthropic's AI) and shows them as large, editable text you can copy.

All data stays on the iPad. The only exception is lyrics extraction, which sends the highlighted strips to the Anthropic API when you ask for it.

### Lyrics extraction (optional)

1. Create an API key at [console.anthropic.com](https://console.anthropic.com). The key is stored on the iPad, so cap what it can spend. Spend limits apply to workspaces, not to individual keys:
   - create a workspace (*Settings → Workspaces → Create workspace*);
   - set its monthly limit (*Spending → Spend limits → Workspace limits → Set limit*);
   - create the key in that workspace.
2. On your computer, paste the key into a text file, for example `claude-key.txt`, and save it to Dropbox or iCloud Drive.
3. On the iPad, open a score, tap *Paroles*, then *Charger la clé* and pick that file. Nothing to type. You can then delete the file.
4. Highlight your voice part with the *Pupitre* tool. Each band must cover the staff **and** the lyrics line below it.
5. Tap *Extraire les paroles*. This needs Internet once; the text is then stored for offline use. It costs a few cents per page.

### Install on your own server

The app is made of static files only, with no build step. The only requirement is **HTTPS**, because iOS only installs web apps and enables offline mode over HTTPS.

1. Copy every file of this repository to your web server, for example `/var/www/partitions/`. Any static host works: Apache, nginx, Netlify, Cloudflare Pages, GitHub Pages, and so on.
2. Make sure `.mjs` files are served as `text/javascript`. Most servers do this already. For nginx, add `types { text/javascript mjs; }` if needed.
3. Open the URL in **Safari** on the iPad.
4. Tap Share ⬆︎, then *Add to Home Screen*.
5. Always launch the app from the home-screen icon. iOS may delete the data of websites that are not installed after 7 days without a visit.

**Test locally** on a computer:

```sh
python -m http.server 8000
# then open http://localhost:8000
```

`localhost` counts as secure, but an iPad on your network does not. Use HTTPS to test on the tablet.

### Updating

The service worker caches the app for offline use. After changing any file, increase the version in `sw.js` before deploying:

```js
const CACHE = 'partitions-v6'; // was v5
```

The app reloads itself the next time it is opened.

### Files

| File | Role |
|---|---|
| `index.html`, `style.css` | Interface |
| `app.js` | Library, import |
| `viewer.js` | Reader: gestures, zoom, annotations, voice-part bands |
| `optimize.js` | PDF/image to optimised pages |
| `lyrics.js` | Lyrics extraction with Claude, *Paroles* view |
| `store.js` | IndexedDB storage |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installable offline web app |
| `vendor/pdfjs/` | [pdf.js](https://github.com/mozilla/pdf.js) 4.10 (Apache 2.0) |
| `vendor/anthropic/` | [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) 1.20, bundled (Apache 2.0) |
| `optimize.test.mjs` | Self-check: `node optimize.test.mjs` |

---

## Français

Une web app pour lire ses partitions de chorale sur iPad. Elle fonctionne hors ligne, sans compte ni serveur applicatif.

### Fonctions

- **Import** de partitions PDF ou images depuis le sélecteur Fichiers d'iOS, y compris Dropbox, iCloud Drive et Google Drive.
- **Optimisation de la lisibilité.** Les pages passent en niveaux de gris, le papier jauni devient blanc pur, l'encre est foncée et les marges vides sont recadrées.
- **Bibliothèque hors ligne.** Les partitions sont stockées sur l'appareil (IndexedDB), triées par titre, avec une recherche.
- **Tourner les pages.** On balaie de la droite vers la gauche pour la page suivante, de la gauche vers la droite pour la précédente. Les flèches et Page préc./suiv. du clavier marchent aussi, donc on peut utiliser un pédalier Bluetooth.
- **Zoom** en pinçant. Un double-tap revient au zoom normal.
- **Mettre son pupitre en exergue.** L'outil *Pupitre* trace une bande jaune translucide sur une portée, et le bouton 👁 affiche ou masque les bandes.
- **Annotations** à l'Apple Pencil (toujours actif) ou au doigt (mode *Doigt*). L'app propose des stylos rouge et bleu, une gomme et l'annulation.
- **Paroles en texte (optionnel).** Le bouton *Paroles* fait lire par Claude (l'IA d'Anthropic) les paroles du pupitre surligné et les affiche en gros caractères, modifiables et copiables.

Toutes les données restent sur l'iPad. Seule exception : l'extraction des paroles envoie les bandes surlignées à l'API d'Anthropic, quand vous la demandez.

### Extraction des paroles (optionnel)

1. Créez une clé API sur [console.anthropic.com](https://console.anthropic.com). La clé est stockée sur l'iPad : plafonnez ce qu'elle peut dépenser. Les plafonds s'appliquent aux workspaces, pas aux clés :
   - créez un workspace (*Settings → Workspaces → Create workspace*) ;
   - fixez son plafond mensuel (*Spending → Spend limits → Workspace limits → Set limit*) ;
   - créez la clé dans ce workspace.
2. Sur l'ordinateur, collez la clé dans un fichier texte, par exemple `cle-claude.txt`, et enregistrez-le dans Dropbox ou iCloud Drive.
3. Sur l'iPad, ouvrez une partition, touchez *Paroles*, puis *Charger la clé* et choisissez ce fichier. Rien à taper. Vous pouvez ensuite supprimer le fichier.
4. Surlignez votre pupitre avec l'outil *Pupitre*. Chaque bande doit couvrir la portée **et** la ligne de paroles en dessous.
5. Touchez *Extraire les paroles*. Internet est nécessaire une fois ; le texte est ensuite gardé hors ligne. Coût : quelques centimes par page.

### Installer sur son propre serveur

L'app se compose uniquement de fichiers statiques, sans étape de compilation. Seule exigence : le **HTTPS**, car iOS n'installe les web apps et n'active le mode hors ligne qu'en HTTPS.

1. Copiez tous les fichiers de ce dépôt sur votre serveur web, par exemple `/var/www/partitions/`. N'importe quel hébergement statique convient : Apache, nginx, Netlify, Cloudflare Pages, GitHub Pages, etc.
2. Vérifiez que les fichiers `.mjs` sont servis en `text/javascript`. C'est le cas sur la plupart des serveurs. Pour nginx, ajoutez si besoin `types { text/javascript mjs; }`.
3. Ouvrez l'URL dans **Safari** sur l'iPad.
4. Touchez Partager ⬆︎, puis *Sur l'écran d'accueil*.
5. Lancez toujours l'app depuis l'icône de l'écran d'accueil. iOS peut effacer les données d'un site non installé au bout de 7 jours sans visite.

**Tester en local** sur un ordinateur :

```sh
python -m http.server 8000
# puis ouvrir http://localhost:8000
```

`localhost` est considéré comme sécurisé, mais un iPad sur votre réseau ne l'est pas. Passez par le HTTPS pour tester sur la tablette.

### Mettre à jour

Le service worker met l'app en cache pour le hors ligne. Après toute modification, incrémentez la version dans `sw.js` avant de déployer :

```js
const CACHE = 'partitions-v6'; // était v5
```

L'app se recharge d'elle-même à l'ouverture suivante.

### Fichiers

| Fichier | Rôle |
|---|---|
| `index.html`, `style.css` | Interface |
| `app.js` | Bibliothèque, import |
| `viewer.js` | Lecteur : gestes, zoom, annotations, bandes pupitre |
| `optimize.js` | PDF/image vers pages optimisées |
| `lyrics.js` | Extraction des paroles avec Claude, vue *Paroles* |
| `store.js` | Stockage IndexedDB |
| `sw.js`, `manifest.webmanifest`, `icons/` | Web app installable hors ligne |
| `vendor/pdfjs/` | [pdf.js](https://github.com/mozilla/pdf.js) 4.10 (Apache 2.0) |
| `vendor/anthropic/` | [SDK TypeScript d'Anthropic](https://github.com/anthropics/anthropic-sdk-typescript) 1.20, empaqueté (Apache 2.0) |
| `optimize.test.mjs` | Self-check : `node optimize.test.mjs` |
