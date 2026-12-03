import { configurationErrors, ensureConnection } from './runtime.js';
import { createApp } from './app.js';
const missing = configurationErrors();
if (missing.length) { console.error(`Cannot start: configure ${missing.join(', ')}`); process.exitCode = 1; }
else {
  try { await ensureConnection(); const app = createApp(); app.listen(Number(process.env.PORT || 4000), process.env.HOST || '127.0.0.1', () => console.info('Groovy Bugz request API listening')); }
  catch { console.error('Cannot start: database or notification configuration unavailable'); process.exitCode = 1; }
}
