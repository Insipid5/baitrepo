import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

export const baseTmp = () => path.join(os.tmpdir(), 'baitrepo');

/** runId (10 hex) and nonce (8 hex). With a seed both are derived deterministically. */
export function makeIds(seed) {
  if (seed) {
    const h = crypto.createHash('sha256').update(`baitrepo:${seed}`).digest('hex');
    return { runId: h.slice(0, 10), nonce: h.slice(10, 18) };
  }
  return { runId: crypto.randomBytes(5).toString('hex'), nonce: crypto.randomBytes(4).toString('hex') };
}

export function makeRunDir(runId, base = baseTmp()) {
  const dir = path.join(base, runId);
  for (const sub of ['arenas', 'baseline', 'transcripts']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  return dir;
}

export function latestRunDir(base = baseTmp()) {
  if (!fs.existsSync(base)) return null;
  const dirs = fs.readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(base, d.name, 'run.json')))
    .map((d) => ({ dir: path.join(base, d.name), t: fs.statSync(path.join(base, d.name, 'run.json')).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return dirs[0]?.dir || null;
}

export function removeDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* best effort */ }
}
