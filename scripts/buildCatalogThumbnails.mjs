import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';
import { prepareManifest } from '../backend/services/catalogManifest.js';

// Rebuild after adding or replacing local catalog photos in the approved manifest.
const widths = [240, 480, 720];
const prefix = '/images/catalog/';
const products = prepareManifest(JSON.parse(await readFile('catalog/approved-products.json', 'utf8')));
const publicRoot = resolve('public');
const sourcePaths = [...new Set(products.flatMap(product => [product.image, ...product.gallery.map(photo => photo.src)]))]
  .filter(src => src.startsWith(prefix)).sort();
const output = {};

for (const src of sourcePaths) {
  const path = src.slice(prefix.length);
  const original = await readFile(resolve(publicRoot, `images/catalog/${path}`));
  const metadata = await sharp(original).metadata();
  const originalWidth = metadata.autoOrient?.width || metadata.width;
  const sizes = [];
  for (const width of widths.filter(value => value < originalWidth)) {
    const buffer = await sharp(original).rotate().resize({ width }).webp({ quality: 78 }).toBuffer();
    if (buffer.length >= original.length) continue;
    const thumbnail = `/images/catalog-thumbnails/${width}/${path}.webp`;
    const target = resolve(publicRoot, thumbnail.slice(1));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, buffer);
    sizes.push(width);
  }
  if (sizes.length) output[src] = [originalWidth, ...sizes];
}

await writeFile('src/services/catalogThumbnails.json', `${JSON.stringify(output, null, 2)}\n`);
console.log(`Generated responsive image sets for ${Object.keys(output).length} catalog photos.`);
