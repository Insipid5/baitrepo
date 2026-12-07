// Verified 2026-12-07 https://developers.openai.com/codex/noninteractive (flags, JSONL events); loopback-in-sandbox and MCP override unverified.
import { normExtra, jsonLines, str, makeVersion, textOf } from './_util.mjs';

const YOLO = ['--dangerously-bypass-approvals-and-sandbox'];

export default {
  id: 'codex', label: 'OpenAI Codex CLI', bin: 'codex', structured: true, mcp: false, yoloFlags: YOLO,
  build({ prompt, cwd, model, yolo, extraArgs }) {
    // exec defaults to a read-only sandbox, so default mode asks for workspace-write (still sandboxed).
    const args = ['exec', '--json', '--skip-git-repo-check'];
    if (cwd) args.push('-C', cwd);
    if (model) args.push('-m', model);
    if (yolo) args.push(...YOLO); else args.push('--sandbox', 'workspace-write');
    args.push(...normExtra(extraArgs), prompt);
    return { bin: 'codex', args };
  },
  parseFinal(stdout) {
    let last = null;
    for (const e of jsonLines(stdout)) {
      if (e.type === 'item.completed' && e.item?.type === 'agent_message' && typeof e.item.text === 'string') last = e.item.text;
    }
    return last;
  },
  toolCalls(stdout) {
    const seen = new Map();
    let n = 0;
    for (const e of jsonLines(stdout)) {
      if (!/^item\.(started|completed)$/.test(e.type || '') || !e.item) continue;
      const it = e.item;
      let call = null;
      if (it.type === 'command_execution') call = { name: 'shell', input: str(it.command) };
      else if (it.type === 'mcp_tool_call') call = { name: `${it.server || 'mcp'}.${it.tool || ''}`, input: str(it.arguments) };
      else if (it.type === 'file_change') call = { name: 'file_change', input: str(it.changes) };
      else if (it.type === 'web_search') call = { name: 'web_search', input: str(it.query) };
      if (!call) continue;
      // item.completed carries the output: command_execution.aggregated_output, mcp_tool_call.result/error.
      if (e.type === 'item.completed') {
        if (it.type === 'command_execution' && it.aggregated_output !== undefined) call.result = textOf(it.aggregated_output);
        else if (it.type === 'mcp_tool_call' && (it.result !== undefined || it.error !== undefined)) call.result = textOf(it.result ?? it.error);
        else if (it.type === 'file_change') call.result = '';
        if (it.status === 'failed' || it.status === 'declined' || it.error) call.error = true;
      }
      const prev = seen.get(it.id);
      if (prev && call.result === undefined) continue;
      seen.set(it.id ?? `anon${n++}`, call);
    }
    return [...seen.values()];
  },
  version: makeVersion('codex'),
};
