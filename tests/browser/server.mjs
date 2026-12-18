// Dedicated disposable test entrypoint. Never imported by production code.
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../../backend/app.js';
import User from '../../backend/models/User.js';
import Product from '../../backend/models/Product.js';
import Cart from '../../backend/models/Cart.js';
import Order from '../../backend/models/Order.js';
import { prepareManifest } from '../../backend/services/catalogManifest.js';
import path from 'node:path';
import { mkdtemp, readFile, readdir, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve('.cache/mongodb-binaries');
const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' }, instance: { ip: '127.0.0.1', dbName: 'groovy_browser_disposable' } });
await mongoose.connect(mongo.getUri(), { dbName: 'groovy_browser_disposable', autoIndex: false });
await Promise.all([User.createIndexes(), Product.createIndexes(), Cart.createIndexes(), Order.createIndexes()]);
let outcome = { status: 'failed', retryable: true, code: 'temporary_unavailable' };
const directory = await mkdtemp(path.join(tmpdir(), 'groovy-browser-references-'));
const app = createApp({ identity: { verify: async token => {
  if (!['customer', 'other', 'admin'].includes(token)) throw Error('invalid'); return { sub: `test-${token}`, sid: 'test-session' };
}, getIdentity: async id => ({ id, phoneNumbers: [{ phoneNumber: '+919876543210', verification: { status: id === 'test-customer' ? 'verified' : 'unverified' } }] }),
}, requestSecret: 'browser-test-only-secret-32-characters', configurationCheck: () => [], disableRateLimit: true,
referenceStorage: { directory, bucket: '' },
contactMail: {
  env: { RESEND_API_KEY: 'browser-test-key', OWNER_EMAIL_FROM: 'sender@example.invalid' },
  sendRequest: async () => Response.json({ id: 'browser-test-contact' }),
},
ownerEmail: {
  env: { RESEND_API_KEY: 'browser-test-key', OWNER_EMAIL_FROM: 'sender@example.invalid', OWNER_EMAIL_TO: 'team@example.invalid', STAFF_ORIGIN: 'https://store.example.invalid' },
  sendRequest: async () => Response.json({ id: 'browser-test-email' }),
},
notification: { transport: { configured: true, async send() { return outcome; } }, ownerNumber: '+919876543210' } });
const host = express(); host.use(express.json());
host.post('/__test/reset', async (req, res) => {
  await Promise.all([User.deleteMany({}), Product.deleteMany({}), Cart.deleteMany({}), Order.deleteMany({})]);
  await User.create(['customer', 'other', 'admin'].map(role => ({ clerkId: `test-${role}`, email: `${role}@example.invalid`, firstName: 'Synthetic', role: role === 'admin' ? 'admin' : 'customer' })));
  const product = await Product.create({ name: 'Browser synthetic tee', description: 'Synthetic', category: 'Tees', price: 500, image: '/images/logo.jpg', sizes: [{ size: 'M', price: 550 }], featured: true });
  outcome = { status: 'failed', retryable: true, code: 'temporary_unavailable' };
  res.json({ productId: product._id });
});
host.post('/__test/retry-ready', async (req, res) => {
  outcome = { status: 'accepted', code: 'accepted', messageId: 'synthetic-provider-id' };
  await Order.updateMany({}, { $set: { 'notification.nextAttemptAt': new Date(0) } }); res.json({ ok: true });
});
host.post('/__test/account-history', async (req, res) => {
  const result = await Order.collection.insertOne({ userId: 'test-customer', orderNumber: 'HISTORICAL-ACCOUNT-001',
    createdAt: new Date('2020-01-01T00:00:00Z'), orderStatus: 'delivered',
    items: [{ name: 'Historical tote with a deliberately long product name for wrapping', quantity: 1, price: 350, image: '/missing-test-image.jpg' },
      { name: 'Historical custom poster', quantity: 2, price: 50, mode: 'custom', customization: 'Keep this disposable customization note intact.', options: { size: 'A4' } }],
    statusHistory: [{ status: 'delivered', timestamp: new Date('2020-01-02T00:00:00Z') }] });
  res.json({ id: result.insertedId });
});
host.post('/__test/showcase', async (req, res) => {
  const common = { approval: 'approved', designKey: 'browser-synthetic-riff', designName: 'Synthetic Riff', designKind: 'original', description: 'Synthetic design for testing',
    image: '/images/logo.jpg', imageAlt: 'Groovy Bugz logo, synthetic test image', priceType: 'range', price: 850, priceMax: 900,
    customizable: true, inStock: true, isActive: true, upcoming: false, featured: true, favorite: false, collectionTags: ['music'] };
  const products = prepareManifest({ products: [
    { ...common, name: 'Synthetic Riff Tee', catalogKey: 'browser-riff', slug: 'browser-riff', productType: 'oversized-tee', variants: [
      { key: 'black-m-180', size: 'M', color: 'Black', gsm: '180', priceType: 'range', price: 850, priceMax: 900 },
      { key: 'white-m-180', size: 'M', color: 'White', gsm: '180', priceType: 'range', price: 850, priceMax: 900 },
      { key: 'white-l-180', size: 'L', color: 'White', gsm: '180', priceType: 'range', price: 850, priceMax: 900 },
    ] },
    { ...common, name: 'Synthetic Released Badge', designName: 'Synthetic Released Badge', catalogKey: 'browser-badge', slug: 'browser-badge', productType: 'badge', priceType: 'fixed', price: 30, priceMax: null, customizable: false },
    { ...common, name: 'Synthetic Large Poster', designName: 'Synthetic Large Poster', catalogKey: 'browser-poster', slug: 'browser-poster', productType: 'large-poster', priceType: 'fixed', price: 75, priceMax: null },
    ...(req.query.withKeychain === 'true' ? [{ ...common, name: 'Synthetic MDF Keychain', designName: 'Synthetic MDF Keychain', catalogKey: 'browser-keychain', slug: 'browser-keychain',
      productType: 'mdf-keychain', priceType: 'fixed', price: 60, priceMax: null }] : []),
    { ...common, name: 'Synthetic Record Tote', designName: 'Synthetic Record Tote', catalogKey: 'browser-tote', slug: 'browser-tote', productType: 'tote', price: 350, priceMax: 500, variants: [
      { key: 'standard-natural', quality: 'Standard', color: 'Natural', priceType: 'range', price: 350, priceMax: 400 },
      { key: 'premium-black', quality: 'Premium', color: 'Black', priceType: 'range', price: 450, priceMax: 500 },
    ] },
    ...(req.query.withRegular === 'true' ? [{ ...common, name: 'Synthetic Riff Regular Fit T-shirt', catalogKey: 'browser-riff-regular',
      slug: 'browser-riff-regular', productType: 'regular-tee', price: undefined, priceMax: undefined, priceType: undefined,
      variants: ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'].map(size => ({ key: `black-${size.toLowerCase()}`, size, color: 'Black' })) }] : []),
    ...(req.query.withCropTop === 'true' ? [{ ...common, name: 'Synthetic Crop Top', designName: 'Synthetic Crop Top', catalogKey: 'browser-crop',
      slug: 'browser-crop', productType: 'crop-top', price: undefined, priceMax: undefined, priceType: undefined,
      variants: [{ key: 'black-m', size: 'M', color: 'Black' }] }] : []),
    ...(req.query.withPouch === 'true' ? [{ ...common, name: 'Synthetic Pouch', designName: 'Synthetic Pouch', catalogKey: 'browser-pouch', slug: 'browser-pouch', productType: 'pouch', price: 170, priceMax: 200 }] : []),
  ] });
  await Product.insertMany(products); res.json({ saved: true });
});
host.post('/__test/poster-formats', async (req, res) => {
  const { products } = JSON.parse(await readFile(new URL('../../catalog/approved-products.json', import.meta.url), 'utf8'));
  const formats = products.filter(product => ['a4-poster', 'large-poster'].includes(product.productType));
  await Product.insertMany(prepareManifest({ products: formats }));
  res.json({ count: formats.length });
});
host.post('/__test/apparel', async (req, res) => {
  const { products } = JSON.parse(await readFile(new URL('../../catalog/approved-products.json', import.meta.url), 'utf8'));
  const apparel = products.filter(product => ['oversized-tee', 'regular-tee', 'crop-top'].includes(product.productType));
  await Product.insertMany(prepareManifest({ products: apparel }));
  res.json({ count: apparel.length });
});
host.use(app);
const server = host.listen(5299, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
export async function stop() {
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await mongo.stop();
  for (const name of await readdir(directory)) await unlink(path.join(directory, name));
  await rmdir(directory);
}
