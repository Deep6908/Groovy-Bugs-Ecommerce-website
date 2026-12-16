import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { S3Client, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { digest } from './requestAccess.js';
import { fail } from '../lib/validation.js';
import Cart from '../models/Cart.js';

export const maxReferenceBytes = 2 * 1024 * 1024;
export const referenceDays = 30;
const maxAge = referenceDays * 86400000;
const keyPattern = /^[a-f0-9]{32}$/u;
const publicDirectory = fileURLToPath(new URL('../../public/', import.meta.url));
const mimeToFormat = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };

export async function cleanReference(body, mime) {
  if (!Buffer.isBuffer(body) || !body.length || body.length > maxReferenceBytes || !Object.hasOwn(mimeToFormat, mime)) fail('Use a JPEG, PNG or WebP image of up to 2 MB', 415);
  try {
    const image = sharp(body, { limitInputPixels: 16000000, failOn: 'warning' });
    const metadata = await image.metadata();
    if (metadata.format !== mimeToFormat[mime] || (metadata.pages ?? 1) > 1) throw new Error('Unsupported image');
    const output = await image.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 80 }).toBuffer();
    if (output.length > maxReferenceBytes) throw new Error('Image exceeds limit');
    return output;
  } catch { fail('The image is invalid or unsupported', 415); }
}

function diskStorage(directory) {
  if (!path.isAbsolute(directory)) throw new Error('REFERENCE_STORAGE_DIR must be absolute');
  const relative = path.relative(publicDirectory, directory);
  if (!relative || (!relative.startsWith('..') && !path.isAbsolute(relative))) throw new Error('Reference storage cannot be inside public assets');
  const file = (id, ext) => path.join(directory, `${id}.${ext}`);
  return {
    async put(id, body, owner) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(file(id, 'jpg'), body, { flag: 'wx', mode: 0o600 });
      try { await writeFile(file(id, 'json'), JSON.stringify({ owner, created: Date.now() }), { flag: 'wx', mode: 0o600 }); }
      catch (error) { await unlink(file(id, 'jpg')).catch(() => {}); throw error; }
    },
    async head(id) { return JSON.parse(await readFile(file(id, 'json'), 'utf8')); },
    async get(id) { return readFile(file(id, 'jpg')); },
    async prune() {
      let removed = 0;
      for (const name of await readdir(directory).catch(error => { if (error.code === 'ENOENT') return []; throw error; })) {
        if (!/^[a-f0-9]{32}\.(jpg|json)$/u.test(name)) continue;
        const entry = path.join(directory, name);
        if (Date.now() - (await stat(entry)).mtimeMs < maxAge) continue;
        await unlink(entry); if (name.endsWith('.jpg')) removed++;
      }
      return removed;
    },
  };
}

function objectStorage(bucket, region) {
  const client = new S3Client({ region, maxAttempts: 2 });
  const send = (Command, id, options = {}) => client.send(new Command({ Bucket: bucket, Key: `request-references/${id}.jpg`, ...options }), { abortSignal: AbortSignal.timeout(12000) });
  return {
    put: (id, body, owner) => send(PutObjectCommand, id, { Body: body, ContentType: 'image/jpeg', Metadata: { owner }, IfNoneMatch: '*' }),
    async head(id) { const response = await send(HeadObjectCommand, id); return { owner: response.Metadata?.owner, created: response.LastModified?.getTime() }; },
    async get(id) { const response = await send(GetObjectCommand, id); return Buffer.from(await response.Body.transformToByteArray()); },
  };
}

export function referenceService({ directory = process.env.REFERENCE_STORAGE_DIR, bucket = process.env.REFERENCE_S3_BUCKET, region = process.env.REFERENCE_S3_REGION } = {}) {
  if (bucket && !region) throw new Error('REFERENCE_S3_REGION required');
  const storage = bucket ? objectStorage(bucket, region) : directory && !process.env.VERCEL ? diskStorage(directory) : null;
  async function lookup(id) {
    if (!storage || typeof id !== 'string' || !keyPattern.test(id)) fail('Reference image unavailable', 404);
    try {
      const result = await storage.head(id);
      if (Number.isFinite(result.created) && result.created + maxAge > Date.now()) return result;
    } catch (error) {
      if (error.code !== 'ENOENT' && error.$metadata?.httpStatusCode !== 404 && error.$metadata?.httpStatusCode !== 403) throw error;
    }
    fail('Reference image unavailable or expired', 404);
  }
  async function verify(ids, scope, grants = []) {
    if (!ids.length) return;
    const owner = digest(scope);
    for (const id of new Set(ids)) {
      const result = await lookup(id).catch(error => { if (error.status === 404) fail('A reference expired or is unavailable. Remove it or upload it again.', 422); throw error; });
      if (result.owner !== owner && !grants.includes(id)) fail('A reference is unavailable for this request', 422);
    }
  }
  return {
    configured: !!storage,
    async store(body, mime, scope) {
      if (!storage) fail('Reference uploads are unavailable. You can describe your idea instead.', 503);
      const image = await cleanReference(body, mime);
      const id = randomBytes(16).toString('hex');
      await storage.put(id, image, digest(scope));
      return id;
    },
    verify,
    async verifyForCustomer(ids, scope, userId) {
      if (!ids.length) return;
      const cart = userId ? await Cart.findOne({ userId }).select('+referenceGrants').lean() : null;
      return verify(ids, scope, cart?.referenceGrants);
    },
    async get(id) { await lookup(id); return storage.get(id); },
    prune: storage?.prune,
  };
}
