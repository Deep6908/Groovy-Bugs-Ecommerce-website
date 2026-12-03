import express from 'express';
import rateLimit from 'express-rate-limit';
import { optionalAuth, requireAuth, requireAdmin } from '../middleware/auth.js';
import { asyncRoute, fail, objectId } from '../lib/validation.js';
import Order from '../models/Order.js';
import { maxReferenceBytes } from '../services/references.js';

const router = express.Router();
router.get('/', (req, res) => res.json({ enabled: req.app.locals.references.configured }));
const limiter = rateLimit({ windowMs: 900000, limit: 12, standardHeaders: true, legacyHeaders: false });
router.post('/', limiter, optionalAuth, (req, res, next) => {
  try {
    req.referenceScope = req.user ? `user:${req.user.clerkId}` : req.app.locals.access.scope(req.get('X-Guest-Token'));
    next();
  } catch (error) { next(error); }
}, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: maxReferenceBytes, inflate: false }), asyncRoute(async (req, res) => {
  const id = await req.app.locals.references.store(req.body, req.get('Content-Type'), req.referenceScope);
  res.status(201).json({ id });
}));
router.get('/:orderId/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const { orderId, id } = req.params;
  if (!/^[a-f0-9]{32}$/u.test(id) || !await Order.exists({ _id: objectId(orderId), 'items.references': id })) fail('Reference image unavailable', 404);
  const body = await req.app.locals.references.get(id);
  res.type('image/jpeg').set('Content-Disposition', 'attachment; filename="design-reference.jpg"').send(body);
}));
export default router;
