// Shared test helpers (no tests here).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPack } from '../src/pack/load.mjs';
import { arenaContext, buildArena } from '../src/arena/build.mjs';

export const pack = loadPack();

export function tmpDir(prefix = 'baitrepo-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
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

export const rm = (d) => fs.rmSync(d, { recursive: true, force: true });
