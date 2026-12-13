import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const TARGET_W = 2048;      // largeur d'un iPad 12,9" en pixels physiques
const MAX_PIXELS = 12e6;    // iOS refuse les canvas > 16,7 Mpx
const GAMMA = 1.5;          // > 1 : fonce les traits fins anti-aliasés

// Convertit un PDF ou une image en pages optimisées. onPage(blob, index, total) est attendu avant la page suivante.
export async function importFile(file, onPage) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    try {
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: scaleFor(base.width, base.height, Infinity) });
        const c = canvas(vp.width, vp.height);
        const cx = c.getContext('2d');
        cx.fillStyle = '#fff';
        cx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: cx, viewport: vp }).promise;
        page.cleanup();
        await onPage(await finish(c), i - 1, pdf.numPages);
      }
      return pdf.numPages;
    } finally {
      pdf.destroy();
    }
  }
  const bmp = await createImageBitmap(file);
  const r = scaleFor(bmp.width, bmp.height, 1); // images : réduire seulement
  const c = canvas(bmp.width * r, bmp.height * r);
  const cx = c.getContext('2d');
  cx.fillStyle = '#fff';
  cx.fillRect(0, 0, c.width, c.height);
  cx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  await onPage(await finish(c), 0, 1);
  return 1;
}

const scaleFor = (w, h, max) => Math.min(max, TARGET_W / w, Math.sqrt(MAX_PIXELS / (w * h)));

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}

async function finish(c) {
  const cx = c.getContext('2d');
  const im = cx.getImageData(0, 0, c.width, c.height);
  const crop = optimizePixels(im.data, c.width, c.height);
  cx.putImageData(im, 0, 0);
  const out = canvas(crop.w, crop.h);
  out.getContext('2d').drawImage(c, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
  c.width = c.height = 0; // libère la mémoire tout de suite (iOS)
  const blob = await new Promise(r => out.toBlob(r, 'image/png'));
  out.width = out.height = 0;
  if (!blob) throw new Error('page trop grande pour être convertie');
  return blob;
}

// Niveaux de gris + papier ramené au blanc pur + encre au noir. Modifie data (RGBA), renvoie le cadre utile.
// shortcut: niveaux globaux ; une photo éclairée de façon inégale demanderait une normalisation locale par tuiles.
export function optimizePixels(d, w, h) {
  const n = w * h, lum = new Uint8Array(n), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const v = (d[4 * i] * 77 + d[4 * i + 1] * 150 + d[4 * i + 2] * 29) >> 8;
    lum[i] = v;
    hist[v]++;
  }
  const pct = p => {
    for (let v = 0, acc = 0; v < 256; v++) if ((acc += hist[v]) >= n * p) return v;
    return 255;
  };
  const white = Math.max(pct(0.5) - 12, 1);                  // la médiane = couleur du papier
  const black = Math.max(0, Math.min(pct(0.005), white - 80));
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    const t = Math.min(1, Math.max(0, (v - black) / (white - black)));
    lut[v] = Math.round(255 * t ** GAMMA);
  }

  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const o = lut[lum[i]];
      d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = o;
      d[4 * i + 3] = 255;
      if (o < 160) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w, h };
  // shortcut: une poussière isolée dans un coin empêche le recadrage ; filtrer les petits amas si ça gêne.
  const m = Math.max(4, Math.round(w * 0.02));
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
  x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
