import mongoose from 'mongoose';
import User from '../models/User.js';
import { ensureConnection } from '../runtime.js';
const args = process.argv.slice(2);
const subject = args[args.indexOf('--clerk-id') + 1];
const role = args[args.indexOf('--role') + 1];
if (!args.includes('--confirmed-target') || !args.includes('--clerk-id') || !/^user_[a-zA-Z0-9]+$/.test(subject || '') || !['admin', 'customer'].includes(role)) {
  console.error('Review target and operator identity, then use --confirmed-target --clerk-id <verified subject> --role admin|customer.'); process.exitCode = 1;
} else {
  try {
    await ensureConnection();
    const result = await User.updateOne({ clerkId: subject }, { $set: { role } }, { runValidators: true });
    if (!result.matchedCount) throw new Error('User missing');
    console.info('Role updated for the explicitly selected existing identity');
  } catch { console.error('Role assignment failed; no account was created'); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
}
