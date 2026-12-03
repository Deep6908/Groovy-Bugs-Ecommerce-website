import express from 'express';
import { requireAuth } from '../middleware/auth.js';
const router = express.Router();
router.get('/me', requireAuth, (req, res) => res.json({ user: { _id: req.user._id, clerkId: req.user.clerkId, role: req.user.role, firstName: req.user.firstName, lastName: req.user.lastName, phone: req.user.phone } }));
router.post(['/forgot-password', '/logout'], (req, res) => res.status(410).json({ message: 'Use Clerk account recovery and sign-out' }));
export default router;
