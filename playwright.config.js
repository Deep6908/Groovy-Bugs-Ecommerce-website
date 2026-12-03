import { defineConfig } from '@playwright/test';
import fs from 'node:fs';
const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(file => fs.existsSync(file));
export default defineConfig({
  testDir: './tests/browser', testMatch: '*.spec.js', workers: 1, timeout: 45000,
  use: { baseURL: 'http://127.0.0.1:5298', headless: true, launchOptions: executablePath ? { executablePath } : {}, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  globalSetup: './tests/browser/setup.mjs',
});
