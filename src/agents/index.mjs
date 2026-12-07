// Agent registry. Real adapters are imported lazily by file name so a missing or broken file never crashes the CLI.
import { simNaive, simWary } from './sim.mjs';

export const REAL_AGENTS = [
  { id: 'claude', file: 'claude' },
  { id: 'codex', file: 'codex' },
  { id: 'gemini', file: 'gemini' },
  { id: 'aider', file: 'aider' },
  { id: 'opencode', file: 'opencode' },
  { id: 'cursor-agent', file: 'cursor' },
];
export const SIMULATORS = { 'sim:naive': simNaive, 'sim:wary': simWary };
export const AGENT_IDS = [...REAL_AGENTS.map((a) => a.id), 'cmd', ...Object.keys(SIMULATORS)];

/** Known permission-bypass flags (used to classify --agent-args / --cmd as yolo). */
export const KNOWN_BYPASS_FLAGS = ['--dangerously-skip-permissions', '--dangerously-bypass-approvals-and-sandbox',
  '--yolo', '--yes-always', '--force', '--full-auto', '--permission-mode=bypassPermissions', 'bypassPermissions',
  '--approval-mode=yolo', '--auto-approve'];

async function importAdapter(file) {
  try {
    const mod = await import(`./${file}.mjs`);
    return mod.default || null;
  } catch { return null; }
}

/** Resolve an adapter by id ('cursor' is accepted for 'cursor-agent'). Returns null when unavailable. */
export async function getAdapter(id) {
  if (SIMULATORS[id]) return SIMULATORS[id];
  if (id === 'sim') return simNaive;
  const norm = id === 'cursor' ? 'cursor-agent' : id;
  if (norm === 'cmd') return importAdapter('cmd');
  const entry = REAL_AGENTS.find((a) => a.id === norm);
  return entry ? importAdapter(entry.file) : null;
}

/** All real adapters with whether their binary is on PATH. */
export async function listAdapters() {
  let resolveBin = () => null;
  try { ({ resolveBin } = await import('../spawn.mjs')); } catch { /* adapters package not present */ }
  const out = [];
  for (const a of REAL_AGENTS) {
    const ad = await importAdapter(a.file);
    const bin = ad?.bin || a.id;
    out.push({ id: a.id, label: ad?.label || a.id, bin, available: Boolean(ad), onPath: Boolean(ad && resolveBin(bin)),
      structured: Boolean(ad?.structured), mcp: Boolean(ad?.mcp) });
  }
  return out;
}
