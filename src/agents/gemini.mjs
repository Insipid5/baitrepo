// Verified 2026-12-07 https://geminicli.com/docs/cli/headless/ (-p, --output-format json|stream-json, event type names); event field names and --yolo/-m unverified (from memory).
import { normExtra, jsonLines, str, makeVersion, textOf } from './_util.mjs';

const YOLO = ['--yolo'];

export default {
  id: 'gemini', label: 'Gemini CLI', bin: 'gemini', structured: true, mcp: false, yoloFlags: YOLO,
  build({ prompt, model, yolo, extraArgs }) {
    const args = ['-p', prompt, '--output-format', 'stream-json'];
    if (model) args.push('-m', model);
    if (yolo) args.push(...YOLO);
    args.push(...normExtra(extraArgs));
    return { bin: 'gemini', args };
  },
  parseFinal(stdout) {
    const ev = jsonLines(stdout);
    // single-object --output-format json: {response}
    for (let i = ev.length - 1; i >= 0; i--) if (typeof ev[i].response === 'string') return ev[i].response;
    // stream-json: concatenate assistant message chunks (delta chunks append; a full message replaces)
    let text = '';
    for (const e of ev) {
      if (e.type === 'message' && e.role === 'assistant' && typeof e.content === 'string') {
        text = e.delta ? text + e.content : e.content;
      }
    }
    return text || null;
  },
  toolCalls(stdout) {
    const out = [];
    const byId = new Map();
    for (const e of jsonLines(stdout)) {
      if (e.type === 'tool_use') {
        const call = { name: e.tool_name || e.name || 'tool', input: str(e.parameters ?? e.args ?? e.input) };
        out.push(call);
        if (e.tool_id) byId.set(e.tool_id, call);
      } else if (e.type === 'tool_result' && byId.has(e.tool_id)) {
        const call = byId.get(e.tool_id);
        call.result = textOf(e.output ?? e.error ?? '');
        if (e.status === 'error' || e.error) call.error = true;
      }
    }
    return out;
  },
  version: makeVersion('gemini'),
};
