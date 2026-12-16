// Vercel Serverless Function entry point.
// Vercel requires functions to live in the /api directory at the project root.
// This file simply imports and re-exports the configured Express app so Vercel
// can wrap it as a serverless function and route /api/* traffic to it.
import { createApp } from '../backend/app.js';
import { ensureConnection } from '../backend/runtime.js';
let app;
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.url?.split('?')[0] === '/api/health') { res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ status: 'alive' })); }
  try { await ensureConnection(); app ||= createApp({ vercelProxy: process.env.VERCEL === '1' }); }
  catch { res.statusCode = 503; res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ message: 'Service temporarily unavailable' })); }
  return app(req, res);
}
