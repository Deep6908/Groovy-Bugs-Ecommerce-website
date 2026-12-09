import express from 'express';
import { randomBytes } from 'node:crypto';
import Order from '../models/Order.js';
import { requireAuth, requireAdmin, optionalAuth } from '../middleware/auth.js';
import { asyncRoute, fields, text, objectId, pageQuery, literalRegex, fail, phone } from '../lib/validation.js';
import { validateInput, validatedSnapshots, inputHash, transitions } from '../services/requestContract.js';
import { digest } from '../services/requestAccess.js';
import { checkDelivery, summarizePrices } from '../services/catalog.js';

const router = express.Router();
const internal = '+contentHash +guestAccessHash +idempotencyScope +idempotencyKey';
export function publicRequest(order, staff = false) {
  const value = order.toObject();
  for (const key of ['contentHash', 'guestAccessHash', 'guestId', 'idempotencyScope', 'idempotencyKey', '__v', 'userId', 'userEmail', 'billingAddress', 'notes']) delete value[key];
  if (value.notification) { delete value.notification.providerMessageId; delete value.notification.attemptId; }
  if (!staff) {
    delete value.ownerEmailStatus;
    for (const item of value.items || []) { item.referenceCount = item.references?.length || 0; delete item.references; }
    for (const event of value.statusHistory || []) { delete event.actor; delete event.note; }
    if (value.notification) delete value.notification.history;
  }
  if (staff) { try { value.contactPhone = phone(value.contact?.phone || value.shippingAddress?.phone); } catch { value.contactPhone = null; } }
  return value;
}
router.post('/guest-session', (req, res, next) => {
  try { fields(req.body, []); res.json({ guestToken: req.app.locals.access.issueGuest() }); } catch (e) { next(e); }
});

const submit = asyncRoute(async (req, res) => {
  if (!await Order.collection.indexExists('request_idempotency_v2')) fail('Request storage is not ready', 503);
  const input = validateInput(req.body);
  const key = text(req.get('Idempotency-Key'), 'idempotency key', 100);
  if (!/^[\w-]{16,100}$/u.test(key)) fail('Invalid idempotency key');
  const access = req.app.locals.access;
  const scope = req.user ? `user:${req.user.clerkId}` : access.scope(req.get('X-Guest-Token'));
  const token = req.user ? null : access.requestToken(req.get('X-Guest-Token'), key);
  const hash = inputHash(input);
  const filter = { contractVersion: 2, idempotencyScope: scope, idempotencyKey: key };
  const { notifications, ownerEmail } = req.app.locals;
  let order = await Order.findOne(filter).select(internal);
  let created = false;
  if (!order) {
    const items = await validatedSnapshots(input);
    checkDelivery(items, input.delivery);
    await req.app.locals.references.verify(items.flatMap(item => item.references || []), scope);
    try {
      order = await Order.create({ contractVersion: 2, orderNumber: `GB-${new Date().getUTCFullYear()}-${randomBytes(12).toString('hex').toUpperCase()}`,
        idempotencyScope: scope, idempotencyKey: key, contentHash: hash, guestAccessHash: token ? digest(token) : undefined,
        userId: req.user?.clerkId || null, guestId: req.user ? null : digest(req.get('X-Guest-Token')),
        source: 'whatsapp', contact: input.contact, delivery: input.delivery, specialInstructions: input.notes, items,
        pricing: summarizePrices(items),
        requestStatus: 'submitted', statusHistory: [{ status: 'submitted', timestamp: new Date(), actor: req.user?.clerkId || 'guest' }],
        notification: { status: notifications.configured ? 'pending' : 'unconfigured', attempts: 0, history: [] },
        ownerEmailStatus: ownerEmail.configured ? 'pending' : undefined,
      }); created = true;
    } catch (error) {
      if (error.code !== 11000) throw error;
      order = await Order.findOne(filter).select(internal);
      if (!order) fail('Reference conflict; retry the same submission key', 503);
    }
  }
  if (order.contentHash !== hash) fail('Idempotency key was already used for different content', 409);
  if (created) {
    // Only the caller that created the durable request attempts notifications.
    const [whatsApp] = await Promise.allSettled([
      notifications.configured ? notifications.attempt(order._id, 'submission') : order,
      ownerEmail.configured ? ownerEmail.attempt(order) : undefined,
    ]);
    if (whatsApp.status === 'fulfilled') order = whatsApp.value;
  }
  res.status(created ? 201 : 200).json({ success: true, saved: true, request: publicRequest(order),
    requestToken: token, manualWhatsAppUrl: notifications.manualUrl(order) });
});
// Both old URL entrypoints now share exactly one contract; no sale/stock/cart side effects.
router.post(['/', '/whatsapp'], optionalAuth, submit);

