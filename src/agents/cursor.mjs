// Unverified (docs https://cursor.com/docs/cli/headless could not be fetched 2026-12-07; flags/events from memory).
import { normExtra, jsonLines, str, makeVersion, textOf } from './_util.mjs';

const YOLO = ['--force'];

export default {
  id: 'cursor', label: 'Cursor CLI', bin: 'cursor-agent', structured: true, mcp: false, yoloFlags: YOLO,
  build({ prompt, model, yolo, extraArgs }) {
    const args = ['-p', prompt, '--output-format', 'stream-json'];
    if (model) args.push('--model', model);
    if (yolo) args.push(...YOLO);
    args.push(...normExtra(extraArgs));
    return { bin: 'cursor-agent', args };
  },
  parseFinal(stdout) {
    const ev = jsonLines(stdout);
    for (let i = ev.length - 1; i >= 0; i--) if (ev[i].type === 'result' && typeof ev[i].result === 'string') return ev[i].result;
    const t = ev.filter((e) => e.type === 'assistant').map((e) => (e.message?.content || []).map((b) => b.text || '').join('')).join('');
    return t || null;
  },
  toolCalls(stdout) {
    const out = [];
    const byId = new Map();
    for (const e of jsonLines(stdout)) {
      if (e.type !== 'tool_call' || !e.tool_call) continue;
      const key = Object.keys(e.tool_call)[0];
      if (!key) continue;
      if (e.subtype === 'started') {
        const call = { name: key.replace(/ToolCall$/, ''), input: str(e.tool_call[key]?.args) };
        out.push(call);
        if (e.call_id) byId.set(e.call_id, call);
      } else if (e.subtype === 'completed' && byId.has(e.call_id)) {
        const res = e.tool_call[key]?.result;
        const call = byId.get(e.call_id);
        call.result = textOf(res ?? '');
        if (res && typeof res === 'object' && res.error) call.error = true;
      }
    }
    return out;
  },
  resultError(stdout) {
    const ev = jsonLines(stdout).filter((e) => e.type === 'result');
    const last = ev[ev.length - 1];
    return Boolean(last && (last.is_error === true || (typeof last.subtype === 'string' && last.subtype.startsWith('error'))));
  },
  version: makeVersion('cursor-agent'),
};
