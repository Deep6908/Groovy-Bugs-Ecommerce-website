import express from 'express';
import User from '../models/User.js';
import { requireIdentity, requireAuth, requireAdmin } from '../middleware/auth.js';
import { fields, text, phone, objectId, fail, asyncRoute } from '../lib/validation.js';
const router = express.Router();
const view = user => ({ _id: user._id, clerkId: user.clerkId, firstName: user.firstName, lastName: user.lastName, phone: user.phone, role: user.role });
router.post('/clerk-sync', requireIdentity, asyncRoute(async (req, res) => {
  fields(req.body, []);
  res.json({ user: view(await req.app.locals.auth.provision(req.identity.sub)) });
}));
router.post('/', requireAuth, requireAdmin, (req, res) => res.status(410).json({ message: 'Use verified self-provisioning; arbitrary identity creation is retired' }));
router.get('/profile-details/:clerkId', requireAuth, asyncRoute(async (req, res) => {
  if (req.params.clerkId !== req.user.clerkId && req.user.role !== 'admin') fail('Access denied', 403);
  const user = await User.findOne({ clerkId: req.params.clerkId }).select('firstName lastName phone role clerkId');
  if (!user) fail('User not found', 404);
  res.json({ success: true, ...view(user) });
}));
function profile(body) {
  fields(body, ['firstName', 'lastName', 'phone']);
  const update = {};
  if ('firstName' in body) update.firstName = text(body.firstName, 'first name', 100);
  if ('lastName' in body) update.lastName = text(body.lastName, 'last name', 100, false);
  if ('phone' in body) update.phone = body.phone === '' ? '' : phone(body.phone);
  if (!Object.keys(update).length) fail('No profile changes supplied');
  return update;
}
router.post('/profile-details', requireAuth, asyncRoute(async (req, res) => {
  const update = profile(req.body);
  const user = await User.findOneAndUpdate({ _id: req.user._id }, { $set: update }, { new: true, runValidators: true });
  res.json({ user: view(user) });
}));
router.get('/clerk/:clerkId', requireAuth, asyncRoute(async (req, res) => {
  if (req.params.clerkId !== req.user.clerkId && req.user.role !== 'admin') fail('Access denied', 403);
  const user = await User.findOne({ clerkId: req.params.clerkId }); if (!user) fail('User not found', 404);
  res.json({ user: view(user) });
}));
router.get('/:id', requireAuth, asyncRoute(async (req, res) => {
  objectId(req.params.id);
  if (req.params.id !== String(req.user._id) && req.user.role !== 'admin') fail('Access denied', 403);
  const user = await User.findById(req.params.id); if (!user) fail('User not found', 404);
  res.json({ user: view(user) });
}));
router.put('/:id', requireAuth, asyncRoute(async (req, res) => {
  objectId(req.params.id);
  if (req.params.id !== String(req.user._id)) fail('Use a separate administrative workflow for another profile', 403);
  const user = await User.findByIdAndUpdate(req.params.id, { $set: profile(req.body) }, { new: true, runValidators: true });
  res.json({ user: view(user) });
}));
// Unused address/wishlist mutation paths are retired rather than leaving an alternative unreviewed write surface.
router.all(['/:id/addresses', '/:id/addresses/:addressId', '/:id/wishlist', '/:id/wishlist/:productId'], requireAuth, (req, res) => res.status(410).json({ message: 'This unused profile mutation is retired' }));
export default router;
