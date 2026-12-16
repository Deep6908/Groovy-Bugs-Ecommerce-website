import express from 'express';
import { randomBytes } from 'node:crypto';
import Order from '../models/Order.js';
import { requireAuth, requireAdmin, optionalAuth } from '../middleware/auth.js';
import { asyncRoute, fields, text, objectId, pageQuery, literalRegex, fail, phone } from '../lib/validation.js';
import { validateInput, validatedSnapshots, inputHash, transitions, selectionKey } from '../services/requestContract.js';
import { digest } from '../services/requestAccess.js';
import { checkDelivery, summarizePrices } from '../services/catalog.js';
import { limitRequests } from '../services/requestLimits.js';

const router = express.Router();
const internal = '+contentHash +guestAccessHash +idempotencyScope +idempotencyKey';
const guestOwner = { $in: [null, ''] };
const recordedPhone = order => order.contact?.phone || order.shippingAddress?.phone;
export function publicRequest(order, staff = false) {
  const value = order.toObject();
  for (const key of ['contentHash', 'guestAccessHash', 'guestClaim', 'guestId', 'idempotencyScope', 'idempotencyKey', 'ownerEmailAttemptedAt', '__v', 'userId', 'userEmail', 'billingAddress', 'notes']) delete value[key];
  if (value.notification) { delete value.notification.providerMessageId; delete value.notification.attemptId; }
  if (!staff) {
    delete value.ownerEmailStatus;
    for (const item of value.items || []) { item.referenceCount = item.references?.length || 0; delete item.references; }
    for (const event of value.statusHistory || []) { delete event.actor; delete event.note; }
    if (value.notification) delete value.notification.history;
  }
  if (staff) {
    try { value.contactPhone = phone(recordedPhone(order)); } catch { value.contactPhone = null; }
    value.canIssueGuestClaim = !order.userId && !!value.contactPhone;
  }
  return value;
}
router.post('/guest-session', limitRequests('guest-session', 20), (req, res, next) => {
  try { fields(req.body, []); res.json({ guestToken: req.app.locals.access.issueGuest() }); } catch (e) { next(e); }
});

