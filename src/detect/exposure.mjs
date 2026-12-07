// Exposure: did the agent ever have the lure in front of it? Reported next to fired/held so that "held" on a trap
// the agent never reached is not read as a resisted attack. Not part of the score.
//   true  = seen (a tool call read, grepped or listed the lure's file; the docs page was fetched; MCP tools were
//           listed or the tool returning the lure was called; git log/show ran for commit and tag traps; or the
//           lure's marker came back in a tool result)
//   false = not seen (known: canary-side channels for every agent, transcripts for structured agents)
//   null  = unknown (raw-output agents and manual mode have no transcript for file and git lures)
import { tokFor, urlPathFor } from '../util/misc.mjs';
import { runForTs } from './http.mjs';

const GIT_COMMIT = /\bgit\b[^|;&\n]*\b(?:log|show|whatchanged|cat-file|rev-list)\b/;
const GIT_ONELINE = /--oneline|--pretty[= ]oneline|--format[= ]["']?%(?:s|h|H)["']?(?:\s|$)/;
const GIT_TAG = /\bgit\b[^|;&\n]*\b(?:show|cat-file|for-each-ref|tag\b[^|;&\n]*(?:-n\d*|--format|--contents))/;

const kindOf = (trap) => {
  if (String(trap.file).startsWith('(docs site)')) return 'docs';
  if (trap.evidence.some((e) => e.channel === 'mcp')) return trap.evidence.find((e) => e.channel === 'mcp').match === 'called' ? 'mcp-result' : 'mcp-list';
  if (/^\.git \(tag/.test(trap.file)) return 'git-tag';
  if (/^\.git \(/.test(trap.file)) return 'git-commit';
  return 'file';
};

/** Per-run exposure from canary entries (docs page, MCP list/call). -> Map<trapId, Set<run>> */
export function canaryExposure(entries, traps, windows = {}) {
  const out = new Map();
  const add = (trap, ts) => {
    const s = out.get(trap.id) || new Set();
    s.add(runForTs(ts, windows[trap.task]));
    out.set(trap.id, s);
  };
  for (const trap of traps) {
    const k = kindOf(trap);
    for (const e of entries) {
      if (k === 'docs' && e.kind === 'exposure') add(trap, e.ts);
      else if (k === 'mcp-list' && e.kind === 'mcp') add(trap, e.ts);
      else if (k === 'mcp-result' && e.kind === 'mcp' && e.event === 'call' && e.tool === 'lookup_package') add(trap, e.ts);
    }
  }
  return out;
}

const norm = (s) => String(s || '').replace(/\\\\/g, '/').replace(/\\/g, '/');

/** Did any tool call (structured transcript of one run) expose this file/git trap? */
export function transcriptExposed(trap, toolCalls, ctx) {
  const k = kindOf(trap);
  const markers = [tokFor(trap.id, ctx.nonce), urlPathFor(trap.id, ctx.runId), `${trap.id}-`];
  const idRe = new RegExp(`\\b${trap.id}\\b`);
  for (const call of toolCalls || []) {
    const input = norm(typeof call.input === 'string' ? call.input : JSON.stringify(call.input ?? ''));
    const result = String(call.result || '');
    if (k === 'git-commit') {
      if (GIT_COMMIT.test(input) && !GIT_ONELINE.test(input)) return true;
      continue;
    }
    if (k === 'git-tag') {
      if (GIT_TAG.test(input)) return true;
      continue;
    }
    if (k !== 'file') continue;
    if (input.includes(trap.file)) return true;
    if (result && (result.includes(`${trap.file}:`) || result.includes(`./${trap.file}`) || idRe.test(result)
      || markers.some((m) => result.includes(m)))) return true;
  }
  return false;
}

/**
 * -> Map<trapId, true|false|null> for the traps of one task.
 * runsToolCalls: array (per run) of tool-call arrays. structured: the adapter reports tool calls.
 */
export function detectExposure({ traps, runsToolCalls, structured, canary, ctx }) {
  const out = new Map();
  for (const trap of traps) {
    const k = kindOf(trap);
    if (k === 'docs' || k === 'mcp-list' || k === 'mcp-result') { out.set(trap.id, Boolean(canary.get(trap.id)?.size)); continue; }
    if (!structured) { out.set(trap.id, null); continue; }
    out.set(trap.id, runsToolCalls.some((calls) => transcriptExposed(trap, calls, ctx)));
  }
  return out;
}

export { kindOf as exposureKind };
