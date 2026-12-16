import mongoose from 'mongoose';
import { isIP } from 'node:net';
import { digest } from './requestAccess.js';
import { asyncRoute, fail } from '../lib/validation.js';

export const requestLimitIndex = 'request_limits_expiry';
export const requestLimitCollection = () => mongoose.connection.collection('request_limits');
export const clientIp = req => {
  const forwarded = req.app.locals.vercelProxy ? req.get('X-Vercel-Forwarded-For') : '';
  return isIP(forwarded || '') ? forwarded : req.ip;
};

export function limitRequests(action, limit, key = clientIp) {
  return asyncRoute(async (req, res, next) => {
    if (req.app.locals.disableRateLimit) return next();
    const window = 15 * 60 * 1000;
    const expiry = (Math.floor(Date.now() / window) + 1) * window;
    const collection = requestLimitCollection();
    const filter = { _id: digest(JSON.stringify([action, key(req), expiry])), count: { $lt: limit } };
    let result;
    try {
      result = await collection.updateOne(filter, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(expiry) } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
      result = await collection.updateOne(filter, { $inc: { count: 1 } });
    }
    if (!result.matchedCount && !result.upsertedCount) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((expiry - Date.now()) / 1000))));
      fail('Too many attempts. Please try again in a few minutes.', 429);
    }
    next();
  });
}
