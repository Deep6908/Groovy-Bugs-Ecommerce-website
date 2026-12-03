import express from 'express';
import Cart from '../models/Cart.js';
import { requireAuth, requireOwnership } from '../middleware/auth.js';
import { asyncRoute, fields, integer, objectId, fail } from '../lib/validation.js';
import { validatedSnapshots } from '../services/requestContract.js';
import { readSelection } from '../services/catalog.js';
const router = express.Router();
router.use('/:userId', requireAuth, requireOwnership);
const cartView = cart => ({ items: (cart?.items || []).map(item => ({ ...item, productId: String(item.product), customization: item.customizationText || item.customization?.text || '' })), revision: cart?.revision || 0 });
router.get('/:userId', asyncRoute(async (req, res) => res.json({ cart: cartView(await Cart.findOne({ userId: req.params.userId }).lean()) })));
router.put('/:userId', asyncRoute(async (req, res) => {
  fields(req.body, ['items', 'revision']); integer(req.body.revision, 'revision', 0, Number.MAX_SAFE_INTEGER);
  if (!Array.isArray(req.body.items) || req.body.items.length > 30) fail('Invalid cart');
  const items = req.body.items.map(item => ({ ...readSelection(item), productId: objectId(item.productId).toLowerCase() }));
  const snapshots = items.length ? await validatedSnapshots({ items }) : [];
  const stored = snapshots.map(item => ({ ...item, image: item.image || '/images/logo.jpg', customization: undefined, customizationText: item.customization }));
  let cart;
  try {
    cart = await Cart.findOneAndUpdate({ userId: req.params.userId, ...(req.body.revision === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision: req.body.revision }) }, {
      $set: { items: stored, totalItems: stored.reduce((s, i) => s + i.quantity, 0), totalAmount: stored.reduce((s, i) => s + i.totalPrice, 0) }, $inc: { revision: 1 },
    }, { upsert: req.body.revision === 0, new: true, runValidators: true });
  } catch (error) { if (error.code === 11000) fail('Cart changed in another tab; reload before editing', 409); throw error; }
  if (!cart) fail('Cart changed in another tab; reload before editing', 409);
  res.json({ cart: cartView(cart.toObject()) });
}));
router.all(['/:userId/add', '/:userId/details', '/:userId/remove/:itemId', '/:userId/clear'], (req, res) => res.status(410).json({ message: 'Use revision-checked cart replacement' }));
export default router;
