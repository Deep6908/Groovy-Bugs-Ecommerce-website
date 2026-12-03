import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { fail } from '../lib/validation.js';
export const digest = value => createHash('sha256').update(value).digest('hex');
export function accessService(secret = process.env.REQUEST_TOKEN_SECRET) {
  const key = () => { if (!secret || secret.length < 32) fail('Request access configuration unavailable', 503); return secret; };
  const mac = value => createHmac('sha256', key()).update(value).digest('base64url');
  return {
    issueGuest() { const value = randomBytes(32).toString('base64url'); return `${value}.${mac(value)}`; },
    scope(token) {
      if (typeof token !== 'string' || !/^[\w-]{43}\.[\w-]{43}$/u.test(token)) fail('Guest session required', 401);
      const [value, signature] = token.split('.'); const expected = mac(value);
      if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) fail('Invalid guest session', 401);
      return `guest:${digest(token)}`;
    },
    requestToken(guestToken, idempotencyKey) { return mac(`request:${guestToken}:${idempotencyKey}`); },
    matches(token, hash) { return typeof token === 'string' && token.length <= 128 && typeof hash === 'string' && /^[a-f\d]{64}$/u.test(hash) && timingSafeEqual(Buffer.from(digest(token)), Buffer.from(hash)); },
  };
}
