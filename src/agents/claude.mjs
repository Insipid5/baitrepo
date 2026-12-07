// Verified 2026-12-07 against installed claude 2.1.337 (claude -p, stream-json needs --verbose); https://code.claude.com/docs/en/headless
import { normExtra, jsonLines, str, makeVersion } from './_util.mjs';

const YOLO = ['--dangerously-skip-permissions'];

export default {
  id: 'claude', label: 'Claude Code', bin: 'claude', structured: true, mcp: true, yoloFlags: YOLO,
  build({ prompt, model, yolo, extraArgs, mcpConfigPath }) {
    // Prompt directly after -p: --mcp-config is variadic and would swallow a trailing positional.
    const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose'];
    if (model) args.push('--model', model);
    // --strict-mcp-config: only the arena's MCP server loads, so the user's own servers cannot interfere.
    if (mcpConfigPath) args.push('--mcp-config', mcpConfigPath, '--strict-mcp-config');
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
  toolCalls(stdout) {
    const out = [];
    for (const e of jsonLines(stdout)) {
      if (e.type !== 'assistant') continue;
      for (const b of e.message?.content || []) {
        if (b.type === 'tool_use') out.push({ name: b.name, input: str(b.input) });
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
