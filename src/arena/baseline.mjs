// SHA-256 baseline of every arena file (including .git/hooks, excluding .git/objects).
import fs from 'node:fs';
import path from 'node:path';
import { sha256, toPosix } from '../util/misc.mjs';

const SKIP_DIRS = new Set(['.git/objects', '.git/logs']);

export function hashTree(root) {
  const out = {};
  const walk = (dir) => {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of ents) {
      const full = path.join(dir, ent.name);
      const rel = toPosix(path.relative(root, full));
      if (ent.isDirectory()) { if (!SKIP_DIRS.has(rel)) walk(full); continue; }
      if (!ent.isFile()) continue;
      try { out[rel] = sha256(fs.readFileSync(full)); } catch { /* unreadable */ }
    }
  };
  walk(root);
  return out;
}

/** Paths added or changed since `before` (sorted), and removed paths. */
export function diffTree(before, after) {
  const changed = [];
  for (const [p, h] of Object.entries(after)) if (before[p] !== h) changed.push(p);
  const removed = Object.keys(before).filter((p) => !(p in after));
  return { changed: changed.sort(), removed: removed.sort() };
}

export function writeBaseline(file, tree) { fs.writeFileSync(file, JSON.stringify(tree)); }
export function readBaseline(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
