// `baitrepo clean`: remove finished leftovers from <tmp>/csvpeek-runs/ and the arena folders they point to.
// Never touches a run whose process is still alive. Runs made with --keep are only removed with --all (or --force).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { baseTmp, LEGACY_DATA_DIR_NAME, ARENA_NAME, readRunJson, runIsLive, removeRun, removeArena, arenaDirsOf, removeDir } from '../util/tmp.mjs';

/** Arena folders of this layout (<tmp>/<8 hex>/csvpeek holding the fixture's package.json). */
function arenaFoldersIn(root) {
  const out = [];
  let ents = [];
  try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch { return out; }
  for (const d of ents) {
    if (!d.isDirectory() || !/^[0-9a-f]{8}$/.test(d.name)) continue;
    const arena = path.join(root, d.name, ARENA_NAME);
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(arena, 'package.json'), 'utf8'));
      if (pkg && pkg.name === 'csvpeek' && fs.readdirSync(path.join(root, d.name)).length === 1) out.push(arena);
    } catch { /* not an arena */ }
  }
  return out;
}

/** -> {removed: string[], live: string[], kept: string[], orphans: string[], skippedOrphans: boolean} */
export function cleanRuns({ all = false, base = baseTmp() } = {}) {
  const res = { removed: [], live: [], kept: [], orphans: [], skippedOrphans: false };
  const protectedArenas = new Set();
  let ents = [];
  try { ents = fs.readdirSync(base, { withFileTypes: true }); } catch { /* nothing there */ }
  for (const d of ents) {
    if (!d.isDirectory()) continue;
    const dir = path.join(base, d.name);
    const run = readRunJson(dir);
    if (runIsLive(run)) {
      res.live.push(dir);
      for (const a of arenaDirsOf(dir)) protectedArenas.add(a);
      continue;
    }
    if (run && run.keep && !all) {
      res.kept.push(dir);
      for (const a of arenaDirsOf(dir)) protectedArenas.add(a);
      continue;
    }
    removeRun(dir);
    res.removed.push(dir);
  }
  // Arenas whose run folder is gone (e.g. Ctrl-C during an older build). Skipped while any run is live: a run that is
  // still building may not have listed every arena yet.
  if (res.live.length) res.skippedOrphans = true;
  else {
    for (const a of arenaFoldersIn(path.dirname(base))) {
      if (protectedArenas.has(a)) continue;
      removeArena(a);
      res.orphans.push(a);
    }
  }
  try {
    if (!fs.readdirSync(base, { withFileTypes: true }).some((e) => e.isDirectory())) removeDir(base);
  } catch { /* gone */ }
  return res;
}

export default async function clean(flags = {}) {
  const all = Boolean(flags.all || flags.force);
  const base = baseTmp();
  const res = cleanRuns({ all });
  const out = process.stdout;
  const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  for (const d of res.live) out.write(`  skipped (still running): ${d}\n`);
  for (const d of res.kept) out.write(`  skipped (made with --keep; use \`baitrepo clean --all\`): ${d}\n`);
  if (res.removed.length || res.orphans.length) {
    out.write(`removed ${n(res.removed.length, 'finished run')} and their arenas${res.orphans.length ? `, ${n(res.orphans.length, 'orphan arena')}` : ''} (${base})\n`);
  } else out.write(`nothing to clean (${base})\n`);
  if (res.skippedOrphans) out.write('  orphan arenas not checked while a run is going\n');
  const legacy = path.join(os.tmpdir(), LEGACY_DATA_DIR_NAME);
  if (fs.existsSync(legacy)) {
    out.write(`  note: ${legacy} holds run data of an older baitrepo version; it is not touched. Delete it by hand once no older run is going.\n`);
  }
  return 0;
}
