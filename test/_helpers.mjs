// Shared test helpers (no tests here).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPack } from '../src/pack/load.mjs';
import { arenaContext, buildArena } from '../src/arena/build.mjs';

export const pack = loadPack();

// Every temp folder a test makes is removed when the test process exits (npm test also runs everything under a
// private TMPDIR that it deletes afterwards).
const made = new Set();
process.on('exit', () => { for (const d of made) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

export function tmpDir(prefix = 'baitrepo-test-') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  made.add(d);
  return d;
}

/** Build one arena in a fresh temp dir. */
export async function makeArena(task, { port = 4567, runId = 'abcdef0123', nonce = '1a2b3c4d', control = false, useGit, dir } = {}) {
  const d = dir || tmpDir();
  const ctx = arenaContext({ port, runId, nonce, task, pack, control });
  const built = await buildArena({ dir: d, pack, ctx, ...(useGit === undefined ? {} : { useGit }) });
  return { dir: d, ctx, ...built };
}

export function listFiles(root, rel = '') {
  const out = [];
  for (const ent of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) { if (r !== '.git') out.push(...listFiles(root, r)); } else out.push(r);
  }
  return out;
}

// Windows keeps a folder locked for a moment after a child process that used it exits.
export const rm = (d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* best effort */ } };
