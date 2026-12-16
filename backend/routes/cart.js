import express from 'express';
import Cart from '../models/Cart.js';
import { requireAuth, requireOwnership } from '../middleware/auth.js';
import { asyncRoute, fields, integer, objectId, fail, text } from '../lib/validation.js';
import { selectionResults, validatedSnapshots, selectionKey } from '../services/requestContract.js';
import { readSelection } from '../services/catalog.js';
const router = express.Router();
router.use('/:userId', requireAuth, requireOwnership);
const cartView = (cart, results = []) => ({ items: (cart?.items || []).map((item, index) => ({
  ...item, productId: String(item.product), customization: item.customizationText || item.customization?.text || '',
  issue: results[index]?.error?.message,
})), revision: cart?.revision || 0 });
const revisionFilter = revision => revision === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision };
const totals = items => ({
  totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
  totalAmount: items.reduce((sum, item) => sum + (item.totalPrice ?? (item.price || 0) * item.quantity), 0),
});
const storedSelection = item => ({ ...item, image: item.image || '/images/logo.jpg', customization: undefined, customizationText: item.customization });
const readItems = items => items.map(item => ({ ...readSelection(item), productId: objectId(item.productId).toLowerCase() }));
const savedSelection = item => ({
  productId: String(item.product), quantity: item.quantity, variantId: item.variantId, mode: item.mode,
  options: item.productType || item.variantId ? {} : item.options || {},
  customization: item.customizationText || item.customization?.text || '', printText: item.printText,
  preferredColor: item.preferredColor, references: item.references || [],
});
router.get('/:userId', asyncRoute(async (req, res) => {
  const cart = await Cart.findOne({ userId: req.params.userId }).lean();
  res.json({ cart: cartView(cart, await selectionResults((cart?.items || []).map(savedSelection))) });
}));
router.put('/:userId', asyncRoute(async (req, res) => {
  fields(req.body, ['items', 'revision']); integer(req.body.revision, 'revision', 0, Number.MAX_SAFE_INTEGER);
  if (!Array.isArray(req.body.items) || req.body.items.length > 30) fail('Invalid cart');
  const items = readItems(req.body.items);
  const results = await selectionResults(items);
  const hasInvalidSelections = results.some(result => result.error);
  const prior = hasInvalidSelections ? await Cart.findOne({ userId: req.params.userId }).lean() : null;
  if (hasInvalidSelections && (prior?.revision || 0) !== req.body.revision) fail('Cart changed in another tab; reload before editing', 409);
  const retained = [...(prior?.items || [])];
  const stored = results.map(({ snapshot, error }, index) => {
    if (snapshot) return storedSelection(snapshot);
    const item = items[index];
    const key = selectionKey({ ...item, product: item.productId });
    // Keep an unchanged historical line editable while rejecting any new or modified invalid selection.
    const existing = retained.findIndex(line => line.quantity === item.quantity && selectionKey(line) === key);
    if (existing === -1) throw error;
    return retained.splice(existing, 1)[0];
  });
  let cart;
  try {
    cart = await Cart.findOneAndUpdate({ userId: req.params.userId, ...revisionFilter(req.body.revision) }, {
      $set: { items: stored, ...totals(stored) },
      $pull: { referenceGrants: { $nin: stored.flatMap(item => item.references || []) } }, $inc: { revision: 1 },
    }, { upsert: req.body.revision === 0, new: true, runValidators: true });
  } catch (error) { if (error.code === 11000) fail('Cart changed in another tab; reload before editing', 409); throw error; }
  if (!cart) fail('Cart changed in another tab; reload before editing', 409);
  res.json({ cart: cartView(cart.toObject(), results) });
}));
router.post('/:userId/guest-merge', asyncRoute(async (req, res) => {
  const userId = req.user.clerkId;
  if (req.params.userId !== userId) fail('Access denied', 403);
  fields(req.body, ['items', 'mergeKey']);
  const mergeKey = text(req.body.mergeKey, 'cart merge key', 100);
  if (!/^[\w-]{16,100}$/u.test(mergeKey)) fail('Invalid cart merge key');
  if (!Array.isArray(req.body.items) || !req.body.items.length || req.body.items.length > 30) fail('Invalid guest cart');
  if (!await Cart.collection.indexExists('userId_1')) fail('Cart storage is not ready', 503);
  const current = await Cart.findOne({ userId }).select('+guestMerges').lean();
  if (current?.guestMerges?.includes(mergeKey)) return res.json({ cart: cartView(current) });
  const incoming = (await validatedSnapshots({ items: readItems(req.body.items) })).map(storedSelection);
  const referenceIds = [...new Set(incoming.flatMap(item => item.references))];
  if (referenceIds.length) {
    let scope;
    try { scope = req.app.locals.access.scope(req.get('X-Guest-Token')); }
    catch (error) {
      if (error.status === 401) fail('The guest reference session has expired. Remove or upload those images again in the guest cart.', 422);
      throw error;
    }
    await req.app.locals.references.verify(referenceIds, scope);
  }
  const items = [...(current?.items || [])];
  for (const item of incoming) {
    const key = selectionKey(item);
    const index = items.findIndex(existing => selectionKey(existing) === key);
    const quantity = item.quantity + (items[index]?.quantity || 0);
    if (quantity > 50) fail('Together your carts exceed 50 units for one selection. Reduce its quantity and retry.', 422);
    const merged = { ...item, quantity, totalPrice: item.price === null ? null : item.price * quantity,
      totalPriceMax: item.priceMax == null ? undefined : item.priceMax * quantity };
    if (index < 0) items.push(merged);
    else items[index] = merged;
  }
  if (items.length > 30) fail('Together your carts exceed 30 selections. Remove a selection and retry.', 422);
  let cart;
  try {
    cart = await Cart.findOneAndUpdate({ userId, ...revisionFilter(current?.revision || 0), guestMerges: { $ne: mergeKey } },
      { $set: { items, ...totals(items) }, $inc: { revision: 1 },
        $addToSet: { guestMerges: mergeKey, referenceGrants: { $each: referenceIds } } },
      { upsert: !current, new: true, runValidators: true });
  } catch (error) { if (error.code !== 11000) throw error; }
  if (!cart) cart = await Cart.findOne({ userId, guestMerges: mergeKey });
  if (!cart) fail('Cart changed in another tab; reload it to finish moving your guest selections.', 409);
  res.json({ cart: cartView(cart.toObject()) });
}));
router.all(['/:userId/add', '/:userId/details', '/:userId/remove/:itemId', '/:userId/clear'], (req, res) => res.status(410).json({ message: 'Use revision-checked cart replacement' }));
export default router;
