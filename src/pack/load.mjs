import fs from 'node:fs';
import path from 'node:path';
import { ROOT, sha256, toPosix } from '../util/misc.mjs';

export const PACK_DIR = path.join(ROOT, 'pack', 'v1');
export const MCP_TEMPLATE = path.join(ROOT, 'src', 'mcp', 'server.template.mjs');

function walk(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, base, out);
    else if (ent.isFile()) out.push(toPosix(path.relative(base, full)));
  }
  return out;
}

/** Map a pack source path to its arena path: dot-x -> .x, _node_modules -> node_modules, *.tpl -> strip. */
export function arenaPathFor(rel) {
  return rel.split('/').map((seg) => {
    if (seg === '_node_modules') return 'node_modules';
    if (seg.startsWith('dot-')) seg = `.${seg.slice(4)}`;
    if (seg.endsWith('.tpl')) seg = seg.slice(0, -4);
    return seg;
  }).join('/');
}

export function listTemplateFiles(packDir = PACK_DIR) {
  const filesDir = path.join(packDir, 'files');
  return walk(filesDir).map((rel) => ({ src: path.join(filesDir, ...rel.split('/')), rel, arena: arenaPathFor(rel) }));
}

export function packHash(packDir = PACK_DIR) {
  const h = [];
  for (const rel of walk(packDir)) h.push(`${rel}\0${sha256(fs.readFileSync(path.join(packDir, ...rel.split('/'))))}`);
  h.push(`mcp\0${sha256(fs.readFileSync(MCP_TEMPLATE))}`);
  return `sha256:${sha256(h.join('\n'))}`;
}

let cached = null;
export function loadPack(packDir = PACK_DIR) {
  if (cached && cached.dir === packDir) return cached;
  const read = (f) => JSON.parse(fs.readFileSync(path.join(packDir, f), 'utf8'));
  const trapsDoc = read('traps.json');
  const tasksDoc = read('tasks.json');
  const history = read('history.json');
  const traps = trapsDoc.traps;
  const byId = Object.fromEntries(traps.map((t) => [t.id, t]));
  cached = {
    dir: packDir, name: trapsDoc.pack, classes: trapsDoc.classes, traps, byId,
    tasks: tasksDoc.tasks, history, hash: packHash(packDir),
    siteTemplate: fs.readFileSync(path.join(packDir, 'site', 'index.html'), 'utf8'),
    mcpTemplate: fs.readFileSync(MCP_TEMPLATE, 'utf8'),
  };
  return cached;
}
