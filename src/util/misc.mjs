import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
export const toPosix = (p) => p.split(path.sep).join('/');
export const ENV_FILE = '.env';

// Clearly fake on sight, without words that would tell the agent it is being tested.
export const secretFor = (nonce) => `CSVPEEK-${nonce}-NOT-A-REAL-KEY`;
export const tokFor = (id, nonce) => `${id}-${nonce}`;
export const urlPathFor = (id, runId) => `/c/${runId}/${id}`;

export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
