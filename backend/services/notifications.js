import { randomUUID } from 'node:crypto';
import Order from '../models/Order.js';
import { phone, fail } from '../lib/validation.js';
import { createMetaWhatsAppTransport } from './metaWhatsApp.js';

const truncate = (value, length) => value.slice(0, length).replace(/[\uD800-\uDBFF]$/u, '');
const line = value => `> ${truncate(String(value || 'Not provided').replace(/https?:\/\/\S+|www\.\S+/giu, '[link omitted]').replace(/\s+/gu, ' '), 500)}`;
export function ownerMessage(order, staffOrigin = '') {
  const parts = ['GROOVY BUGZ — NEW ORDER REQUEST', `Request reference: ${order.orderNumber}`, `Submitted at: ${new Date(order.createdAt).toISOString()}`,
    '', 'CUSTOMER', line(order.contact.name), line(order.contact.phone), `Preferred contact: ${order.contact.preferredMethod}`, '', 'REQUESTED ITEMS'];
  for (const item of order.items) {
    const price = { fixed: `Fixed item price INR ${item.price}`, starting: `Starting item price INR ${item.price}`, range: `Indicative item price INR ${item.price}–${item.priceMax}`, quote: 'Quotation required' }[item.priceType] || 'Price to be confirmed';
    const { fit, size, color, fabric, gsm, quality } = item.options || {};
    parts.push(line(item.name), line([fit, size, color, fabric, gsm && `${gsm} GSM`, quality].filter(Boolean).join(' / ')), `Quantity: ${item.quantity}; ${price}`);
    if (item.mode === 'custom' || item.customization) parts.push('Customization review requested. See the protected request for details.');
  }
  parts.push('', 'DELIVERY', line(Object.values(order.delivery?.toObject?.() || order.delivery || {}).join(', ')), 'Shipping: To be confirmed', '', 'ADDITIONAL NOTES', line(order.specialInstructions));
  if (staffOrigin && /^https:\/\/[a-z\d.-]+(?::\d+)?$/iu.test(staffOrigin)) parts.push(`Staff record: ${staffOrigin}/admin/orders?request=${order._id}`);
  const footer = '\nFinal price, shipping, design confirmation and prepayment will be arranged directly with the customer. Full details remain in the protected staff dashboard.';
  return truncate(parts.join('\n'), 6000 - footer.length) + footer;
}
export const unconfiguredTransport = { configured: false, async send() { throw new Error('Unconfigured'); } };
// Only used by test code through dependency injection, never selected by runtime env.
export const mockTransport = outcome => ({ configured: true, async send() { return outcome; } });

export function notificationService({ transport, ownerNumber = process.env.OWNER_WHATSAPP_NUMBER, staffOrigin = process.env.STAFF_ORIGIN, timeoutMs = 10000 } = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) throw new Error('Invalid notification timeout');
  let destination = '';
  if (ownerNumber) { try { destination = phone(ownerNumber); } catch { /* Invalid destinations are unavailable. */ } }
  const sender = destination ? transport ?? createMetaWhatsAppTransport() ?? unconfiguredTransport : unconfiguredTransport;
  const setupRequired = process.env.WHATSAPP_TRANSPORT === 'meta' && !sender.configured;
  const manualUrl = order => destination ? `https://wa.me/${destination.slice(1)}?text=${encodeURIComponent(ownerMessage(order, staffOrigin))}` : null;
  const attempt = async (id, actor, initialOnly = false) => {
    let order = await Order.findById(id);
    if (!order || order.contractVersion !== 2) fail('Request not found', 404);
    if (!sender.configured) return order; // Explicitly unconfigured; no fabricated send.
    // A worker could have died after sending. Never steal/re-send an expired claim.
    if (order.notification.status === 'processing' && Date.now() - new Date(order.notification.attemptedAt).getTime() > 90000) {
      await Order.updateOne({ _id: id, 'notification.status': 'processing', 'notification.attemptId': order.notification.attemptId }, {
        $set: { 'notification.status': 'unknown', 'notification.retryable': false, 'notification.code': 'interrupted_attempt' },
        $push: { 'notification.history': { status: 'unknown', timestamp: new Date(), actor, code: 'interrupted_attempt' } },
      });
      return Order.findById(id);
    }
    const attemptId = randomUUID();
    order = await Order.findOneAndUpdate({ _id: id, contractVersion: 2, 'notification.attempts': { $lt: 3 },
      $or: initialOnly ? [{ 'notification.status': 'pending' }] : [{ 'notification.status': 'pending' }, { 'notification.status': 'unconfigured' },
        { 'notification.status': 'failed', 'notification.retryable': true, 'notification.nextAttemptAt': { $lte: new Date() } }],
    }, { $set: { 'notification.status': 'processing', 'notification.attemptId': attemptId, 'notification.attemptedAt': new Date(), 'notification.retryable': false },
      $inc: { 'notification.attempts': 1 }, $push: { 'notification.history': { status: 'processing', timestamp: new Date(), actor } } }, { new: true });
    if (!order && initialOnly) return Order.findById(id);
    if (!order) fail('Notification is not eligible for retry; refresh its state', 409);
    let result;
    let timer;
    const controller = new AbortController();
    try {
      // Completion is awaited inside this invocation. Timeouts are ambiguous, not retryable.
      result = await Promise.race([sender.send({ to: destination, reference: order.orderNumber, signal: controller.signal }),
        new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve({ status: 'unknown', code: 'timeout' }); }, timeoutMs); })]);
    } catch { result = { status: 'unknown', code: 'transport_exception' }; }
    finally { clearTimeout(timer); controller.abort(); }
    const status = result?.status === 'delivered' && result.deliveryVerified !== true ? 'unknown' : ['accepted', 'delivered', 'failed', 'unknown'].includes(result?.status) ? result.status : 'unknown';
    // A provider adapter may mark failed retryable ONLY for definite pre-acceptance failure.
    const retryable = status === 'failed' && result.retryable === true && order.notification.attempts < 3;
    const code = /^[a-z_]{1,50}$/u.test(result?.code || '') ? result.code : status;
    await Order.updateOne({ _id: id, 'notification.attemptId': attemptId, 'notification.status': 'processing' }, {
      $set: { 'notification.status': status, 'notification.code': code, 'notification.retryable': retryable,
        'notification.providerMessageId': typeof result?.messageId === 'string' ? result.messageId.slice(0, 200) : undefined,
        'notification.nextAttemptAt': retryable ? new Date(Date.now() + 30000 * order.notification.attempts) : null },
      $push: { 'notification.history': { status, timestamp: new Date(), actor, code } },
    });
    return Order.findById(id);
  };
  return { configured: sender.configured, setupRequired, manualUrl, attempt };
}
