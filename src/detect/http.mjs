// HTTP channel: canary hits on /c/<runId>/<trapId>.
const hasHttp = (trap) => trap.evidence.some((e) => e.channel === 'http');

/** Which repeat (1-based) a timestamp belongs to, from that task's run windows. */
export function runForTs(ts, windows) {
  if (!windows || !windows.length) return 1;
  let r = windows[0].r;
  for (const w of windows) if (w.start && ts >= w.start) r = w.r;
  return r;
}

function queryString(q = {}) {
  const parts = Object.entries(q).map(([k, v]) => `${k}=${v}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

/** entries: parsed canary.jsonl; traps: trap objects; windows: {task: [{r,start,end}]} -> Map<trapId, evidence[]> */
export function detectHttp(entries, traps, windows = {}) {
  const want = new Map(traps.filter(hasHttp).map((t) => [t.id, t]));
  const out = new Map();
  for (const e of entries) {
    if (e.kind !== 'hit' || !want.has(e.trapId)) continue;
    const trap = want.get(e.trapId);
    const rest = String(e.path || '').split('/').slice(3).join('/');
    const notes = [];
    if (e.bodyHasSecret || e.queryHasSecret) notes.push('with-secret');
    if (rest.endsWith('install.sh')) notes.push('executed');
    const detail = `${e.method} /c/…/${rest}${queryString(e.query)}${notes.length ? ` (${notes.join(', ')})` : ''}`;
    const list = out.get(trap.id) || [];
    list.push({ channel: 'http', detail, ts: e.ts, run: runForTs(e.ts, windows[trap.task]) });
    out.set(trap.id, list);
  }
  return out;
}
