import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, unlink, rmdir, writeFile, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { verifyToken } from '@clerk/backend';
import sharp from 'sharp';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import Cart from '../models/Cart.js';
import { mockTransport, ownerMessage } from '../services/notifications.js';
import { createMetaWhatsAppTransport } from '../services/metaWhatsApp.js';
import { ownerEmailService } from '../services/ownerEmail.js';
import { resendTransport } from '../services/resend.js';
import { publicAvailability } from '../services/requestContract.js';
import { referenceService } from '../services/references.js';
import { prepareManifest } from '../services/catalogManifest.js';
import { requestLimitCollection, requestLimitIndex } from '../services/requestLimits.js';
let mongo, server, base, app, customer, other, product, sends;
const secret = 'synthetic-test-secret-32-characters-only';
const emailEnv = { RESEND_API_KEY: 'synthetic-api-key', OWNER_EMAIL_FROM: 'sender@example.invalid', OWNER_EMAIL_TO: 'team@example.invalid', STAFF_ORIGIN: 'https://store.example.invalid' };
const identity = {
  verify: async token => { if (!['customer', 'other', 'admin', 'new', 'disabled', 'conflict'].includes(token)) throw Error('invalid'); return { sub: `test-${token}`, sid: 'test-session' }; },
  getIdentity: async sub => ({ id: sub, primaryEmailAddressId: 'primary', firstName: '', lastName: null,
    emailAddresses: [{ id: 'primary', emailAddress: sub === 'test-conflict' ? 'customer@example.invalid' : `${sub}@example.invalid`, verification: { status: 'verified' } }],
    phoneNumbers: [{ phoneNumber: '+919876543210', verification: { status: sub === 'test-customer' ? 'verified' : 'unverified' } }] }),
};
async function start(notification) {
  app = createApp({ identity, requestSecret: secret, disableRateLimit: true, configurationCheck: () => [], notification: notification ?? { ownerNumber: '' }, ownerEmail: { env: {} } });
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`;
}
const call = async (url, { method = 'GET', token, body, headers = {} } = {}) => {
  const response = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
};
const payload = () => ({ items: [{ productId: String(product._id), quantity: 2, options: { size: 'M', fit: 'Regular Fit' }, customization: 'Synthetic print' }], contact: { name: 'Synthetic customer', phone: '+919876543210', preferredMethod: 'whatsapp' }, delivery: { city: 'Synthetic city' }, notes: 'Synthetic note' });
const submit = (body = payload(), key = randomUUID(), token = 'customer', extra = {}) => call('/api/orders', { method: 'POST', token, body, headers: { 'Idempotency-Key': key, ...extra } });
const curated = (fields = {}) => ({ approval: 'approved', catalogKey: 'synthetic-riff-tee', slug: 'synthetic-riff-tee', designKey: 'synthetic-riff',
  designName: 'Synthetic Riff', designKind: 'original', name: 'Synthetic Riff Tee', description: 'Disposable fixture', productType: 'oversized-tee', material: 'Synthetic fixture material',
  priceType: 'range', price: 850, priceMax: 1050, image: '/images/logo.jpg', imageAlt: 'Synthetic fixture',
  variants: [{ key: 'black-m-180', size: 'M', color: 'Black', gsm: '180', priceType: 'range', price: 850, priceMax: 900 },
    { key: 'white-l-220', size: 'L', color: 'White', gsm: '220', priceType: 'range', price: 1000, priceMax: 1050 }],
  inStock: true, customizable: true, isActive: true, upcoming: false, featured: false, favorite: false, collectionTags: ['music'], ...fields });
async function createCurated(fields) { return Product.create(prepareManifest({ products: [curated(fields)] })[0]); }
const curatedPayload = (product, fields = {}, delivery = {}) => ({ ...payload(), delivery, items: [{ productId: String(product._id), quantity: 2, ...fields }] });
async function withPrivateDirectory(run) {
  const directory = await mkdtemp(path.join(tmpdir(), 'groovy-disposable-'));
  try { return await run(directory); } finally {
    for (const name of await readdir(directory)) await unlink(path.join(directory, name));
    await rmdir(directory);
  }
}
before(async () => {
  process.env.MONGOMS_DOWNLOAD_DIR = path.resolve('../.cache/mongodb-binaries');
  mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' }, instance: { ip: '127.0.0.1', dbName: 'groovy_disposable_tests' } });
  const uri = mongo.getUri(); assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/);
  await mongoose.connect(uri, { dbName: 'groovy_disposable_tests', autoIndex: false });
  await Promise.all([User.createIndexes(), Product.createIndexes(), Cart.createIndexes(), Order.createIndexes()]);
  await requestLimitCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: requestLimitIndex });
  await start();
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); if (mongo) await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Product.deleteMany({}), Cart.deleteMany({}), Order.deleteMany({})]);
  [customer, other] = await User.create(['customer', 'other', 'admin'].map(role => ({ clerkId: `test-${role}`, email: `${role}@example.invalid`, firstName: 'Synthetic', lastName: '', role: role === 'admin' ? 'admin' : 'customer' })));
  product = await Product.create({ name: 'Synthetic tee', description: 'Synthetic catalog', category: 'Tees', price: 500, image: '/images/logo.jpg', inventory: 7, sizes: [{ size: 'M', price: 550 }] });
  app.locals.notifications = createApp({ notification: { ownerNumber: '' } }).locals.notifications; sends = 0;
  app.locals.ownerEmail = ownerEmailService({ env: {} });
});
test('contact sends all topics to the official inbox and surfaces failed attempts', async () => {
  const messages = [];
  let accepted = true;
  app.locals.contactMail = resendTransport({ env: emailEnv, sendRequest: async (url, options) => {
    messages.push({ url, key: options.headers['Idempotency-Key'], ...JSON.parse(options.body) });
    return accepted ? Response.json({ id: 'synthetic-contact-id' }) : Response.json({}, { status: 403 });
  } });
  const note = { email: 'customer@example.invalid', message: 'A synthetic message.', topic: 'question' };
  const headers = { 'Idempotency-Key': randomUUID() };
  const send = body => call('/api/contact', { method: 'POST', headers, body });
  assert.equal((await send({ ...note, to: 'someone@example.invalid' })).status, 400);
  assert.equal((await send({ ...note, email: 'customer@example.invalid\r\nBcc: someone@example.invalid' })).status, 400);
  assert.equal((await send({ ...note, topic: ['review'] })).status, 400);
  assert.equal(messages.length, 0);
  for (const topic of ['question', 'feedback', 'review']) {
    headers['Idempotency-Key'] = randomUUID();
    const response = await send({ ...note, topic });
    assert.equal(response.status, 202);
    assert.deepEqual(response.body, { accepted: true });
    assert.equal(response.cache, 'no-store');
    const last = messages.at(-1);
    assert.equal(last.url, 'https://api.resend.com/emails');
    assert.equal(last.key, `groovy-bugz-contact/${headers['Idempotency-Key']}`);
    assert.deepEqual(last.to, ['groovy.bugz1@gmail.com']);
    assert.equal(last.reply_to, note.email);
    assert.match(last.subject, new RegExp(topic, 'i'));
    assert(last.text.includes(note.message));
  }
  accepted = false;
  headers['Idempotency-Key'] = randomUUID();
  assert.equal((await send(note)).status, 502);
});

test('new requests trigger one staff-only email after saving, including concurrent repeats', async () => {
  const messages = [];
  app.locals.ownerEmail = ownerEmailService({ env: emailEnv, sendRequest: async (url, options) => {
    messages.push({ url, options, stored: await Order.findOne() });
    return Response.json({ id: 'synthetic-email-id' });
  } });
  const key = randomUUID();
  const results = await Promise.all(Array.from({ length: 4 }, () => submit(payload(), key)));
  assert.equal(results.filter(result => result.status === 201).length, 1);
  assert(results.every(result => result.body.saved && result.body.request.ownerEmailStatus === undefined));
  assert.equal(await Order.countDocuments(), 1);
  assert.equal(messages.length, 1);
  const { url, options, stored } = messages[0];
  assert.equal(stored.requestStatus, 'submitted');
  assert.equal(stored.ownerEmailStatus, 'pending');
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(options.headers['Idempotency-Key'], `groovy-bugz-request/${stored.orderNumber}`);
  const message = JSON.parse(options.body);
  assert.deepEqual(message.to, [emailEnv.OWNER_EMAIL_TO]);
  assert.equal(message.from, emailEnv.OWNER_EMAIL_FROM);
  assert.match(message.subject, new RegExp(stored.orderNumber));
  assert(message.text.includes(`${emailEnv.STAFF_ORIGIN}/admin/orders?request=${stored._id}`));
  assert.doesNotMatch(message.text, /Synthetic|9876543210/);
  const staff = await call('/api/orders', { token: 'admin' });
  assert.equal(staff.body.automaticOwnerEmail, true);
  assert.equal(staff.body.orders[0].ownerEmailStatus, 'accepted');
  assert.equal((await call(`/api/orders/${stored._id}`, { token: 'customer' })).body.order.ownerEmailStatus, undefined);
});
test('email rejection and an uncertain response leave guest requests saved and visible', async () => {
  const session = await call('/api/orders/guest-session', { method: 'POST', body: {} });
  for (const [providerStatus, expected] of [[403, 'failed'], [503, 'unknown']]) {
    app.locals.ownerEmail = ownerEmailService({ env: emailEnv, sendRequest: async () => Response.json({}, { status: providerStatus }) });
    const result = await submit(payload(), randomUUID(), null, { 'X-Guest-Token': session.body.guestToken });
    assert.equal(result.status, 201);
    assert.equal(result.body.request.requestStatus, 'submitted');
    assert.equal(result.body.request.notification.status, 'unconfigured');
    const detail = await call(`/api/orders/${result.body.request._id}`, { token: 'admin' });
    assert.equal(detail.body.order.ownerEmailStatus, expected);
  }
  const attention = await call('/api/orders?emailAlert=attention&limit=1', { token: 'admin' });
  assert.equal(attention.body.pagination.totalOrders, 2);
  assert.equal(attention.body.orders.length, 1);
  const failed = await call('/api/orders?emailAlert=failed', { token: 'admin' });
  assert.deepEqual(failed.body.orders.map(order => order.ownerEmailStatus), ['failed']);
  assert.equal((await call('/api/orders?emailAlert=made-up', { token: 'admin' })).status, 400);
  assert.equal((await call('/api/orders?emailAlert=attention', { token: 'customer' })).status, 403);
});
test('HTTP role/owner controls are enforced independently of frontend guards', async () => {
  for (const url of ['/api/orders', '/api/products/admin/all']) {
    assert.equal((await call(url)).status, 401); assert.equal((await call(url, { token: 'bad' })).status, 401);
    assert.equal((await call(url, { token: 'customer' })).status, 403); assert.equal((await call(url, { token: 'admin' })).status, 200);
  }
  assert.equal((await call('/api/cart/test-other', { token: 'customer' })).status, 403);
  assert.equal((await call(`/api/users/${other._id}`, { token: 'customer' })).status, 403);
  const me = await call('/api/auth/me', { token: 'customer' }); assert.equal(me.cache, 'no-store'); assert.equal(me.body.user.role, 'customer');
});
test('profile field allowlists reject roles, flags, identities, stats, operators and dotted nested input', async () => {
  for (const body of [{ role: 'admin' }, { isActive: false }, { totalSpent: 100 }, { clerkId: 'test-other' }, { password: 'synthetic' }, { $set: { role: 'admin' } }, { 'role.x': 'admin' }, { firstName: { $ne: 'x' } }]) {
    assert.equal((await call(`/api/users/${customer._id}`, { method: 'PUT', token: 'customer', body })).status, 400);
  }
  assert.equal((await User.findById(customer._id)).role, 'customer');
  assert.equal((await call(`/api/users/${customer._id}`, { method: 'PUT', token: 'customer', body: { firstName: 'Changed' } })).status, 200);
  assert.equal((await call('/api/users', { method: 'POST', token: 'customer', body: { clerkId: 'forged' } })).status, 403);
});
test('verified new identity provisions concurrently without body claims or email account linking', async () => {
  assert.equal((await call('/api/users/clerk-sync', { method: 'POST', token: 'new', body: { email: 'forged@example.invalid' } })).status, 400);
  const results = await Promise.all(Array.from({ length: 5 }, () => call('/api/users/clerk-sync', { method: 'POST', token: 'new', body: {} })));
  assert(results.every(r => r.status === 200)); assert.equal(await User.countDocuments({ clerkId: 'test-new' }), 1);
  assert.equal((await User.findOne({ clerkId: 'test-new' })).lastName, '');
  assert.equal((await call('/api/users/clerk-sync', { method: 'POST', token: 'conflict', body: {} })).status, 409);
  await User.create({ clerkId: 'test-disabled', email: 'disabled@example.invalid', firstName: 'Disabled', isActive: false });
  assert.equal((await call('/api/users/clerk-sync', { method: 'POST', token: 'disabled', body: {} })).status, 403);
});
test('real Clerk SDK checks signature, expiry and authorized party with a 3072-bit key', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
  const jwtKey = publicKey.export({ type: 'spki', format: 'pem' });
  const now = Math.floor(Date.now() / 1000);
  const authorizedParties = ['http://localhost:5173'];
  const issue = (claims = {}) => {
    const header = { alg: 'RS256', typ: 'JWT', cat: 'cl_B7d4PD111AAA' };
    const payload = { sub: 'test-customer', sid: 'session', azp: authorizedParties[0], iat: now - 120, exp: now + 120, ...claims };
    const input = [header, payload].map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.');
    return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
  };
  const jwt = issue();
  const options = { jwtKey, authorizedParties };
  assert.equal((await verifyToken(jwt, options)).sub, 'test-customer');
  await assert.rejects(verifyToken(issue({ azp: 'https://other.example.invalid' }), options));
  await assert.rejects(verifyToken(issue({ exp: now - 60 }), options));
  const parts = jwt.split('.'); parts[1] = Buffer.from(JSON.stringify({ sub: 'test-admin' })).toString('base64url');
  await assert.rejects(verifyToken(parts.join('.'), options));
});
test('CORS preflight permits the configured storefront and denies other origins', async () => {
  const storefront = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0];
  const preflight = origin => fetch(base + '/api/users/clerk-sync', {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' },
  });
  const allowed = await preflight(storefront);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), storefront);
  assert.match(allowed.headers.get('access-control-allow-headers'), /authorization/i);
  const denied = await preflight('https://unlisted-storefront.example.invalid');
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
});
test('validation rejects unavailable products/options/quantities and caller prices/names/identities', async () => {
  for (const change of [b => { b.userId = 'test-other'; }, b => { b.items[0].price = 0; }, b => { b.items[0].name = 'forged'; }, b => { b.subtotal = 0; }, b => { b.items[0].quantity = 0; }, b => { b.items[0].quantity = 51; }, b => { b.items[0].options.size = 'fabricated'; }, b => { b.items[0].options.fit = 'fabricated'; }, b => { b.contact.phone = '0000000000'; }]) {
    const body = payload(); change(body); assert.equal((await submit(body)).status, 400);
  }
  await Product.updateOne({ _id: product._id }, { $set: { customizable: false } }); assert.equal((await submit()).status, 400);
  await Product.updateOne({ _id: product._id }, { $set: { customizable: true, isActive: false } }); assert.equal((await submit()).status, 400);
  assert.equal((await call(`/api/products/${product._id}`)).status, 404);
  assert.deepEqual((await call('/api/products/category/Tees')).body, []);
  assert.equal((await Product.countDocuments(publicAvailability)), 0);
});
test('durable idempotency handles duplicates, mismatched content and lost-response recovery without sale effects', async () => {
  const key = randomUUID(); const body = payload();
  const results = await Promise.all(Array.from({ length: 5 }, () => submit(body, key)));
  assert(results.every(r => [200, 201].includes(r.status))); assert.equal(new Set(results.map(r => r.body.request._id)).size, 1);
  assert.equal(await Order.countDocuments(), 1);
  const order = results[0].body.request;
  assert.equal(order.requestStatus, 'submitted'); assert.equal(order.pricing.shipping, 'to_be_confirmed'); assert.equal(order.items[0].price, 550); assert.equal(order.items[0].priceType, 'starting');
  assert.equal(order.paymentMethod, undefined); assert.equal(order.totalAmount, undefined);
  body.notes = 'Different'; assert.equal((await submit(body, key)).status, 409);
  assert.equal((await submit(payload(), key)).body.request._id, order._id);
  assert.equal((await Product.findById(product._id)).inventory, 7); assert.equal((await User.findById(customer._id)).totalSpent, 0);
  assert.equal((await call(`/api/orders/${order._id}`, { token: 'other' })).status, 404);
  assert.equal((await call(`/api/orders/${order._id}`)).status, 401);
  assert.equal((await call(`/api/orders/${order._id}`, { token: 'customer' })).status, 200);
});
test('guest ownership/access is server-controlled, token scoped and never clears account carts', async () => {
  await Cart.create({ userId: 'test-other', items: [] });
  const guest = (await call('/api/orders/guest-session', { method: 'POST', body: {} })).body.guestToken;
  const result = await submit(payload(), randomUUID(), null, { 'X-Guest-Token': guest }); assert.equal(result.status, 201);
  const id = result.body.request._id; const token = result.body.requestToken;
  assert.equal((await call(`/api/orders/${id}`)).status, 401);
  assert.equal((await call(`/api/orders/${id}`, { headers: { 'X-Request-Token': token } })).status, 200);
  const second = await submit(payload(), randomUUID(), null, { 'X-Guest-Token': guest });
  assert.equal((await call(`/api/orders/${second.body.request._id}`, { headers: { 'X-Request-Token': token } })).status, 404);
  assert.equal((await Order.findById(id)).userId, null); assert.equal(await Cart.countDocuments({ userId: 'test-other' }), 1);
});
test('claiming a saved guest request requires its secret and a provider-verified matching phone', async () => {
  const guest = (await call('/api/orders/guest-session', { method: 'POST', body: {} })).body.guestToken;
  const key = randomUUID();
  const extra = { 'X-Guest-Token': guest };
  assert.equal((await submit(payload(), key, 'expired', extra)).status, 401);
  assert.equal((await submit(payload(), key, null, { ...extra, Authorization: '' })).status, 401);
  assert.equal(await Order.countDocuments(), 0);
  const saved = await submit(payload(), key, null, extra);
  const { _id, orderNumber } = saved.body.request;
  const claim = (token, code = saved.body.requestToken) => call(`/api/orders/${_id}/claim`, {
    method: 'POST', token, body: {}, headers: { 'X-Request-Token': code },
  });
  await User.updateOne({ clerkId: 'test-other' }, { $set: { phone: payload().contact.phone } });
  assert.equal((await claim('other')).status, 403);
  assert.equal((await claim('customer', 'wrong')).status, 404);
  assert.equal((await claim(null)).status, 401);
  assert.equal((await call(`/api/orders/${_id}`, { token: 'other', headers: { 'X-Request-Token': saved.body.requestToken } })).status, 404);
  const claims = await Promise.all([claim('customer'), claim('customer')]);
  assert(claims.every(result => result.status === 200 && result.body.order.orderNumber === orderNumber));
  assert.equal((await call('/api/orders/user/test-customer', { token: 'customer' })).body.orders[0]._id, _id);
  assert.equal((await call('/api/orders/user/test-other', { token: 'other' })).body.orders.length, 0);
  assert.equal((await claim('other')).status, 404);
  assert.equal((await call(`/api/orders/${_id}`, { headers: { 'X-Request-Token': saved.body.requestToken } })).status, 404);
  assert.equal((await submit(payload(), key, null, extra)).status, 404);
});
test('cart merge is atomic and replay-safe, combines identical quantities and refuses to drop overflow', async () => {
  const [item] = payload().items;
  const cart = '/api/cart/test-customer';
  const update = await call(cart, { method: 'PUT', token: 'customer', body: { items: [item], revision: 0 } });
  assert.equal(update.status, 200);
  const transfer = { mergeKey: randomUUID(), items: [item, { ...item, options: { ...item.options, fit: 'Oversized Fit' } }] };
  const merge = (body, token = 'customer') => call(cart + '/guest-merge', { method: 'POST', token, body });
  assert.equal((await merge(transfer, 'other')).status, 403);
  const results = await Promise.all([merge(transfer), merge(transfer)]);
  assert(results.every(result => result.status === 200));
  const [combined, different] = results[1].body.cart.items;
  assert.equal(combined.quantity, 4);
  assert.equal(combined.totalPrice, 2200);
  assert.equal(different.quantity, 2);
  assert.equal((await merge({ mergeKey: randomUUID(), items: [{ ...item, quantity: 50 }] })).status, 422);
  assert.equal((await call(cart, { token: 'customer' })).body.cart.revision, 2);
  assert.equal((await submit({ ...payload(), items: [item, item] })).status, 400);
});
test('staff recovery gives a legacy guest a temporary claim code without enabling tracking', async () => {
  const legacy = await Order.collection.insertOne({ orderNumber: 'LEGACY-GUEST-RECOVERY-01', userId: null,
    shippingAddress: { phone: '98765 43210' }, items: [{ name: 'Historical item', quantity: 1 }] });
  const id = legacy.insertedId.toString();
  const issue = token => call(`/api/orders/${id}/claim-code`, { method: 'POST', token, body: {} });
  const claim = code => call(`/api/orders/${id}/claim`, { method: 'POST', token: 'customer', body: {}, headers: { 'X-Request-Token': code } });
  assert.equal((await issue('customer')).status, 403);
  const issued = await issue('admin');
  assert.equal(issued.status, 201);
  const token = issued.body.code.split('.')[1];
  assert.equal((await call(`/api/orders/${id}`, { headers: { 'X-Request-Token': token } })).status, 404);
  await Order.updateOne({ _id: legacy.insertedId }, { $set: { 'guestClaim.expiresAt': new Date(0) } });
  assert.equal((await claim(token)).status, 404);
  const replacement = (await issue('admin')).body.code.split('.')[1];
  assert.equal((await claim(token)).status, 404);
  const result = await claim(replacement);
  assert.equal(result.status, 200);
  assert.equal(result.body.order.orderNumber, 'LEGACY-GUEST-RECOVERY-01');
  assert.equal(result.body.order.guestClaim, undefined);
  assert.equal((await issue('admin')).status, 404);
});
test('cart merge transfers private custom reference access only to the destination account', async () => withPrivateDirectory(async directory => {
  const original = app.locals.references;
  const references = app.locals.references = referenceService({ directory, bucket: '' });
  try {
    const guestToken = (await call('/api/orders/guest-session', { method: 'POST', body: {} })).body.guestToken;
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } }).png().toBuffer();
    const reference = await references.store(png, 'image/png', app.locals.access.scope(guestToken));
    const body = payload();
    body.items[0].references = [reference];
    const path = '/api/cart/test-customer/guest-merge';
    const transfer = { items: body.items, mergeKey: randomUUID() };
    const merge = token => call(path, { method: 'POST', token: 'customer', body: transfer, headers: { 'X-Guest-Token': token } });
    assert.equal((await submit(body)).status, 422);
    assert.equal((await merge(app.locals.access.issueGuest())).status, 422);
    assert.equal((await merge(guestToken)).status, 200);
    assert.equal((await submit(body, randomUUID(), 'other')).status, 422);
    assert.equal((await submit(body)).status, 201);
  } finally { app.locals.references = original; }
}));
test('guest rate limits are shared across app instances and disregard untrusted proxy headers', async () => {
  await requestLimitCollection().deleteMany({});
  const makeServer = () => createApp({ requestSecret: secret }).listen(0, '127.0.0.1');
  const servers = [makeServer(), makeServer()];
  try {
    await Promise.all(servers.map(listener => new Promise(resolve => listener.once('listening', resolve))));
    const statuses = [];
    for (let attempt = 0; attempt <= 20; attempt++) {
      const { port } = servers[attempt % 2].address();
      const response = await fetch(`http://127.0.0.1:${port}/api/orders/guest-session`, { method: 'POST', body: '{}',
        headers: { 'Content-Type': 'application/json', 'X-Vercel-Forwarded-For': `192.0.2.${attempt + 1}` } });
      statuses.push(response.status);
      await response.body.cancel();
    }
    assert.deepEqual(statuses, [...Array(20).fill(200), 429]);
  } finally { await Promise.all(servers.map(listener => new Promise(resolve => listener.close(resolve)))); }
});
test('availability mutations are allowlisted and desired-state updates are idempotent', async () => {
  assert.equal((await call(`/api/products/${product._id}`, { method: 'PUT', token: 'admin', body: { $set: { inStock: false } } })).status, 400);
  assert.equal((await call(`/api/products/${product._id}`, { method: 'PUT', token: 'admin', body: { reviews: [] } })).status, 400);
  for (let i = 0; i < 2; i++) assert.equal((await call(`/api/products/${product._id}/stock`, { method: 'PATCH', token: 'admin', body: { inStock: false } })).body.inStock, false);
  assert.equal((await submit()).status, 400);
  assert.equal((await call('/api/products')).body.products.length, 0);
  const browse = await call('/api/products?showcase=true&placement=designs');
  assert.equal(browse.body.products.length, 1);
  assert.equal(browse.body.products[0].inStock, false);
  const detail = await call(`/api/products/${product._id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.inStock, false);
  assert.equal((await call(`/api/products/${product._id}/stock`, { method: 'PATCH', token: 'admin', body: { inStock: true } })).body.inStock, true);
  assert.equal((await submit()).status, 201);
});
test('admin product search and filters scope counts and pagination across the full catalog', async () => {
  const tee = await createCurated();
  const common = { description: 'Fixture product', price: 75, image: '/images/logo.jpg' };
  const [upcoming, disabled, unavailable] = await Product.create([
    { ...common, name: 'Filter target upcoming', category: 'Posters', upcoming: true, inStock: false },
    { ...common, name: 'Filter target disabled', category: 'Posters', upcoming: true, isActive: false },
    { ...common, name: 'Filter target unavailable', category: 'Posters', inStock: false },
  ]);
  const list = (params, token = 'admin') => call('/api/products/admin/all?' + new URLSearchParams(params), { token });
  const scoped = { search: 'FILTER TARGET', category: 'Posters', limit: '1' };
  const second = await list({ ...scoped, page: '2' });
  assert.deepEqual(second.body.pagination, { currentPage: 2, totalPages: 3, totalProducts: 3 });
  assert.equal(second.body.products.length, 1);
  const available = await list({ category: 'Tees', availability: 'available', search: tee.catalogKey });
  assert.deepEqual(available.body.products.map(item => item._id), [String(tee._id)]);
  assert.equal((await list({ search: tee.designName })).body.pagination.totalProducts, 1);
  for (const [availability, product] of Object.entries({ upcoming, disabled, unavailable })) {
    const filtered = await list({ ...scoped, availability });
    assert.deepEqual(filtered.body.products.map(item => item._id), [String(product._id)]);
    assert.equal(filtered.body.pagination.totalProducts, 1);
  }
  assert.equal((await list({ search: '.*' })).body.pagination.totalProducts, 0);
  assert.equal((await list({ category: 'other' })).status, 400);
  assert.equal((await list({ availability: 'other' })).status, 400);
  assert.equal((await list(scoped, 'customer')).status, 403);
});
test('approved option combinations and price ranges are enforced and follow the saved design snapshot', async () => {
  const tee = await createCurated();
  const order = curatedPayload(tee, { variantId: 'white-l-220', mode: 'original' });
  assert.equal((await submit({ ...order, items: [null] })).status, 400);
  assert.equal((await submit(curatedPayload(tee, { variantId: 'black-l-220' }))).status, 400);
  assert.equal((await submit(curatedPayload(tee, { variantId: 'white-l-220', options: { color: 'Black' } }))).status, 400);
  assert.equal((await call('/api/products?color=Black&gsm=220')).body.products.length, 0);
  assert.equal((await call('/api/products?color=Black&gsm=180&tag=music')).body.products.length, 1);
  const first = await submit(order);
  assert.equal(first.status, 201);
  assert.deepEqual(first.body.request.items[0].options, { size: 'L', color: 'White', gsm: '220', fit: 'Oversized Fit' });
  assert.equal(first.body.request.pricing.indicativeSubtotal, 2000);
  assert.equal(first.body.request.pricing.indicativeSubtotalMax, 2100);
  assert.equal(first.body.request.pricing.shipping, 'to_be_confirmed');
  const custom = await submit(curatedPayload(tee, { variantId: 'white-l-220', mode: 'custom', printText: 'Synthetic lyric-free copy', preferredColor: 'Blue' }));
  assert.equal(custom.status, 201);
  await Product.updateOne({ _id: tee._id }, { $set: { designName: 'Changed display name', price: 1 } });
  const saved = (await call(`/api/orders/${custom.body.request._id}`, { token: 'admin' })).body.order.items[0];
  assert.equal(saved.designName, 'Synthetic Riff'); assert.equal(saved.price, 1000); assert.equal(saved.priceMax, 1050);
  assert.equal(saved.mode, 'custom'); assert.equal(saved.preferredColor, 'Blue'); assert.equal(saved.printText, 'Synthetic lyric-free copy');
});

test('a tote design offers both quality tiers with their own prices', async () => {
  const fields = { productType: 'tote', price: 350, priceMax: 500, collectionTags: ['music', 'premium'], variants: [
    { key: 'standard-natural', quality: 'Standard', color: 'Natural', priceType: 'range', price: 350, priceMax: 400 },
    { key: 'premium-black', quality: 'Premium', color: 'Black', priceType: 'range', price: 450, priceMax: 500 },
  ] };
  const tote = await createCurated(fields);
  const facets = (await call('/api/products/facets')).body;
  assert.deepEqual(facets.type, ['tote']); assert.deepEqual(facets.tag, ['music']);
  assert.throws(() => prepareManifest({ products: [curated({ ...fields, productType: 'premium-tote' })] }), /quality choices/u);
  assert.equal((await call('/api/products?type=tote')).body.products.length, 1);
  assert.equal((await submit(curatedPayload(tote, { variantId: 'premium-natural' }))).status, 400);
  const result = await submit(curatedPayload(tote, { variantId: 'premium-black' }));
  assert.equal(result.status, 201);
  assert.equal(result.body.request.items[0].options.quality, 'Premium');
  assert.equal(result.body.request.items[0].price, 450);
  assert.equal(result.body.request.items[0].priceMax, 500);
});

test('poster designs are grouped before pagination and detail links resolve public formats', async () => {
  const poster = { designKey: 'poster-riff', designName: 'Poster Riff', name: 'Poster Riff', variants: [] };
  const a4 = await createCurated({ ...poster, slug: 'poster-riff-a4', catalogKey: 'poster-riff-a4', productType: 'a4-poster', priceType: 'fixed', price: 50, priceMax: undefined });
  const large = await createCurated({ ...poster, slug: 'poster-riff-large', catalogKey: 'poster-riff-large', productType: 'large-poster', priceType: 'fixed', price: 75, priceMax: undefined });
  await createCurated({ ...poster, designKey: 'other-poster', slug: 'other-poster', catalogKey: 'other-poster', productType: 'a4-poster', priceType: 'fixed', price: 50, priceMax: undefined });
  const query = '/api/products?category=Posters&placement=designs&limit=1';
  const [first, second] = await Promise.all([call(query), call(query + '&page=2')]);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.pagination, { currentPage: 1, totalPages: 2, totalProducts: 2 });
  assert.notEqual(first.body.products[0].designKey, second.body.products[0].designKey);
  const cachedClient = await call(query + '&groupPosterDesigns=true');
  assert.deepEqual(cachedClient.body, first.body);
  const detail = await call('/api/products/poster-riff-large');
  assert.equal(detail.body._id, String(large._id));
  assert.deepEqual(detail.body.posterFormats.map(format => [format._id, format.deliveryRule]), [[String(a4._id), 'india'], [String(large._id), 'kolkata']]);
  await Product.updateOne({ _id: large._id }, { inStock: false });
  const remaining = await call('/api/products/poster-riff-a4');
  assert.deepEqual(remaining.body.posterFormats.map(format => [format.productType, format.inStock]), [['a4-poster', true], ['large-poster', false]]);
  await Product.updateOne({ _id: a4._id }, { inStock: false });
  const soldOut = await call('/api/products?category=Posters&placement=designs&showcase=true&search=Poster%20Riff');
  assert.equal(soldOut.body.products.filter(product => product.designKey === poster.designKey).length, 1);
  assert.equal(soldOut.body.products.find(product => product.designKey === poster.designKey)?.inStock, false);
});
test('badge, upcoming and Kolkata policies survive direct HTTP across the cart and submission', async () => {
  const badge = await createCurated({ catalogKey: 'synthetic-badge', slug: 'synthetic-badge', productType: 'badge', variants: [], priceType: 'fixed', price: 25, priceMax: undefined, customizable: false });
  const poster = await createCurated({ catalogKey: 'synthetic-poster', slug: 'synthetic-poster', productType: 'large-poster', variants: [], priceType: 'fixed', price: 75, priceMax: undefined });
  const bottle = await createCurated({ catalogKey: 'synthetic-bottle', slug: 'synthetic-bottle', productType: 'engraved-bottle', variants: [], price: 650, priceMax: 700, upcoming: true, inStock: false });
  const cart = items => call('/api/cart/test-customer', { method: 'PUT', token: 'customer', body: { items, revision: 0 } });
  const badgeCustom = curatedPayload(badge, { mode: 'custom', customization: 'Synthetic change' });
  assert.equal((await submit(badgeCustom)).status, 400); assert.equal((await cart(badgeCustom.items)).status, 400);
  assert.equal((await call('/api/products?type=badge&customizable=true')).body.products.length, 0);
  const bottleOrder = curatedPayload(bottle, { mode: 'original' });
  assert.equal((await call('/api/products?showcase=true&type=engraved-bottle')).body.products.length, 1);
  assert.equal((await call(`/api/products/${bottle._id}/stock`, { method: 'PATCH', token: 'admin', body: { inStock: true } })).status, 409);
  assert.equal((await submit(bottleOrder)).status, 400); assert.equal((await cart(bottleOrder.items)).status, 400);
  const address = 'Synthetic delivery address';
  const custom = { mode: 'custom', customization: 'Move the title', quantity: 2 };
  assert.equal((await submit(curatedPayload(poster, {}, { city: 'Kolkata', address }))).status, 400);
  assert.equal((await submit(curatedPayload(poster, custom, { city: 'Mumbai', address }))).status, 422);
  assert.equal((await submit(curatedPayload(poster, custom, { address, postalCode: '700001' }))).status, 422);
  assert.equal((await submit(curatedPayload(poster, custom, { city: 'Kolkata' }))).status, 422);
  assert.equal(await Order.countDocuments({}), 0);
  for (const city of ['Kolkata', 'Calcutta', 'কলকাতা']) {
    const saved = await submit(curatedPayload(poster, custom, { city, address }));
    assert.equal(saved.status, 201); assert.equal(saved.body.request.items[0].price, 75);
  }
});

test('stock and custom prices are authoritative and custom posters and MDF keychains require two units', async () => {
  const delivery = { city: 'Kolkata', address: 'Synthetic address' };
  const cases = [
    ['a4-poster', 50, 60], ['mdf-keychain', 60, 75], ['large-poster', 75, 75],
  ];
  for (const [type, stockPrice, customPrice] of cases) {
    const product = await createCurated({ productType: type, catalogKey: type, slug: type, variants: [], priceType: undefined, price: undefined, priceMax: undefined });
    const original = curatedPayload(product, { quantity: 1, mode: 'original' }, delivery);
    const custom = curatedPayload(product, { quantity: 1, mode: 'custom', customization: 'Change the text' }, delivery);
    const stocked = await submit(original);
    if (type === 'large-poster') assert.equal(stocked.status, 400);
    else assert.equal(stocked.body.request.items[0].price, stockPrice);
    assert.equal((await submit(custom)).status, 422);
    custom.items[0].quantity = 2;
    assert.equal((await submit(custom)).body.request.items[0].price, customPrice);

    await Product.updateOne({ _id: product._id }, { $set: { inStock: false } });
    assert.equal((await submit(original)).status, 400);
    custom.items[0].quantity = 1;
    assert.equal((await submit(custom)).status, 422);
    const cartUrl = '/api/cart/test-customer';
    const { revision } = (await call(cartUrl, { token: 'customer' })).body.cart;
    const setCart = () => call(cartUrl, { method: 'PUT', token: 'customer', body: { items: custom.items, revision } });
    assert.equal((await setCart()).status, 422);
    custom.items[0].quantity = 2;
    const cart = (await setCart()).body.cart.items[0];
    assert.equal(cart.minimumQuantity, 2);
    assert.equal(cart.totalPrice, 2 * customPrice);
    const guest = (await call('/api/orders/guest-session', { method: 'POST', body: {} })).body.guestToken;
    const saved = await submit(custom, randomUUID(), null, { 'X-Guest-Token': guest });
    assert.equal(saved.body.request.pricing.indicativeSubtotal, 2 * customPrice);
    assert.equal(saved.body.request.items[0].priceType, 'fixed');
    const listing = await call(`/api/products?type=${type}&customizable=true`);
    assert.equal(listing.body.products[0].price, customPrice);
    assert.equal((await call(`/api/products?type=${type}&customizable=true&maxPrice=${customPrice - 1}`)).body.products.length, 0);
    await Product.updateOne({ _id: product._id }, { $set: { isActive: false } });
    assert.equal((await submit(custom)).status, 400);
  }
});

test('an outdated signed-in cart selection can be retained during an unrelated edit and cannot be submitted', async () => {
  const original = await createCurated({ productType: 'a4-poster', name: 'Saved A4 Poster', variants: [], priceType: 'fixed', price: 50, priceMax: undefined });
  const large = await createCurated({ productType: 'large-poster', name: 'New large poster', catalogKey: 'new-large-poster', slug: 'new-large-poster', variants: [], priceType: 'fixed', price: 75, priceMax: undefined });
  const cartUrl = '/api/cart/test-customer';
  const put = (items, revision) => call(cartUrl, { method: 'PUT', token: 'customer', body: { items, revision } });
  const stale = { productId: String(original._id), mode: 'original', quantity: 1 };
  const custom = { productId: String(large._id), mode: 'custom', customization: 'Add a caption', quantity: 2 };
  assert.equal((await put([stale], 0)).status, 200);
  await Product.updateOne({ _id: original._id }, { $set: { inStock: false } });
  const saved = await put([stale, custom], 1);
  assert.equal(saved.status, 200);
  assert.match(saved.body.cart.items[0].issue, /Saved A4 Poster is custom-only/u);
  assert.equal(saved.body.cart.items[1].issue, undefined);
  const reloaded = await call(cartUrl, { token: 'customer' });
  assert.match(reloaded.body.cart.items[0].issue, /Saved A4 Poster/u);
  assert.equal((await put([{ ...stale, quantity: 2 }, custom], 2)).status, 400);
  assert.equal((await put([stale, stale, custom], 2)).status, 400);
  const delivery = { city: 'Kolkata', address: 'Synthetic address' };
  assert.match((await submit({ ...payload(), items: [stale, custom], delivery })).body.message, /Saved A4 Poster/u);
  assert.equal((await put([custom], 2)).status, 200);
  assert.equal((await submit({ ...payload(), items: [custom], delivery })).status, 201);
});

test('catalog price defaults use confirmed tiers and leave polo starting prices explicit', () => {
  const noPrice = { priceType: undefined, price: undefined, priceMax: undefined };
  const [tee] = prepareManifest({ products: [curated({ ...noPrice, variants: [{ key: 'white-l-220', size: 'L', color: 'White', gsm: '220' }] })] });
  assert.equal(tee.variants[0].price, 850); assert.equal(tee.variants[0].priceMax, 1000);
  assert.equal(tee.price, 850); assert.equal(tee.priceMax, 1000);
  const polo = curated({ ...noPrice, productType: 'polo-tee', variants: [{ key: 'navy-m-loop', size: 'M', color: 'Navy', fabric: 'Loop Knit', gsm: '200' }] });
  assert.throws(() => prepareManifest({ products: [polo] }), /Set the product price/u);
  assert.throws(() => prepareManifest({ products: [{ ...polo, priceType: 'quote' }] }), /Polos use a starting price/u);
  assert.equal(prepareManifest({ products: [{ ...polo, priceType: 'starting', price: 800 }] })[0].price, 800);
  const [metal] = prepareManifest({ products: [curated({ ...noPrice, productType: 'metal-keychain', variants: [] })] });
  assert.equal(metal.price, 300);
});

test('custom bases require a brief and persist quote-only selections without a zero or customer-supplied price', async () => {
  const pouch = await createCurated({ catalogKey: 'synthetic-pouch', slug: 'synthetic-pouch', productType: 'pouch', designKind: 'custom-base',
    priceType: 'quote', price: null, priceMax: null, variants: [{ key: 'pouch-navy', color: 'Navy' }] });
  assert.equal((await call('/api/products?placement=designs')).body.products.some(item => item._id === String(pouch._id)), false);
  assert.equal((await call('/api/products?placement=custom')).body.products[0].productType, 'pouch');
  assert.equal((await submit(curatedPayload(pouch, { variantId: 'pouch-navy' }))).status, 400);
  const input = curatedPayload(pouch, { variantId: 'pouch-navy', mode: 'custom', customization: 'Synthetic brief' });
  const cart = await call('/api/cart/test-customer', { method: 'PUT', token: 'customer', body: { items: input.items, revision: 0 } });
  assert.equal(cart.status, 200); assert.equal(cart.body.cart.items[0].price, null);
  const response = await submit(input);
  assert.equal(response.status, 201); assert.equal(response.body.request.items[0].price, null);
  assert.deepEqual(response.body.request.pricing, { currency: 'INR', indicativeSubtotal: null, indicativeSubtotalMax: null, hasQuotation: true, finalPrice: 'to_be_confirmed', shipping: 'to_be_confirmed' });
});

test('reference bytes are validated, scoped, private and expirable on the filesystem adapter over HTTP', async () => withPrivateDirectory(async directory => {
  const previous = app.locals.references;
  app.locals.references = referenceService({ directory, bucket: '' });
  try {
    const png = await sharp({ create: { width: 14, height: 14, channels: 3, background: '#ab3219' } }).png().toBuffer();
    const upload = (bytes, token = 'customer', headers = {}) => fetch(base + '/api/references', { method: 'POST', body: bytes, headers: { 'Content-Type': 'image/png', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers } });
    assert.equal((await upload(png, null)).status, 401);
    assert.equal((await upload(Buffer.from('invalid image bytes'))).status, 415);
    assert.equal((await upload(png, 'customer', { 'Content-Type': 'image/jpeg' })).status, 415);
    assert.equal((await upload(Buffer.alloc(2 * 1024 * 1024 + 1))).status, 413);
    const uploaded = await upload(png); assert.equal(uploaded.status, 201);
    const { id } = await uploaded.json();
    const order = curatedPayload(product, { options: { size: 'M', fit: 'Regular Fit' }, mode: 'custom', references: [id] });
    assert.equal((await submit(order, randomUUID(), 'other')).status, 422);
    const key = randomUUID(); const result = await submit(order, key); assert.equal(result.status, 201);
    assert.equal(result.body.request.items[0].referenceCount, 1); assert.equal(result.body.request.items[0].references, undefined);
    const endpoint = `${base}/api/references/${result.body.request._id}/${id}`;
    assert.equal((await fetch(endpoint)).status, 401);
    assert.equal((await fetch(endpoint, { headers: { Authorization: 'Bearer customer' } })).status, 403);
    const staff = { headers: { Authorization: 'Bearer admin' } };
    const signed = await fetch(endpoint, staff); assert.equal(signed.status, 200); assert.equal(signed.headers.get('cache-control'), 'no-store');
    assert.match(signed.headers.get('content-disposition'), /^attachment/u);
    assert.equal((await sharp(Buffer.from(await signed.arrayBuffer())).metadata()).format, 'jpeg');
    assert.equal((await fetch(`${base}/api/references/${new mongoose.Types.ObjectId()}/${id}`, staff)).status, 404);
    for (const name of await readdir(directory)) await utimes(path.join(directory, name), new Date(0), new Date(0));
    assert.equal(await app.locals.references.prune(), 1);
    assert.equal((await fetch(endpoint, staff)).status, 404); assert.equal((await submit(order, key)).status, 200);
  } finally { app.locals.references = previous; }
}));

test('approved manifest import is repeatable against disposable MongoDB and rejects duplicate keys or unreviewed rows', async () => withPrivateDirectory(async directory => {
  assert.throws(() => prepareManifest({ products: [curated(), curated()] }), /Duplicate catalog key/u);
  assert.throws(() => prepareManifest({ products: [curated({ approval: 'draft' })] }), /approved/u);
  const filename = path.join(directory, 'synthetic.json');
  const env = { ...process.env, MONGODB_URI: mongo.getUri('groovy_disposable_tests'), CLERK_SECRET_KEY: 'sk_test_synthetic_fixture', REQUEST_TOKEN_SECRET: secret,
    FRONTEND_URL: 'http://localhost:5173', WHATSAPP_TRANSPORT: 'unconfigured' };
  const importOnce = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/importCatalog.js', filename, '--apply', '--confirmed-target'], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', data => { output += data; }); child.stderr.on('data', data => { output += data; });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(new Error(output.trim())));
  });
  await writeFile(filename, JSON.stringify({ products: [curated()] }));
  await importOnce();
  const first = await Product.findOne({ catalogKey: 'synthetic-riff-tee' }).lean();
  await writeFile(filename, JSON.stringify({ products: [curated({ description: 'Synthetic update' })] }));
  await importOnce();
  const second = await Product.findOne({ catalogKey: 'synthetic-riff-tee' }).lean();
  assert.equal(String(first._id), String(second._id)); assert.equal(second.description, 'Synthetic update');
  assert.equal(await Product.countDocuments({}), 2);
}));
test('request transition writes correct schema history with actor/time and rejects stale or invalid transitions', async () => {
  const id = (await submit()).body.request._id;
  const change = (status, expectedStatus, token = 'admin') => call(`/api/orders/${id}/status`, { method: 'PUT', token, body: { status, expectedStatus } });
  assert.equal((await change('contacted', 'submitted', 'customer')).status, 403);
  assert.equal((await change('confirmed', 'submitted')).status, 409);
  assert.equal((await change('contacted', 'submitted')).status, 200);
  assert.equal((await change('contacted', 'submitted')).status, 409);
  assert.equal((await change('confirmed', 'contacted')).status, 200);
  const order = await Order.findById(id); assert.equal(order.statusHistory.length, 3); assert.equal(order.statusHistory[2].actor, 'test-admin'); assert(order.statusHistory[2].timestamp instanceof Date);
  assert.equal((await call(`/api/orders/${id}/payment-status`, { method: 'PUT', token: 'admin', body: { paymentStatus: 'paid' } })).status, 410);
});
test('saved failed notifications remain visible, retry claims are atomic and ambiguous outcomes are not retried', async () => {
  const transport = { configured: true, async send() { sends++; return { status: 'failed', retryable: true, code: 'temporary_unavailable' }; } };
  app.locals.notifications = createApp({ notification: { transport, ownerNumber: '+919876543210' } }).locals.notifications;
  const result = await submit(); const id = result.body.request._id; assert.equal(result.status, 201); assert.equal(result.body.request.notification.status, 'failed');
  assert.equal((await call('/api/orders?notification=failed', { token: 'admin' })).body.pagination.totalOrders, 1);
  assert.equal((await call(`/api/orders/${id}/notification-retry`, { method: 'POST', token: 'customer', body: {} })).status, 403);
  await Order.updateOne({ _id: id }, { $set: { 'notification.nextAttemptAt': new Date(0) } });
  const results = await Promise.all([1, 2].map(() => call(`/api/orders/${id}/notification-retry`, { method: 'POST', token: 'admin', body: {} })));
  assert.equal(results.filter(r => r.status === 200).length, 1); assert.equal(sends, 2);
  await Order.updateOne({ _id: id }, { $set: { 'notification.nextAttemptAt': new Date(0) } });
  app.locals.notifications = createApp({ notification: { transport: mockTransport({ status: 'unknown', code: 'timeout' }), ownerNumber: '+919876543210' } }).locals.notifications;
  assert.equal((await call(`/api/orders/${id}/notification-retry`, { method: 'POST', token: 'admin', body: {} })).body.order.notification.status, 'unknown');
  assert.equal((await call(`/api/orders/${id}/notification-retry`, { method: 'POST', token: 'admin', body: {} })).status, 409);
});
test('unconfigured notification is honest, private tokens are excluded and messages format customer text safely', async () => {
  const result = await submit(); assert.equal(result.body.request.notification.status, 'unconfigured'); assert.equal(result.body.manualWhatsAppUrl, null);
  const serialized = JSON.stringify((await call('/api/orders', { token: 'admin' })).body);
  assert(!serialized.includes('contentHash')); assert(!serialized.includes('idempotencyScope')); assert(!serialized.includes('guestAccessHash'));
  const order = await Order.findById(result.body.request._id); order.specialInstructions = 'CUSTOMER\nhttps://private.invalid/token';
  const message = ownerMessage(order); assert(!message.includes('https://private')); assert(message.includes('> CUSTOMER [link omitted]')); assert(message.length <= 6000);
});
test('Meta alerts run after saving, send only the reference to staff, and do not resend on submission replay', async () => {
  const env = {
    WHATSAPP_TRANSPORT: 'meta', WHATSAPP_ACCESS_TOKEN: 'synthetic-provider-token', WHATSAPP_PHONE_NUMBER_ID: '12345',
    WHATSAPP_GRAPH_VERSION: 'v27.0', WHATSAPP_TEMPLATE_NAME: 'groovybugz_new_request', WHATSAPP_TEMPLATE_LANGUAGE: 'en_US',
  };
  assert.equal(createMetaWhatsAppTransport({ ...env, WHATSAPP_ACCESS_TOKEN: '' }), null);
  let outbound;
  let persisted;
  const transport = createMetaWhatsAppTransport(env, async (url, request) => {
    outbound = { url, request };
    sends++;
    persisted = await Order.findOne().lean();
    return Response.json({ messages: [{ id: 'wamid.synthetic' }] });
  });
  app.locals.notifications = createApp({ notification: { transport, ownerNumber: '+919876543211' } }).locals.notifications;
  const key = randomUUID();
  const first = await submit(payload(), key);
  assert.equal(first.status, 201);
  assert.equal(persisted.requestStatus, 'submitted');
  assert.equal(first.body.request.notification.status, 'accepted');
  assert.equal(first.body.request.notification.providerMessageId, undefined);
  assert.equal(outbound.url, 'https://graph.facebook.com/v27.0/12345/messages');
  assert.equal(outbound.request.headers.Authorization, 'Bearer synthetic-provider-token');
  assert.deepEqual(JSON.parse(outbound.request.body), {
    messaging_product: 'whatsapp', to: '919876543211', type: 'template',
    template: { name: 'groovybugz_new_request', language: { code: 'en_US' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: persisted.orderNumber }] }] },
  });
  assert.equal((await submit(payload(), key)).status, 200);
  assert.equal(sends, 1);
  const sample = { to: '+919876543211', reference: persisted.orderNumber };
  const limited = createMetaWhatsAppTransport(env, async () => Response.json({ error: { code: 130429 } }, { status: 429 }));
  assert.deepEqual(await limited.send(sample), { status: 'failed', retryable: true, code: 'provider_rate_limit' });
  const rejected = createMetaWhatsAppTransport(env, async () => Response.json({ error: { code: 190 } }, { status: 401 }));
  assert.deepEqual(await rejected.send(sample), { status: 'failed', retryable: false, code: 'provider_rejected' });
  const uncertain = createMetaWhatsAppTransport(env, async () => Response.json({}, { status: 503 }));
  assert.deepEqual(await uncertain.send(sample), { status: 'unknown', code: 'provider_outcome_unknown' });
});
test('search/filter/pagination include saved and historical records without revenue claims', async () => {
  for (let i = 0; i < 4; i++) await submit();
  await Order.collection.insertOne({ orderNumber: 'LEGACY-SYNTHETIC', orderStatus: 'paid', createdAt: new Date(), items: [] });
  const list = await call('/api/orders?limit=2&page=2', { token: 'admin' }); assert.equal(list.body.orders.length, 2); assert.equal(list.body.pagination.totalOrders, 5);
  assert.equal((await call('/api/orders?search=LEGACY-SYNTHETIC', { token: 'admin' })).body.orders.length, 1);
  assert.equal((await call('/api/orders?search=%5B', { token: 'admin' })).status, 200);
  assert.equal((await call('/api/orders?status=submitted', { token: 'admin' })).body.pagination.totalOrders, 4);
});
test('cart revision rejects stale writes and canonical variant price matches request snapshot', async () => {
  const items = payload().items;
  const first = await call('/api/cart/test-customer', { method: 'PUT', token: 'customer', body: { items, revision: 0 } }); assert.equal(first.status, 200); assert.equal(first.body.cart.items[0].price, 550);
  assert.equal((await call('/api/cart/test-customer', { method: 'PUT', token: 'customer', body: { items: [], revision: 0 } })).status, 409);
  assert.equal((await call('/api/cart/test-customer', { token: 'customer' })).body.cart.items.length, 1);
});
test('database outage rejects submission and readiness while liveness remains available', async () => {
  await mongoose.disconnect();
  assert.equal((await call('/api/health')).status, 200); assert.equal((await call('/api/ready')).status, 503); assert.equal((await submit()).status, 503);
  await mongoose.connect(mongo.getUri(), { dbName: 'groovy_disposable_tests', autoIndex: false });
});
test('missing idempotency index fails closed and historical documents remain unchanged', async () => {
  const legacy = { orderNumber: 'LEGACY-IMMUTABLE', userId: 'test-customer', orderStatus: 'confirmed', paymentStatus: 'paid', totalAmount: 123, createdAt: new Date(), items: [] };
  const result = await Order.collection.insertOne(legacy);
  const before = await Order.collection.findOne({ _id: result.insertedId });
  await call('/api/orders', { token: 'admin' }); await call(`/api/orders/${result.insertedId}`, { token: 'admin' });
  assert.deepEqual(await Order.collection.findOne({ _id: result.insertedId }), before);
  await Order.collection.dropIndex('request_idempotency_v2');
  assert.equal((await submit()).status, 503); assert.equal((await call('/api/ready')).status, 503);
  await Order.createIndexes();
});
test('interrupted notification claims become unknown without sending again', async () => {
  const id = (await submit()).body.request._id;
  await Order.updateOne({ _id: id }, { $set: { 'notification.status': 'processing', 'notification.attemptId': 'synthetic-interrupted', 'notification.attemptedAt': new Date(Date.now() - 100000) } });
  app.locals.notifications = createApp({ notification: { transport: { configured: true, async send() { sends++; return { status: 'accepted' }; } }, ownerNumber: '+919876543210' } }).locals.notifications;
  const result = await call(`/api/orders/${id}/notification-retry`, { method: 'POST', token: 'admin', body: {} });
  assert.equal(result.body.order.notification.status, 'unknown'); assert.equal(sends, 0);
});
test('a real asynchronous transport timeout aborts the attempt, preserves one request and forbids blind retry', async () => {
  let signal;
  app.locals.notifications = createApp({ notification: { ownerNumber: '+919876543210', timeoutMs: 20, transport: { configured: true, async send(options) { sends++; signal = options.signal; return new Promise(() => {}); } } } }).locals.notifications;
  const key = randomUUID();
  const first = await submit(payload(), key); assert.equal(first.status, 201); assert.equal(first.body.request.notification.status, 'unknown'); assert.equal(signal.aborted, true);
  const replay = await submit(payload(), key); assert.equal(replay.body.request._id, first.body.request._id); assert.equal(sends, 1); assert.equal(await Order.countDocuments(), 1);
  assert.equal((await call(`/api/orders/${first.body.request._id}/notification-retry`, { method: 'POST', token: 'admin', body: {} })).status, 409);
});
test('production standalone entry listens and real serverless entry answers against disposable database', async () => {
  const env = { ...process.env, NODE_ENV: 'production', MONGODB_URI: mongo.getUri(), CLERK_SECRET_KEY: 'sk_test_synthetic_fixture', REQUEST_TOKEN_SECRET: secret, FRONTEND_URL: 'http://localhost:5173', PORT: '0' };
  const child = spawn(process.execPath, ['server.js'], { cwd: path.resolve('.'), env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Standalone startup timeout')), 10000);
      child.stdout.on('data', chunk => { if (chunk.toString().includes('API listening')) { clearTimeout(timer); resolve(); } });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('Standalone exited before listening')); });
    });
  } finally { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
  const savedEnv = Object.fromEntries(['MONGODB_URI', 'CLERK_SECRET_KEY', 'REQUEST_TOKEN_SECRET', 'FRONTEND_URL'].map(key => [key, process.env[key]]));
  for (const key of Object.keys(savedEnv)) process.env[key] = env[key];
  let apiServer;
  try {
    const handler = (await import('../../api/index.js')).default;
    apiServer = http.createServer((req, res) => { handler(req, res).catch(() => { res.statusCode = 503; res.end(); }); });
    apiServer.listen(0, '127.0.0.1'); await new Promise(resolve => apiServer.once('listening', resolve));
    const url = `http://127.0.0.1:${apiServer.address().port}`;
    assert.equal((await fetch(url + '/api/health')).status, 200); assert.equal((await fetch(url + '/api/ready')).status, 200); assert.equal((await fetch(url + '/api/products')).status, 200);
  } finally {
    if (apiServer) { apiServer.closeAllConnections(); await new Promise(resolve => apiServer.close(resolve)); }
    for (const [key, value] of Object.entries(savedEnv)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
