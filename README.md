# Partitions

[English](#english) · [Français](#français)

---

## English

A web app for choir singers to read sheet music on a tablet or computer. It works offline and needs no account or backend.

### Features

- **Import** PDF or image scores from the iOS Files picker, including Dropbox, iCloud Drive and Google Drive.
- **Optimise readability.** Pages are converted to grayscale, yellowed paper is turned pure white, ink is darkened and blank margins are cropped.
- **Offline library.** Scores are stored on the device (IndexedDB) and sorted by title, with search.
- **Page turning.** Swipe right-to-left for the next page and left-to-right for the previous one. Arrow and Page Up/Down keys also work, so a Bluetooth page-turner pedal can be used.
- **Pinch to zoom.** Double-tap resets the zoom.
- **Highlight your voice part.** The *Pupitre* tool draws a translucent yellow band across a staff, and the 👁 button shows or hides the bands.
- **Highlight every voice part automatically (optional).** *Détecter* finds the staves of the whole score, then Claude names them: soprano, alto, tenor, bass or other voice, each with its own colour. Instrument staves are left out. Check the result page by page. To change a band's voice, tap its label and pick another one; the eraser removes a band.
- **Annotate** with Apple Pencil (always active) or with a finger (*Doigt* mode). The app has red and blue pens, an eraser and undo.
- **Lyrics as text (optional).** The *Paroles* button reads the lyrics under your highlighted voice part with Claude (Anthropic's AI) and shows them as large, editable text you can copy.

All data stays on the iPad. The only exceptions are the Claude features, when you ask for them: lyrics and note transcription send the highlighted strips to the Anthropic API, and *Détecter* sends the whole pages.

### Lyrics extraction (optional)

1. Create an API key at [console.anthropic.com](https://console.anthropic.com). The key is stored on the iPad, so cap what it can spend. Spend limits apply to workspaces, not to individual keys:
   - create a workspace (*Settings → Workspaces → Create workspace*);
   - set its monthly limit (*Spending → Spend limits → Workspace limits → Set limit*);
   - create the key in that workspace.
2. On your computer, paste the key into a text file, for example `claude-key.txt`, and save it to Dropbox or iCloud Drive.
3. On the iPad, open a score, tap *Paroles*, then *Charger la clé* and pick that file. Nothing to type. You can then delete the file.
4. Highlight your voice part with the *Pupitre* tool. Each band must cover the staff **and** the lyrics line below it.
5. Tap *Extraire les paroles*. This needs Internet once; the text is then stored for offline use. It costs a few cents per page.

### Listen to each voice part

The *Écouter* button sends the highlighted strips to Claude, which transcribes the notes into [ABC notation](https://abcnotation.com). The app then shows the transcription as a clean score and plays it with a piano sound, keeping the rhythm. The tempo is adjustable in %.

- **All parts at once.** *Tout transcrire* does the notes, then the lyrics, of every highlighted voice part. It asks first, then shows the approximate cost. If a part fails, tap again: only what is missing is redone. Keep the app open meanwhile.
- The list at the top switches voice parts and shows their state: to transcribe, to check, checked.
- **Ensemble** plays and shows the voice parts you tick together, without AI. It refuses to play while a ticked part has a bar of the wrong length or a different number of bars, and lists what to fix.
- **Automatic checks** list suspicious spots: bars with the wrong length, notes outside the voice's range, bars without lyrics, parts with different numbers of bars. They do not catch every mistake. Tick *Vérifié* once you have listened and compared. A new transcription by Claude clears it; your own corrections keep it.
- **Check before trusting it.** The AI can get a note or a rhythm wrong. Compare the transcribed score with the original. To fix a note, open *Corriger les notes*, edit the ABC text and tap *Mettre à jour*.
- If two voice parts share one staff, choose *Voix haute* (stems up) or *Voix basse* (stems down) before transcribing.
- *Paroles sous les notes* then asks Claude to place each syllable under its note, from the original strips. It uses your checked lyrics (*Paroles* view) for spelling. Your note corrections are kept: if Claude changes a single note, the result is rejected.
- It uses the same API key as the lyrics and needs Internet only for the transcription. Playback works offline.
- Older iPads with a side mute switch: web audio is silent while the switch is on mute.

### Back up and restore

*Sauvegarder* (library screen) puts the whole library in one `.partitions` file: scores, optimised pages, annotations, voice-part bands, lyrics and note transcriptions. On the iPad, the share sheet opens: choose *Save to Files*, then Dropbox. If iOS asks for a second tap, the button reads *Enregistrer la sauvegarde*: tap it again.

*Restaurer* reads such a file back. A score already in the library is replaced by its saved version, and other scores are left untouched.

- The Claude API key is never included in the backup. After restoring on another device or address, load it again with *Charger la clé*.
- Data is tied to the site's address. To move the app to another server, back up on the old address, then restore on the new one.

### Publish for the choir (optional, PHP host)

On a host with PHP 8.1 or later, the app can publish scores for the whole choir. It is then installed on that host, not on GitHub Pages.

1. Copy the app to the web folder, for example `www/partitions/`, with `api.php` and `.htaccess`.
2. Copy `config.example.php` to `config.php`. Set `data` to a folder **outside** the web root. Replace the two secrets with long random values (the command is in the file).
3. Put the publishing key (`pub-…`) in a text file in Dropbox. Never put `config.php` there.
4. In the library, tap *Publier*. The first time, choose the key file. The app sends the pages, the named bands and the voice parts ticked *Vérifié*. Personal annotations are never sent.
5. *Mettre à jour* publishes again; *Retirer* removes the score from the server and keeps it in the library.

`api.php` checks the choir code (read only) or the publishing key on every request, accepts only real PNG pages and strict ids, and switches a new version on in one step: an interrupted publication leaves the previous one untouched. Check that `https://your-site/partitions/config.php` shows a blank page or an error, never its contents.

A secret link limits access, but it does not replace permission from the publishers of protected scores.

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
const CACHE = 'partitions-v20'; // was v19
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
| `music.js` | Note transcription to ABC, playback, *Écouter* view |
| `claude.js` | Shared: API key, Claude client, band cropping |
| `detect.js` | Staff detection, without AI |
| `voices.js` | Staff naming with Claude |
| `parts.js` | Voice names and colours, data of each voice part |
| `check.js` | Automatic checks of a transcription, without AI |
| `tutti.js` | All voice parts in one score, without AI |
| `backup.js` | Backup / restore file format |
| `publish.js`, `api.php`, `config.example.php`, `.htaccess` | Publishing for the choir on a PHP host |
| `store.js` | IndexedDB storage |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installable offline web app |
| `vendor/pdfjs/` | [pdf.js](https://github.com/mozilla/pdf.js) 4.10 (Apache 2.0) |
| `vendor/anthropic/` | [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) 1.20, bundled (Apache 2.0) |
| `vendor/abcjs/` | [abcjs](https://github.com/paulrosen/abcjs) 6.7.3 (MIT) |
| `vendor/soundfont/` | Piano notes A1–C7 from [FluidR3_GM](https://github.com/gleitz/midi-js-soundfonts) (CC BY 3.0) |
| `optimize.test.mjs`, `detect.test.mjs`, `check.test.mjs`, `tutti.test.mjs`, `backup.test.mjs` | Self-checks: `node optimize.test.mjs`, `node detect.test.mjs`, `node check.test.mjs`, `node tutti.test.mjs`, `node backup.test.mjs` |

---

## Français

Une web app pour lire ses partitions de chorale sur une tablette ou ordinateur. Elle fonctionne hors ligne, sans compte ni serveur applicatif.

### Fonctions

- **Import** de partitions PDF ou images depuis le sélecteur Fichiers d'iOS, y compris Dropbox, iCloud Drive et Google Drive.
- **Optimisation de la lisibilité.** Les pages passent en niveaux de gris, le papier jauni devient blanc pur, l'encre est foncée et les marges vides sont recadrées.
- **Bibliothèque hors ligne.** Les partitions sont stockées sur l'appareil (IndexedDB), triées par titre, avec une recherche.
- **Tourner les pages.** On balaie de la droite vers la gauche pour la page suivante, de la gauche vers la droite pour la précédente. Les flèches et Page préc./suiv. du clavier marchent aussi, donc on peut utiliser un pédalier Bluetooth.
- **Zoom** en pinçant. Un double-tap revient au zoom normal.
- **Mettre son pupitre en exergue.** L'outil *Pupitre* trace une bande jaune translucide sur une portée, et le bouton 👁 affiche ou masque les bandes.
- **Surligner tous les pupitres automatiquement (optionnel).** *Détecter* trouve les portées de toute la partition, puis Claude les nomme : soprano, alto, ténor, basse ou autre voix, chacune avec sa couleur. Les portées d'instrument sont ignorées. Vérifiez le résultat page par page. Pour changer la voix d'une bande, touchez son étiquette et choisissez ; la gomme retire une bande.
- **Annotations** à l'Apple Pencil (toujours actif) ou au doigt (mode *Doigt*). L'app propose des stylos rouge et bleu, une gomme et l'annulation.
- **Paroles en texte (optionnel).** Le bouton *Paroles* fait lire par Claude (l'IA d'Anthropic) les paroles du pupitre surligné et les affiche en gros caractères, modifiables et copiables.

Toutes les données restent sur l'iPad. Seules exceptions, quand vous les demandez : les paroles et la transcription envoient les bandes surlignées à l'API d'Anthropic, et *Détecter* envoie les pages entières.

### Extraction des paroles (optionnel)

1. Créez une clé API sur [console.anthropic.com](https://console.anthropic.com). La clé est stockée sur l'iPad : plafonnez ce qu'elle peut dépenser. Les plafonds s'appliquent aux workspaces, pas aux clés :
   - créez un workspace (*Settings → Workspaces → Create workspace*) ;
   - fixez son plafond mensuel (*Spending → Spend limits → Workspace limits → Set limit*) ;
   - créez la clé dans ce workspace.
2. Sur l'ordinateur, collez la clé dans un fichier texte, par exemple `cle-claude.txt`, et enregistrez-le dans Dropbox ou iCloud Drive.
3. Sur l'iPad, ouvrez une partition, touchez *Paroles*, puis *Charger la clé* et choisissez ce fichier. Rien à taper. Vous pouvez ensuite supprimer le fichier.
4. Surlignez votre pupitre avec l'outil *Pupitre*. Chaque bande doit couvrir la portée **et** la ligne de paroles en dessous.
5. Touchez *Extraire les paroles*. Internet est nécessaire une fois ; le texte est ensuite gardé hors ligne. Coût : quelques centimes par page.

### Écouter chaque pupitre

Le bouton *Écouter* envoie les bandes surlignées à Claude, qui transcrit les notes en [notation ABC](https://abcnotation.com). L'app affiche alors la transcription en partition propre et la joue au piano, en respectant le rythme. Le tempo est réglable en %.

- **Tous les pupitres d'un coup.** *Tout transcrire* fait les notes, puis les paroles, de chaque pupitre surligné. L'app demande confirmation, puis affiche le coût approximatif. Si un pupitre échoue, touchez à nouveau : seul ce qui manque est refait. Gardez l'app ouverte pendant ce temps.
- La liste en haut change de pupitre et montre son état : à transcrire, à vérifier, vérifié.
- **Ensemble** joue et affiche ensemble les pupitres que vous cochez, sans IA. La lecture est refusée tant qu'un pupitre coché a une mesure de mauvaise durée ou un nombre de mesures différent, et l'app liste ce qu'il faut corriger.
- **Des contrôles automatiques** signalent les endroits suspects : mesures de mauvaise durée, notes hors de la voix, mesures sans paroles, nombres de mesures différents entre pupitres. Ils ne voient pas toutes les erreurs. Cochez *Vérifié* après avoir écouté et comparé. Une nouvelle transcription par Claude décoche la case ; vos propres corrections la laissent cochée.
- **Vérifiez avant de vous y fier.** L'IA peut se tromper de note ou de rythme. Comparez la partition transcrite avec l'originale. Pour corriger une note, ouvrez *Corriger les notes*, modifiez le texte ABC puis touchez *Mettre à jour*.
- Si deux pupitres partagent une portée, choisissez *Voix haute* (hampes en haut) ou *Voix basse* (hampes en bas) avant de transcrire.
- *Paroles sous les notes* demande ensuite à Claude de poser chaque syllabe sous sa note, d'après les bandes d'origine. L'orthographe suit vos paroles vérifiées (vue *Paroles*). Vos corrections de notes sont conservées : si Claude modifie une seule note, le résultat est refusé.
- La même clé API que pour les paroles est utilisée. Internet n'est nécessaire que pour la transcription : la lecture marche hors ligne.
- Sur les anciens iPad avec un bouton latéral « silencieux » : le son web est coupé tant que ce bouton est sur silencieux.

### Sauvegarder et restaurer

*Sauvegarder* (écran bibliothèque) met toute la bibliothèque dans un seul fichier `.partitions` : partitions, pages optimisées, annotations, bandes pupitre, paroles et transcriptions des notes. Sur l'iPad, la feuille de partage s'ouvre : choisissez *Enregistrer dans Fichiers*, puis Dropbox. Si iOS demande un second toucher, le bouton affiche *Enregistrer la sauvegarde* : touchez-le à nouveau.

*Restaurer* relit ce fichier. Une partition déjà présente est remplacée par sa version sauvegardée, et les autres ne sont pas touchées.

- La clé API Claude n'est jamais incluse dans la sauvegarde. Après une restauration sur un autre appareil ou une autre adresse, rechargez-la avec *Charger la clé*.
- Les données sont liées à l'adresse du site. Pour changer d'hébergement : sauvegardez sur l'ancienne adresse, puis restaurez sur la nouvelle.

### Publier pour la chorale (optionnel, hébergement PHP)

Sur un hébergement avec PHP 8.1 ou plus, l'app peut publier les partitions pour toute la chorale. Elle est alors installée sur cet hébergement, pas sur GitHub Pages.

1. Copier l'app dans le dossier web, par exemple `www/partitions/`, avec `api.php` et `.htaccess`.
2. Copier `config.example.php` en `config.php`. Mettre dans `data` un dossier **hors** de la racine web. Remplacer les deux secrets par des valeurs longues et aléatoires (la commande est dans le fichier).
3. Mettre la clé de publication (`pub-…`) dans un fichier texte dans Dropbox. Jamais `config.php`.
4. Dans la bibliothèque, toucher *Publier*. La première fois, choisir le fichier de la clé. L'app envoie les pages, les bandes nommées et les pupitres cochés *Vérifié*. Les annotations personnelles ne sont jamais envoyées.
5. *Mettre à jour* republie ; *Retirer* enlève la partition du serveur et la garde dans la bibliothèque.

`api.php` vérifie à chaque requête le code chorale (lecture seule) ou la clé de publication, n'accepte que de vraies pages PNG et des identifiants stricts, et bascule une nouvelle version d'un coup : une publication interrompue laisse la précédente intacte. Vérifiez que `https://votre-site/partitions/config.php` affiche une page blanche ou une erreur, jamais son contenu.

Un lien secret limite l'accès, mais ne remplace pas l'autorisation des éditeurs pour les partitions protégées.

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
const CACHE = 'partitions-v20'; // était v19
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
| `music.js` | Transcription des notes en ABC, lecture, vue *Écouter* |
| `claude.js` | Partagé : clé API, client Claude, découpe des bandes |
| `detect.js` | Repérage des portées, sans IA |
| `voices.js` | Nommage des portées avec Claude |
| `parts.js` | Noms et couleurs des voix, données de chaque pupitre |
| `check.js` | Contrôles automatiques d'une transcription, sans IA |
| `tutti.js` | Tous les pupitres en une seule partition, sans IA |
| `backup.js` | Format du fichier de sauvegarde / restauration |
| `publish.js`, `api.php`, `config.example.php`, `.htaccess` | Publication pour la chorale sur un hébergement PHP |
| `store.js` | Stockage IndexedDB |
| `sw.js`, `manifest.webmanifest`, `icons/` | Web app installable hors ligne |
| `vendor/pdfjs/` | [pdf.js](https://github.com/mozilla/pdf.js) 4.10 (Apache 2.0) |
| `vendor/anthropic/` | [SDK TypeScript d'Anthropic](https://github.com/anthropics/anthropic-sdk-typescript) 1.20, empaqueté (Apache 2.0) |
| `vendor/abcjs/` | [abcjs](https://github.com/paulrosen/abcjs) 6.7.3 (MIT) |
| `vendor/soundfont/` | Notes de piano A1–C7 issues de [FluidR3_GM](https://github.com/gleitz/midi-js-soundfonts) (CC BY 3.0) |
| `optimize.test.mjs`, `detect.test.mjs`, `check.test.mjs`, `tutti.test.mjs`, `backup.test.mjs` | Self-checks : `node optimize.test.mjs`, `node detect.test.mjs`, `node check.test.mjs`, `node tutti.test.mjs`, `node backup.test.mjs` |
