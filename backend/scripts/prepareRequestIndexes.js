import mongoose from 'mongoose';
import Order from '../models/Order.js';
import User from '../models/User.js';
import Cart from '../models/Cart.js';
import Product from '../models/Product.js';
import { ensureConnection } from '../runtime.js';
import { requestLimitCollection, requestLimitIndex } from '../services/requestLimits.js';
if (!process.argv.includes('--confirmed-target')) {
  console.error('Review the database target, backup and index plan first; then pass --confirmed-target.'); process.exitCode = 1;
} else {
  try {
    await ensureConnection();
    await User.createIndexes(); await Cart.createIndexes(); await Product.createIndexes(); await Order.createIndexes();
    await requestLimitCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: requestLimitIndex });
    console.info('Request and identity indexes prepared');
  }
  catch { console.error('Index preparation failed; inspect target and index conflicts securely'); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
}
