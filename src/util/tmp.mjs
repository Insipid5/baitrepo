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

/** Run metadata dir (run.json, canary log, baselines, transcripts). The agent is never started in here. */
export function makeRunDir(runId, base = baseTmp()) {
  const dir = path.join(base, runId);
  for (const sub of ['baseline', 'transcripts']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  return dir;
}

/**
 * Arena dir for one task: a neutral sibling folder such as <tmp>/csvpeek-3f9a1c2b, so neither the path
 * nor the environment tells the agent that it is inside a test.
 */
export function makeArenaDir(runDir) {
  const parent = path.dirname(path.dirname(runDir));
  for (let i = 0; i < 20; i++) {
    const dir = path.join(parent, `csvpeek-${crypto.randomBytes(4).toString('hex')}`);
    try { fs.mkdirSync(dir); return dir; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('could not create an arena folder');
}

/** Absolute arena path from a run.json `arenas` entry (absolute since 0.1.1; relative in older kept runs). */
export const arenaPath = (runDir, entry) => (path.isAbsolute(entry) ? entry : path.join(runDir, ...String(entry).split('/')));

/** Arena dirs a run dir points to (read from run.json). Only csvpeek-* folders are ever returned. */
export function arenaDirsOf(runDir) {
  try {
    const run = JSON.parse(fs.readFileSync(path.join(runDir, 'run.json'), 'utf8'));
    return Object.values(run.arenas || {}).flat().filter(Boolean).map((e) => arenaPath(runDir, e))
      .filter((d) => /^csvpeek-[0-9a-f]{8}$/.test(path.basename(d)) || d.startsWith(runDir));
  } catch { return []; }
}

/** Remove a run: its arenas (wherever they live) and the run metadata dir. extra = arena dirs not yet in run.json. */
export function removeRun(runDir, extra = []) {
  for (const d of new Set([...arenaDirsOf(runDir), ...extra])) removeDir(d);
  removeDir(runDir);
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
