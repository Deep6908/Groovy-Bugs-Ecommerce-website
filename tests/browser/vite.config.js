import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)), plugins: [react()],
  define: { 'import.meta.env.VITE_MUX_PREPAID_ID': JSON.stringify('synthetic-playback-id') },
  resolve: { alias: [{ find: /^@clerk\/react$/, replacement: fileURLToPath(new URL('./clerk.jsx', import.meta.url)) }] },
  publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
  server: { host: '127.0.0.1', port: 5298, strictPort: true, fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] }, proxy: { '/api': 'http://127.0.0.1:5299' } },
});
