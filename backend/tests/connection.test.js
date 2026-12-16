import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import handler from '../../api/index.js';
import Cart from '../models/Cart.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import { requestLimitCollection, requestLimitIndex } from '../services/requestLimits.js';

test('the Vercel handler recovers readiness and catalog access after losing its connection', async t => {
  const mongo = await MongoMemoryServer.create({
    binary: { version: '7.0.24', downloadDir: fileURLToPath(new URL('../../.cache/mongodb-binaries', import.meta.url)) },
    instance: { ip: '127.0.0.1' },
  });
  t.after(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  process.env.MONGODB_URI = mongo.getUri('groovy_disposable_connection');
  process.env.CLERK_SECRET_KEY = 'unused-fixture-key';
  process.env.REQUEST_TOKEN_SECRET = 'synthetic-test-secret-32-characters-only';
  process.env.FRONTEND_URL = 'http://localhost:5173';
  process.env.WHATSAPP_TRANSPORT = 'unconfigured';

  const server = createServer(handler).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const get = path => fetch(`http://127.0.0.1:${server.address().port}${path}`);

  const initial = await get('/api/products');
  assert.equal(initial.status, 200);
  await initial.json();
  await Promise.all([Order.createIndexes(), User.createIndexes(), Cart.createIndexes()]);
  await requestLimitCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: requestLimitIndex });
  await Product.create({ name: 'Synthetic tee', description: 'Test design', category: 'Tees', price: 500, image: '/images/logo.jpg', inventory: 7 });

  await mongoose.disconnect();
  const [ready, catalog] = await Promise.all([get('/api/ready'), get('/api/products')]);
  const [readiness, listing] = await Promise.all([ready.json(), catalog.json()]);
  assert.deepEqual([ready.status, catalog.status], [200, 200], JSON.stringify({ readiness, listing }));
  assert.equal(readiness.status, 'ready');
  assert.deepEqual(listing.products.map(product => product.name), ['Synthetic tee']);
});
