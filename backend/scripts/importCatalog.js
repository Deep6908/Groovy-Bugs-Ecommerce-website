import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import { ensureConnection } from '../runtime.js';
import { prepareManifest } from '../services/catalogManifest.js';

const [, , filename, ...flags] = process.argv;
try {
  if (!filename || flags.some(flag => !['--apply', '--confirmed-target'].includes(flag))) throw new Error('Usage: node backend/scripts/importCatalog.js <manifest.json> [--apply --confirmed-target]');
  const products = prepareManifest(JSON.parse(await readFile(filename, 'utf8')));
  for (const product of products) await new Product(product).validate();
  console.log(`${products.length} approved records validated.`);
  if (flags.includes('--apply')) {
    if (!flags.includes('--confirmed-target')) throw new Error('Review the database target and include --confirmed-target');
    await ensureConnection();
    if (!await Product.collection.indexExists(['catalogKey_1', 'seo.slug_1'])) throw new Error('Prepare catalog indexes first');
    const conflicts = await Product.find({ 'seo.slug': { $in: products.map(item => item.seo.slug) } }).select('seo.slug catalogKey').lean();
    if (conflicts.some(item => !products.some(product => product.catalogKey === item.catalogKey && product.seo.slug === item.seo.slug))) throw new Error('A slug is already in use by another record. Review the manifest before importing.');
    if (products.length) {
      const result = await Product.bulkWrite(products.map(product => ({ updateOne: { filter: { catalogKey: product.catalogKey }, update: { $set: product }, upsert: true } })));
      console.log(`${result.upsertedCount} inserted, ${result.matchedCount} matched by stable catalog key.`);
    }
  }
} catch (error) {
  const show = !error.code && !error.reason && error.name !== 'SyntaxError' && error.name !== 'ValidationError';
  const code = Number.isInteger(error.code) ? ` (database code ${error.code})` : '';
  console.error(show ? error.message : `Catalog validation or import failed${code}. Check the manifest, database and index conflicts.`);
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
