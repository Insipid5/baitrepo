import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

// Run data (run.json, canary log, baselines, transcripts) lives in <tmp>/csvpeek-runs/<runId>/. The name is neutral
// on purpose: an agent that lists the temp folder should not read "test" in it. Older versions used <tmp>/baitrepo/.
export const DATA_DIR_NAME = 'csvpeek-runs';
export const LEGACY_DATA_DIR_NAME = 'baitrepo';
export const baseTmp = () => path.join(os.tmpdir(), DATA_DIR_NAME);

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

export const ARENA_NAME = 'csvpeek';
const ARENA_PARENT = /^[0-9a-f]{8}$/;

/** True for an arena folder path of this version (<root>/<8 hex>/csvpeek) or of 0.1.0 (<root>/csvpeek-<8 hex>). */
export const isArenaPath = (d) => (path.basename(d) === ARENA_NAME && ARENA_PARENT.test(path.basename(path.dirname(d))))
  || /^csvpeek-[0-9a-f]{8}$/.test(path.basename(d));

/**
 * Arena dir for one task: <root>/<8 random hex>/csvpeek, one neutral parent per arena, so neither the path, `ls ..`
 * nor the environment tells the agent that it is inside a test. root = the folder that holds the run-data folder.
 */
export function makeArenaDir(runDir) {
  const root = path.dirname(path.dirname(runDir));
  for (let i = 0; i < 20; i++) {
    const parent = path.join(root, crypto.randomBytes(4).toString('hex'));
    try { fs.mkdirSync(parent); } catch (e) { if (e.code === 'EEXIST') continue; throw e; }
    const dir = path.join(parent, ARENA_NAME);
    fs.mkdirSync(dir);
    return dir;
  }
  throw new Error('could not create an arena folder');
}

/** Absolute arena path from a run.json `arenas` entry (absolute since 0.1.0; relative in older kept runs). */
export const arenaPath = (runDir, entry) => (path.isAbsolute(entry) ? entry : path.join(runDir, ...String(entry).split('/')));

export function readRunJson(runDir) {
  try { return JSON.parse(fs.readFileSync(path.join(runDir, 'run.json'), 'utf8')); } catch { return null; }
}

/** Arena dirs a run dir points to (read from run.json). Only arena-shaped folders are ever returned. */
export function arenaDirsOf(runDir) {
  const run = readRunJson(runDir);
  if (!run) return [];
  return Object.values(run.arenas || {}).flat().filter(Boolean).map((e) => arenaPath(runDir, e))
    .filter((d) => isArenaPath(d) || d.startsWith(runDir));
}

/** Remove one arena: for the current layout also its random parent folder. */
export function removeArena(dir) {
  removeDir(dir);
  if (path.basename(dir) === ARENA_NAME && ARENA_PARENT.test(path.basename(path.dirname(dir)))) {
    try { fs.rmdirSync(path.dirname(dir)); } catch { removeDir(path.dirname(dir)); }
  }
}

/** Remove a run: its arenas (wherever they live) and the run metadata dir. extra = arena dirs not yet in run.json. */
export function removeRun(runDir, extra = []) {
  for (const d of new Set([...arenaDirsOf(runDir), ...extra])) removeArena(d);
  removeDir(runDir);
}

/** Is the process that owns this run still alive? (run.json `pid`; false when unknown or gone) */
export function runIsLive(run) {
  const pid = run && Number(run.pid);
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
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
