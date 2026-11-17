// scripts/optimize-flyers.mjs
//
// Uso:
//   1. Pon tus flyers ORIGINALES en la carpeta  flyers-source/
//      con los nombres flyer1.jpg, flyer2.png, ... (jpg/png/webp/avif, da igual la extensión)
//   2. npm run flyers
//
// Genera:
//   public/flyers/flyerN.webp          -> versión grande (se ve al hacer click)
//   public/flyers/thumbs/flyerN.webp   -> miniatura (la que se ve en la galería)
//   src/data/flyers.json               -> lista con las medidas reales de cada flyer
//
// Los originales NO se tocan ni se suben al sitio (flyers-source/ está en .gitignore).

import sharp from 'sharp';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SRC = 'flyers-source';
const OUT = 'public/flyers';
const THUMBS = path.join(OUT, 'thumbs');
const MANIFEST = 'src/data/flyers.json';

const FULL_MAX = 1600;   // lado más largo de la versión grande, en px
const FULL_QUALITY = 80;
const THUMB_HEIGHT = 480; // alto de la miniatura, en px
const THUMB_QUALITY = 75;

let entries;
try {
  entries = await readdir(SRC);
} catch {
  console.error(`No encuentro la carpeta "${SRC}". Créala en la raíz del proyecto y mete ahí flyer1.jpg ... flyerN.jpg`);
  process.exit(1);
}

const flyers = entries
  .map((file) => {
    const m = file.match(/^flyer(\d+)\.(jpe?g|png|webp|avif)$/i);
    return m ? { file, id: Number(m[1]) } : null;
  })
  .filter(Boolean)
  .sort((a, b) => a.id - b.id);

if (flyers.length === 0) {
  console.error(`No hay archivos con nombre flyerN.(jpg|png|webp|avif) dentro de "${SRC}".`);
  process.exit(1);
}

await mkdir(THUMBS, { recursive: true });

const kb = (n) => `${Math.round(n / 1024)} KB`;
const manifest = [];
let totalFull = 0;
let totalThumbs = 0;

for (const { file, id } of flyers) {
  const input = path.join(SRC, file);

  const full = await sharp(input)
    .rotate() // respeta la orientación EXIF
    .resize({ width: FULL_MAX, height: FULL_MAX, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: FULL_QUALITY })
    .toFile(path.join(OUT, `flyer${id}.webp`));

  await sharp(input)
    .rotate()
    .resize({ height: THUMB_HEIGHT, withoutEnlargement: true })
    .webp({ quality: THUMB_QUALITY })
    .toFile(path.join(THUMBS, `flyer${id}.webp`));

  const thumbSize = (await stat(path.join(THUMBS, `flyer${id}.webp`))).size;
  totalFull += full.size;
  totalThumbs += thumbSize;
  manifest.push({ id, w: full.width, h: full.height });
  console.log(`flyer${id}: ${full.width}x${full.height}  grande ${kb(full.size)}  miniatura ${kb(thumbSize)}`);
}

await writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');

console.log('');
console.log(`${flyers.length} flyers listos.`);
console.log(`Miniaturas: ${kb(totalThumbs)} en total · Grandes: ${kb(totalFull)} en total`);
console.log(`Lista actualizada en ${MANIFEST}`);