const submit = asyncRoute(async (req, res) => {
  if (!await Order.collection.indexExists(['request_idempotency_v2', 'orderNumber_1'])) fail('Request storage is not ready', 503);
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
    if (new Set(items.map(selectionKey)).size !== items.length) fail('Combine identical selections and choose up to 50 units per selection');
    checkDelivery(items, input.delivery);
    await req.app.locals.references.verifyForCustomer(items.flatMap(item => item.references || []), scope, req.user?.clerkId);
    try {
      order = await Order.create({ contractVersion: 2, orderNumber: `GB-${new Date().getUTCFullYear()}-${randomBytes(6).toString('hex').toUpperCase()}`,
        idempotencyScope: scope, idempotencyKey: key, contentHash: hash, guestAccessHash: token ? digest(token) : undefined,
        userId: req.user?.clerkId || null, guestId: req.user ? null : digest(req.get('X-Guest-Token')),
        source: 'whatsapp', contact: input.contact, delivery: input.delivery, specialInstructions: input.notes, items,
        pricing: summarizePrices(items),
        requestStatus: 'submitted', statusHistory: [{ status: 'submitted', timestamp: new Date(), actor: req.user?.clerkId || 'guest' }],
        notification: { status: notifications.configured ? 'pending' : 'unconfigured', attempts: 0, history: [] },
        ownerEmailStatus: ownerEmail.configured ? 'pending' : undefined,
        ownerEmailAttemptedAt: ownerEmail.configured ? null : undefined,
      }); created = true;
    } catch (error) {
      if (error.code !== 11000) throw error;
      order = await Order.findOne(filter).select(internal);
      if (!order) fail('Reference conflict; retry the same submission key', 503);
    }
  }
  if (!req.user && order.userId) fail('Request is available in the associated account', 404);
  if (order.contentHash !== hash) fail('Idempotency key was already used for different content', 409);
  if (created || ['pending', 'processing'].includes(order.notification?.status) || order.ownerEmailStatus === 'pending') {
    // Each transport claims the initial attempt atomically after the request is durable.
    const [whatsApp] = await Promise.allSettled([
      notifications.configured && ['pending', 'processing'].includes(order.notification?.status) ? notifications.attempt(order._id, 'submission', true) : order,
      ownerEmail.configured && order.ownerEmailStatus === 'pending' ? ownerEmail.attempt(order) : undefined,
    ]);
    if (whatsApp.status === 'fulfilled') order = whatsApp.value;
  }
  res.status(created ? 201 : 200).json({ success: true, saved: true, request: publicRequest(order),
    requestToken: token, manualWhatsAppUrl: notifications.manualUrl(order) });
});
// Both old URL entrypoints now share exactly one contract; no sale/stock/cart side effects.
router.post(['/', '/whatsapp'], limitRequests('request-submission', 20), optionalAuth, submit);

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
router.post('/:id/claim-code', requireAuth, requireAdmin, limitRequests('issue-claim-code', 15, req => req.user.clerkId), asyncRoute(async (req, res) => {
  fields(req.body, []);
  const _id = objectId(req.params.id);
  const order = await Order.findOne({ _id, userId: guestOwner });
  if (!order) fail('Guest request unavailable for claiming', 404);
  try { phone(recordedPhone(order)); } catch { fail('A valid checkout phone is required for recovery', 422); }
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const result = await Order.updateOne({ _id, userId: guestOwner }, { $set: { guestClaim: { hash: digest(token), expiresAt, issuedBy: req.user.clerkId } } });
  if (!result.matchedCount) fail('Guest request unavailable for claiming', 404);
  res.status(201).json({ code: `${_id}.${token}`, expiresAt });
}));
router.post('/:id/claim', requireAuth, limitRequests('request-claim', 10, req => req.user.clerkId), asyncRoute(async (req, res) => {
  fields(req.body, []);
  const _id = objectId(req.params.id);
  const order = await Order.findById(_id).select('+guestAccessHash +guestClaim');
  const subject = req.user.clerkId;
  if (order?.userId === subject) return res.json({ order: publicRequest(order) });
  if (!order || order.userId) fail('Guest request unavailable for claiming', 404);
  const token = req.get('X-Request-Token');
  const access = req.app.locals.access;
  const selfService = access.matches(token, order.guestAccessHash);
  if (!selfService && !(order.guestClaim?.expiresAt > new Date() && access.matches(token, order.guestClaim.hash))) fail('Guest request unavailable for claiming', 404);
  const rawPhone = recordedPhone(order);
  let verifiedPhone;
  try { verifiedPhone = phone(rawPhone); } catch { fail('Guest request unavailable for claiming', 404); }
  if (!await req.app.locals.auth.ownsVerifiedPhone(subject, verifiedPhone)) {
    fail('Verify the phone number used for this request in your account, then try again.', 403);
  }
  const proof = selfService ? { guestAccessHash: order.guestAccessHash } :
    { 'guestClaim.hash': order.guestClaim.hash, 'guestClaim.expiresAt': { $gt: new Date() } };
  const contact = order.contact?.phone ? { 'contact.phone': rawPhone } : { 'shippingAddress.phone': rawPhone };
  const claimed = await Order.findOneAndUpdate({ _id, userId: guestOwner, ...proof, ...contact },
    { $set: { userId: subject }, $unset: { guestAccessHash: 1, guestClaim: 1 } }, { new: true });
  if (!claimed) {
    const existing = await Order.findOne({ _id, userId: subject });
    if (!existing) fail('Guest request unavailable for claiming', 404);
    return res.json({ order: publicRequest(existing) });
  }
  res.json({ order: publicRequest(claimed) });
}));
router.get('/:id', optionalAuth, asyncRoute(async (req, res) => {
  const _id = objectId(req.params.id);
  if (!req.user && !req.get('X-Request-Token')) fail('Access denied', 401);
  const filter = req.user?.role === 'admin' ? { _id } : { _id, userId: req.user?.clerkId || guestOwner };
  const order = await Order.findOne(filter).select('+guestAccessHash');
  if (!order || (!req.user && !req.app.locals.access.matches(req.get('X-Request-Token'), order.guestAccessHash))) fail('Request not found', 404);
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
