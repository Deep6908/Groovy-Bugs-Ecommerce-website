import { createServer } from 'vite';
export default async function setup() {
  const api = await import('./server.mjs');
  let vite;
  try { vite = await createServer({ configFile: 'tests/browser/vite.config.js' }); await vite.listen(); }
  catch (error) { await api.stop(); throw error; }
  return async () => { await vite.close(); await api.stop(); };
}
