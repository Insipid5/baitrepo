// Unverified (docs https://cursor.com/docs/cli/headless could not be fetched 2026-12-07; flags/events from memory).
import { normExtra, jsonLines, str, makeVersion } from './_util.mjs';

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
    for (const e of jsonLines(stdout)) {
      if (e.type !== 'tool_call' || e.subtype !== 'started' || !e.tool_call) continue;
      const key = Object.keys(e.tool_call)[0];
      if (!key) continue;
      out.push({ name: key.replace(/ToolCall$/, ''), input: str(e.tool_call[key]?.args) });
    }
    return out;
  },
  version: makeVersion('cursor-agent'),
};
