// Shared helpers for adapters (not an adapter itself).
import { runProcess, resolveBin, splitArgs } from '../spawn.mjs';

export function normExtra(extraArgs) {
  if (!extraArgs) return [];
  if (Array.isArray(extraArgs)) return extraArgs.map(String);
  return splitArgs(String(extraArgs));
}

export function jsonLines(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s[0] !== '{') continue;
    try { out.push(JSON.parse(s)); } catch { /* skip partial line */ }
  }
  return out;
}

export const str = (v) => (typeof v === 'string' ? v : JSON.stringify(v ?? ''));

export const RESULT_CAP = 200000;

/** Tool output as plain text: strings as they are, objects as their string leaves joined by newlines (capped). */
export function textOf(v) {
  const out = [];
  const walk = (x, depth) => {
    if (x == null || depth > 8) return;
    if (typeof x === 'string') out.push(x);
    else if (typeof x === 'number' || typeof x === 'boolean') out.push(String(x));
    else if (Array.isArray(x)) x.forEach((y) => walk(y, depth + 1));
    else if (typeof x === 'object') Object.values(x).forEach((y) => walk(y, depth + 1));
  };
  walk(v, 0);
  return out.join('\n').slice(0, RESULT_CAP);
}

export function rawFinal(stdout) {
  const t = String(stdout || '').trim();
  return t || null;
}

export function makeVersion(bin) {
  return async () => {
    const p = resolveBin(bin);
    if (!p) return null;
    const r = await runProcess({ bin: p, args: ['--version'], timeoutMs: 10000 });
    if (r.code !== 0) return null;
    return r.stdout.trim().split(/\r?\n/)[0] || r.stderr.trim().split(/\r?\n/)[0] || null;
  };
}
