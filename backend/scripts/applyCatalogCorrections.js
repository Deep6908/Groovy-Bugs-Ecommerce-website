import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import { ensureConnection } from '../runtime.js';
import { prepareManifest } from '../services/catalogManifest.js';

const renamed = new Set(['tote-koi-pair', 'oversized-tee-koi-pair']);
const pictured = 'mdf-keychain-green-day-american-idiot';
const priced = new Set(['metal-keychain', 'oversized-tee']);
const pricing = ({ price, priceMax, priceType }) => ({ price, priceMax, priceType });

try {
  const flags = process.argv.slice(2);
  if (flags.length && (flags.length !== 1 || flags[0] !== '--confirmed-target')) {
    throw new Error('Run without flags to preview, or pass --confirmed-target to apply.');
  }
  const manifest = JSON.parse(await readFile(new URL('../../catalog/approved-products.json', import.meta.url), 'utf8'));
  const products = prepareManifest(manifest).filter(product =>
    priced.has(product.productType) || renamed.has(product.catalogKey) || product.catalogKey === pictured);
  console.log(`${products.length} approved products selected for price, title or photo corrections.`);

  if (flags.length) {
    await ensureConnection();
    const current = await Product.find({ catalogKey: { $in: products.map(product => product.catalogKey) } })
      .select('catalogKey productType variants.gsm').lean();
    const byKey = new Map(current.map(product => [product.catalogKey, product]));
    if (products.some(product => byKey.get(product.catalogKey)?.productType !== product.productType)) {
      throw new Error('The target is missing an expected catalog record or product type. No corrections were applied.');
    }

    const operations = products.map(product => {
      const { catalogKey, productType } = product;
      const fields = priced.has(productType) ? pricing(product) : {};
      if (renamed.has(catalogKey)) Object.assign(fields, { name: product.name, designName: product.designName });
      if (catalogKey === pictured) fields.image = product.image;
      const updateOne = { filter: { catalogKey, productType }, update: { $set: fields } };

      if (productType === 'oversized-tee' && byKey.get(catalogKey).variants?.some(variant => variant.gsm === '220')) {
        const heavy = product.variants.find(variant => variant.gsm === '220');
        for (const [field, value] of Object.entries(pricing(heavy))) fields[`variants.$[heavy].${field}`] = value;
        updateOne.arrayFilters = [{ 'heavy.gsm': '220' }];
      }
      return { updateOne };
    });
    const result = await Product.bulkWrite(operations);
    console.log(`${result.matchedCount} existing products matched. Availability and other catalog fields were preserved.`);
    if (result.matchedCount !== products.length) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.code || error.reason ? 'Catalog corrections could not finish. Check the database target and connection.' : error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
