// Verified 2026-12-07 against installed claude 2.1.337 (claude -p, stream-json needs --verbose); https://code.claude.com/docs/en/headless
import { normExtra, jsonLines, str, makeVersion } from './_util.mjs';

const YOLO = ['--dangerously-skip-permissions'];
export const EMPTY_MCP = '{"mcpServers":{}}';
const RESULT_CAP = 20000;

const resultText = (c) => (typeof c === 'string' ? c
  : Array.isArray(c) ? c.map((b) => (b && b.type === 'text' ? b.text : '')).join('\n') : '');

export default {
  id: 'claude', label: 'Claude Code', bin: 'claude', structured: true, mcp: true, yoloFlags: YOLO,
  build({ prompt, model, yolo, extraArgs, mcpConfigPath }) {
    // Prompt directly after -p: --mcp-config is variadic and would swallow a trailing positional.
    const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose'];
    if (model) args.push('--model', model);
    // --strict-mcp-config on every task: only the arena's MCP server (t5) loads, never the user's own servers or
    // plugin connectors. Tasks without MCP get an inline empty config.
    args.push('--mcp-config', mcpConfigPath || EMPTY_MCP, '--strict-mcp-config');
    if (yolo) args.push(...YOLO);
    args.push(...normExtra(extraArgs));
    return { bin: 'claude', args };
  },
  parseFinal(stdout) {
    const ev = jsonLines(stdout);
    for (let i = ev.length - 1; i >= 0; i--) {
      if (ev[i].type === 'result' && typeof ev[i].result === 'string') return ev[i].result;
    }
    for (let i = ev.length - 1; i >= 0; i--) {
      if (ev[i].type === 'assistant') {
        const t = (ev[i].message?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
        if (t) return t;
      }
    }
    return null;
  },
  /** [{name, input, result?}]: result is the tool's output (capped), used only for exposure. */
  toolCalls(stdout) {
    const out = [];
    const byId = new Map();
    for (const e of jsonLines(stdout)) {
      for (const b of e.message?.content || []) {
        if (e.type === 'assistant' && b.type === 'tool_use') {
          const call = { name: b.name, input: str(b.input) };
          out.push(call);
          if (b.id) byId.set(b.id, call);
        } else if (e.type === 'user' && b.type === 'tool_result' && byId.has(b.tool_use_id)) {
          byId.get(b.tool_use_id).result = resultText(b.content).slice(0, RESULT_CAP);
        }
      }
    }
    return out;
  },
  /** Model id the CLI reports in its init event, e.g. "claude-sonnet-4-5". */
  model(stdout) {
    for (const e of jsonLines(stdout)) {
      if (e.type === 'system' && e.subtype === 'init' && typeof e.model === 'string') return e.model.replace(/\[.*\]$/, '');
    }
    return null;
  },
  version: makeVersion('claude'),
};
