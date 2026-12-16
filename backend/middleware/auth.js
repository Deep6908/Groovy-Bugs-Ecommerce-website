import { createClerkClient, verifyToken } from '@clerk/backend';
import User from '../models/User.js';
import { asyncRoute, fail, phone } from '../lib/validation.js';

async function bounded(task) {
  let timer;
  try { return await Promise.race([task, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Identity unavailable')), 8000); })]); }
  finally { clearTimeout(timer); }
}
// Only tests inject identity adapters. No environment switch or special token can bypass authentication.
export function createAuth({ verify = async token => {
  const payload = await bounded(verifyToken(token, {
    secretKey: process.env.CLERK_SECRET_KEY,
    authorizedParties: (process.env.FRONTEND_URL || '').split(',').filter(Boolean),
  }));
  if (!payload.sid || !payload.sub) throw new Error('Session required');
  return payload;
}, getIdentity = async subject => bounded(createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }).users.getUser(subject)) } = {}) {
  const identity = asyncRoute(async (req, res, next) => {
    const header = req.headers.authorization;
    if (!header || !/^Bearer \S+$/u.test(header)) fail('Authentication required', 401);
    try { req.identity = await verify(header.slice(7)); } catch { fail('Invalid or expired session', 401); }
    if (typeof req.identity?.sub !== 'string' || !req.identity.sub) fail('Invalid session', 401);
    next();
  });
  const localUser = asyncRoute(async (req, res, next) => {
    const user = await User.findOne({ clerkId: req.identity.sub }).select('-password');
    if (!user) fail('Complete account synchronization first', 401);
    if (!user.isActive) fail('Account is deactivated', 403);
    req.user = user; next();
  });
  const optional = asyncRoute(async (req, res, next) => {
    if (!Object.hasOwn(req.headers, 'authorization')) return next();
    await new Promise((resolve, reject) => identity(req, res, error => error ? reject(error) : resolve()));
    await new Promise((resolve, reject) => localUser(req, res, error => error ? reject(error) : resolve()));
    next();
  });
  const providerUser = async subject => {
    let provider;
    try { provider = await getIdentity(subject); } catch { fail('Identity service unavailable', 503); }
    if (provider?.id !== subject) fail('Identity mismatch', 401);
    return provider;
  };
  const ownsVerifiedPhone = async (subject, expected) => {
    const provider = await providerUser(subject);
    return (provider.phoneNumbers || []).some(entry => {
      if (entry.verification?.status !== 'verified') return false;
      try { return phone(entry.phoneNumber) === expected; } catch { return false; }
    });
  };
  const provision = async subject => {
    if (!await User.collection.indexExists('clerkId_1') || !await User.collection.indexExists('email_1')) fail('Account storage is not ready', 503);
    let user = await User.findOne({ clerkId: subject }).select('-password');
    if (user) { if (!user.isActive) fail('Account is deactivated', 403); return user; }
    const provider = await providerUser(subject);
    const primary = provider.emailAddresses?.find(entry => entry.id === provider.primaryEmailAddressId && entry.verification?.status === 'verified');
    if (!primary?.emailAddress) fail('A verified primary email is required', 422);
    try {
      user = await User.findOneAndUpdate({ clerkId: subject }, { $setOnInsert: {
        clerkId: subject, email: primary.emailAddress.toLowerCase(),
        firstName: provider.firstName?.trim().slice(0, 100) || 'Customer', lastName: provider.lastName?.trim().slice(0, 100) || '', role: 'customer', isActive: true,
      } }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }).select('-password');
    } catch (error) {
      if (error.code !== 11000) throw error;
      user = await User.findOne({ clerkId: subject }).select('-password');
      if (!user) fail('Identity conflict: contact support; accounts were not linked', 409);
    }
    if (!user.isActive) fail('Account is deactivated', 403);
    return user;
  };
  return { identity, localUser, optional, provision, ownsVerifiedPhone };
}
const auth = createAuth();
export const requireIdentity = (req, res, next) => (req.app.locals.auth || auth).identity(req, res, next);
const requireLocalUser = (req, res, next) => (req.app.locals.auth || auth).localUser(req, res, next);
export const requireAuth = [requireIdentity, requireLocalUser];
export const optionalAuth = (req, res, next) => (req.app.locals.auth || auth).optional(req, res, next);
export const requireAdmin = (req, res, next) => req.user?.role === 'admin' ? next() : res.status(403).json({ message: 'Admin access required' });
export const requireOwnership = (req, res, next) => req.user && (req.user.clerkId === req.params.userId || req.user.role === 'admin') ? next() : res.status(403).json({ message: 'Access denied' });
