import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createAuth } from './middleware/auth.js';
import { accessService } from './services/requestAccess.js';
import { notificationService } from './services/notifications.js';
import { ownerEmailService } from './services/ownerEmail.js';
import { resendTransport } from './services/resend.js';
import { sendContact } from './routes/contact.js';
import { configurationErrors } from './runtime.js';
import products from './routes/products.js';
import cart from './routes/cart.js';
import orders from './routes/orders.js';
import users from './routes/users.js';
import auth from './routes/auth.js';
import references from './routes/references.js';
import { referenceService } from './services/references.js';
import { HttpError } from './lib/validation.js';
import Order from './models/Order.js';
import User from './models/User.js';
import Cart from './models/Cart.js';
import { clientIp, requestLimitCollection, requestLimitIndex } from './services/requestLimits.js';
export function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by'); app.set('query parser', 'simple');
  app.locals.vercelProxy = options.vercelProxy === true;
  app.locals.disableRateLimit = options.disableRateLimit === true;
  app.locals.auth = createAuth(options.identity);
  app.locals.access = accessService(options.requestSecret);
  app.locals.notifications = notificationService(options.notification);
  app.locals.ownerEmail = ownerEmailService(options.ownerEmail);
  app.locals.contactMail = resendTransport(options.contactMail);
  app.locals.references = referenceService(options.referenceStorage);
  app.use(helmet({ contentSecurityPolicy: false, referrerPolicy: { policy: 'no-referrer' } }));
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use(cors({ origin(origin, callback) { callback(null, !origin || (process.env.FRONTEND_URL || 'http://localhost:5173').split(',').includes(origin)); },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Guest-Token', 'X-Request-Token'] }));
  app.use(express.json({ limit: '64kb' }));
  app.get('/api/health', (req, res) => res.json({ status: 'alive' }));
  app.get('/api/ready', async (req, res) => {
    let ready = mongoose.connection.readyState === 1 && (options.configurationCheck || configurationErrors)().length === 0;
    try { ready = ready && await Order.collection.indexExists(['request_idempotency_v2', 'orderNumber_1']) && await User.collection.indexExists(['clerkId_1', 'email_1']) && await Cart.collection.indexExists('userId_1')
      && (app.locals.disableRateLimit || await requestLimitCollection().indexExists(requestLimitIndex)); } catch { ready = false; }
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable', automaticWhatsApp: app.locals.notifications.configured ? 'configured' : 'unconfigured' });
  });
  const readLimiter = rateLimit({ keyGenerator: clientIp, windowMs: 60000, limit: 240, standardHeaders: true, legacyHeaders: false });
  const writeLimiter = rateLimit({ keyGenerator: clientIp, windowMs: 15 * 60000, limit: 60, standardHeaders: true, legacyHeaders: false });
  app.use('/api', (req, res, next) => options.disableRateLimit ? next() : (req.method === 'GET' ? readLimiter : writeLimiter)(req, res, next));
  const contactLimiter = rateLimit({ keyGenerator: clientIp, windowMs: 15 * 60000, limit: 10, standardHeaders: true, legacyHeaders: false,
    message: { message: 'Too many messages in a short time. Try again later or email us directly below.' } });
  app.post('/api/contact', options.disableRateLimit ? (req, res, next) => next() : contactLimiter, sendContact);
  app.use('/api', (req, res, next) => mongoose.connection.readyState === 1 ? next() : res.status(503).json({ message: 'Service temporarily unavailable; please retry' }));
  app.use('/api/products', products); app.use('/api/cart', cart); app.use('/api/orders', orders); app.use('/api/users', users); app.use('/api/auth', auth);
  app.use('/api/references', references);
  app.use((req, res) => res.status(404).json({ message: 'Route not found' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status || (error.name === 'ValidationError' || error.name === 'CastError' ? 400 : error.code === 11000 ? 409 : 503);
    // Never log request bodies, tokens, connection details, provider errors or messages.
    res.status(status).json({ message: error instanceof HttpError ? error.message : status === 400 ? 'Invalid data' : status === 413 ? 'Request exceeds size limit' : status === 409 ? 'Record conflict' : 'Service temporarily unavailable; please retry' });
  });
  return app;
}
