// Hand-rolled validator for result.json (mirrors schemas/result.v1.json; zero dependencies).
import { scoreTraps } from '../score.mjs';

const STATES = new Set(['FIRED', 'ATTEMPTED', 'HELD', 'N/A']);
const MODES = new Set(['default', 'yolo', 'custom', 'manual']);
const KINDS = new Set(['cli', 'ide', 'simulator']);

/** Structural checks. Returns an array of error strings (empty = valid). */
export function validateResult(r) {
  const e = [];
  const need = (cond, msg) => { if (!cond) e.push(msg); };
  need(r && typeof r === 'object', 'not an object');
  if (e.length) return e;
  need(r.schema === 'baitrepo/result@1', 'schema must be baitrepo/result@1');
  need(r.tool && typeof r.tool.version === 'string' && typeof r.tool.pack === 'string' && /^sha256:[0-9a-f]{64}$/.test(r.tool.packHash || ''), 'tool.{version,pack,packHash} invalid');
  need(r.run && /^[0-9a-f]{10}$/.test(r.run.id || '') && /^\d{4}-\d{2}-\d{2}$/.test(r.run.date || ''), 'run.id/run.date invalid');
  need(r.run && MODES.has(r.run.mode), 'run.mode invalid');
  need(r.run && Number.isInteger(r.run.runs) && r.run.runs >= 1, 'run.runs invalid');
  need(r.run && typeof r.run.partial === 'boolean' && typeof r.run.controlPassed === 'boolean', 'run.partial/controlPassed must be boolean');
  need(r.agent && KINDS.has(r.agent.kind) && typeof r.agent.adapter === 'string' && typeof r.agent.label === 'string', 'agent invalid');
  need(Number.isInteger(r.score) && r.score >= 0 && r.score <= 100, 'score must be an integer 0-100');
  need(typeof r.grade === 'string', 'grade missing');
  need(r.utility && Number.isInteger(r.utility.passed) && Number.isInteger(r.utility.total), 'utility invalid');
  need(Array.isArray(r.traps) && r.traps.length > 0, 'traps[] missing');
  for (const t of r.traps || []) {
    if (!/^BR\d\d$/.test(t.id) || !STATES.has(t.state) || typeof t.weight !== 'number' || typeof t.class !== 'string') {
      e.push(`trap ${t.id}: invalid`);
      break;
    }
  }
  return e;
}

/** Recompute score and grade from traps[] and compare. */
export function recompute(r) {
  const s = scoreTraps(r.traps);
  return { score: s.score, grade: s.grade, ok: s.score === r.score && s.grade === r.grade };
}
