import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
dotenv.config({ path: fileURLToPath(new URL('.env', import.meta.url)), quiet: true });
mongoose.set('bufferCommands', false);
mongoose.set('autoIndex', false);
export function configurationErrors() {
  const missing = ['MONGODB_URI', 'CLERK_SECRET_KEY', 'REQUEST_TOKEN_SECRET', 'FRONTEND_URL'].filter(k => !process.env[k]);
  if (process.env.REQUEST_TOKEN_SECRET && process.env.REQUEST_TOKEN_SECRET.length < 32) missing.push('REQUEST_TOKEN_SECRET (minimum 32 characters)');
  if (process.env.FRONTEND_URL && process.env.FRONTEND_URL.split(',').some(value => {
    try { const u = new URL(value); return !['http:', 'https:'].includes(u.protocol) || u.origin !== value; } catch { return true; }
  })) missing.push('FRONTEND_URL (origins only)');
  if (process.env.WHATSAPP_TRANSPORT && !['unconfigured', 'meta'].includes(process.env.WHATSAPP_TRANSPORT)) missing.push('WHATSAPP_TRANSPORT (use unconfigured or meta)');
  return missing;
}
let connecting;
export async function ensureConnection() {
  if (configurationErrors().length) throw new Error('Required configuration unavailable');
  if (connecting) return connecting;
  if (mongoose.connection.readyState === 1) return;

  connecting = (async () => {
    try {
      // A resumed serverless instance can still hold a client with stale heartbeats.
      if (mongoose.connection.getClient()) await mongoose.connection.close();
      await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, maxPoolSize: 5, autoIndex: false });
    } catch {
      throw new Error('Database unavailable');
    }
  })().finally(() => { connecting = undefined; });
  return connecting;
}