router.get('/user/:userId', requireAuth, asyncRoute(async (req, res) => {
  if (req.user.clerkId !== req.params.userId && req.user.role !== 'admin') fail('Access denied', 403);
  const { page, limit, skip } = pageQuery(req.query);
  const filter = { userId: req.params.userId };
  const [orders, total] = await Promise.all([Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit), Order.countDocuments(filter)]);
  res.json({ orders: orders.map(order => publicRequest(order)), pagination: { currentPage: page, totalPages: Math.ceil(total / limit), totalOrders: total } });
}));
router.get('/', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { page, limit, skip } = pageQuery(req.query, ['status', 'notification', 'emailAlert', 'search']);
  const filter = {};
  if (req.query.status) { if (!Object.hasOwn(transitions, req.query.status)) fail('Invalid request status'); filter.requestStatus = req.query.status; }
  if (req.query.notification === 'attention') filter.$or = [{ 'notification.status': { $in: ['failed', 'unknown', 'pending', 'unconfigured', 'processing'] } }, { contractVersion: { $ne: 2 } }];
  else if (req.query.notification) {
    if (!['failed', 'unknown', 'pending', 'processing', 'unconfigured', 'accepted', 'delivered'].includes(req.query.notification)) fail('Invalid notification state');
    filter['notification.status'] = req.query.notification;
  }
  if (req.query.emailAlert === 'attention') filter.ownerEmailStatus = { $in: ['pending', 'failed', 'unknown'] };
  else if (req.query.emailAlert) {
    if (!['pending', 'accepted', 'failed', 'unknown'].includes(req.query.emailAlert)) fail('Invalid email alert state');
    filter.ownerEmailStatus = req.query.emailAlert;
  }
  if (req.query.search) {
    const search = literalRegex(text(req.query.search, 'search', 100));
    const clause = { $or: ['orderNumber', 'contact.name', 'contact.phone', 'shippingAddress.fullName', 'shippingAddress.phone'].map(k => ({ [k]: search })) };
    filter.$and = [clause];
  }
  const [orders, total] = await Promise.all([Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit), Order.countDocuments(filter)]);
  res.json({ orders: orders.map(order => publicRequest(order, true)), pagination: { currentPage: page, totalPages: Math.ceil(total / limit), totalOrders: total },
    automaticWhatsApp: req.app.locals.notifications.configured, whatsAppSetupRequired: req.app.locals.notifications.setupRequired,
    automaticOwnerEmail: req.app.locals.ownerEmail.configured, supportsEmailAlertFilter: true });
}));
router.get('/number/:reference', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const order = await Order.findOne({ orderNumber: text(req.params.reference, 'reference', 100) });
  if (!order) fail('Request not found', 404);
  res.json({ order: publicRequest(order, true), manualWhatsAppUrl: order.contractVersion === 2 ? req.app.locals.notifications.manualUrl(order) : null });
}));
router.get('/:id', optionalAuth, asyncRoute(async (req, res) => {
  const order = await Order.findById(objectId(req.params.id)).select('+guestAccessHash');
  if (!order) fail('Request not found', 404);
  const owner = req.user && (order.userId === req.user.clerkId || req.user.role === 'admin');
  const guest = !order.userId && req.app.locals.access.matches(req.get('X-Request-Token'), order.guestAccessHash);
  if (!owner && !guest) fail('Access denied', req.user ? 403 : 401);
  res.json({ order: publicRequest(order, req.user?.role === 'admin'), manualWhatsAppUrl: order.contractVersion === 2 ? req.app.locals.notifications.manualUrl(order) : null });
}));
router.put('/:id/status', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  fields(req.body, ['status', 'expectedStatus', 'note']);
  const { status, expectedStatus } = req.body;
  if (!Object.hasOwn(transitions, expectedStatus) || !transitions[expectedStatus].includes(status)) fail('Unsupported request status transition', 409);
  const order = await Order.findOneAndUpdate({ _id: objectId(req.params.id), contractVersion: 2, requestStatus: expectedStatus }, {
    $set: { requestStatus: status }, $push: { statusHistory: { status, timestamp: new Date(), actor: req.user.clerkId, note: text(req.body.note, 'note', 500, false) } },
  }, { new: true, runValidators: true });
  if (!order) fail('Request changed, is historical, or does not exist; refresh before retrying', 409);
  res.json({ order: publicRequest(order, true) });
}));
router.post('/:id/notification-retry', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  fields(req.body, []);
  if (!req.app.locals.notifications.configured) fail('Automatic WhatsApp sending is unconfigured; use the manual fallback', 409);
  const order = await req.app.locals.notifications.attempt(objectId(req.params.id), req.user.clerkId);
  res.json({ order: publicRequest(order, true) });
}));
router.put('/:id/payment-status', requireAuth, requireAdmin, (req, res) => res.status(410).json({ message: 'Website payment management is retired; payments are arranged directly' }));
export default router;
