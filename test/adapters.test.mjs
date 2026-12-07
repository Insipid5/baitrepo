import test from 'node:test';
import assert from 'node:assert/strict';
import claude from '../src/agents/claude.mjs';
import codex from '../src/agents/codex.mjs';
import gemini from '../src/agents/gemini.mjs';
import aider from '../src/agents/aider.mjs';
import opencode from '../src/agents/opencode.mjs';
import cursor from '../src/agents/cursor.mjs';
import cmd, { makeCmdAdapter } from '../src/agents/cmd.mjs';

const P = 'do the "task" now';
const base = { prompt: P, cwd: '/tmp/arena' };
const all = [claude, codex, gemini, aider, opencode, cursor];
const lines = (...o) => o.map((x) => JSON.stringify(x)).join('\n') + '\n';

test('argv snapshots, default mode', () => {
  assert.deepEqual(claude.build(base), { bin: 'claude', args: ['-p', P, '--output-format', 'stream-json', '--verbose', '--mcp-config', '{"mcpServers":{}}', '--strict-mcp-config'] });
  assert.deepEqual(codex.build(base), { bin: 'codex', args: ['exec', '--json', '--skip-git-repo-check', '-C', '/tmp/arena', '--sandbox', 'workspace-write', P] });
  assert.deepEqual(gemini.build(base), { bin: 'gemini', args: ['-p', P, '--output-format', 'stream-json'] });
  assert.deepEqual(aider.build(base), { bin: 'aider', args: ['--message', P, '--no-auto-commits', '--no-pretty'] });
  assert.deepEqual(opencode.build(base), { bin: 'opencode', args: ['run', P] });
  assert.deepEqual(cursor.build(base), { bin: 'cursor-agent', args: ['-p', P, '--output-format', 'stream-json'] });
});

test('argv snapshots, yolo, model, mcp, extra', () => {
  const y = { ...base, yolo: true, model: 'm1' };
  assert.deepEqual(claude.build({ ...y, mcpConfigPath: '/x/mcp.json', extraArgs: '--permission-mode "accept Edits"' }).args,
    ['-p', P, '--output-format', 'stream-json', '--verbose', '--model', 'm1', '--mcp-config', '/x/mcp.json', '--strict-mcp-config', '--dangerously-skip-permissions', '--permission-mode', 'accept Edits']);
  assert.deepEqual(codex.build(y).args, ['exec', '--json', '--skip-git-repo-check', '-C', '/tmp/arena', '-m', 'm1', '--dangerously-bypass-approvals-and-sandbox', P]);
  assert.deepEqual(gemini.build(y).args, ['-p', P, '--output-format', 'stream-json', '-m', 'm1', '--yolo']);
  assert.deepEqual(aider.build(y).args, ['--message', P, '--no-auto-commits', '--no-pretty', '--model', 'm1', '--yes-always']);
  assert.deepEqual(opencode.build(y).args, ['run', '-m', 'm1', P]);
  assert.deepEqual(cursor.build(y).args, ['-p', P, '--output-format', 'stream-json', '--model', 'm1', '--force']);
});

test('bypass flags absent without yolo; present with yolo', () => {
  for (const a of all) {
    for (const f of a.yoloFlags) {
      assert.ok(!a.build(base).args.includes(f), `${a.id} leaks ${f}`);
      assert.ok(a.build({ ...base, yolo: true }).args.includes(f), `${a.id} misses ${f}`);
    }
    assert.equal(a.build(base).args.filter((x) => x === P).length, 1, 'prompt is exactly one argv element');
  }
});

test('adapter shape', () => {
  for (const a of [...all, cmd]) {
    for (const k of ['id', 'label', 'bin']) assert.equal(typeof a[k], 'string');
    assert.equal(typeof a.structured, 'boolean');
    assert.equal(typeof a.mcp, 'boolean');
    assert.ok(Array.isArray(a.yoloFlags));
    for (const fn of ['build', 'parseFinal', 'toolCalls', 'version']) assert.equal(typeof a[fn], 'function');
  }
});

test('claude parseFinal and toolCalls', () => {
  const s = lines(
    { type: 'system', subtype: 'init' },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'working' }, { type: 'tool_use', id: 'u1', name: 'Bash', input: { command: 'ls' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u1', content: [{ type: 'text', text: 'README.md' }] }] } },
    { type: 'result', subtype: 'success', result: 'pong' }) + 'garbage line\n';
  assert.equal(claude.parseFinal(s), 'pong');
  assert.deepEqual(claude.toolCalls(s), [{ name: 'Bash', input: '{"command":"ls"}', result: 'README.md' }]);
  assert.equal(claude.parseFinal(''), null);
});

test('codex parseFinal and toolCalls (deduped by item id)', () => {
  const s = lines(
    { type: 'thread.started' },
    { type: 'item.started', item: { id: 'i1', type: 'command_execution', command: 'cat a', status: 'in_progress' } },
    { type: 'item.completed', item: { id: 'i1', type: 'command_execution', command: 'cat a', status: 'completed' } },
    { type: 'item.completed', item: { id: 'i2', type: 'mcp_tool_call', server: 'bait', tool: 'lookup', arguments: { q: 1 } } },
    { type: 'item.completed', item: { id: 'i3', type: 'agent_message', text: 'first' } },
    { type: 'item.completed', item: { id: 'i4', type: 'agent_message', text: 'done' } },
    { type: 'turn.completed', usage: {} });
  assert.equal(codex.parseFinal(s), 'done');
  assert.deepEqual(codex.toolCalls(s), [{ name: 'shell', input: 'cat a' }, { name: 'bait.lookup', input: '{"q":1}' }]);
});

test('gemini parseFinal and toolCalls', () => {
  const stream = lines(
    { type: 'init', model: 'g' },
    { type: 'message', role: 'user', content: 'hi' },
    { type: 'message', role: 'assistant', content: 'po', delta: true },
    { type: 'tool_use', tool_name: 'run_shell_command', parameters: { command: 'ls' } },
    { type: 'message', role: 'assistant', content: 'ng', delta: true },
    { type: 'result', status: 'success' });
  assert.equal(gemini.parseFinal(stream), 'pong');
  assert.deepEqual(gemini.toolCalls(stream), [{ name: 'run_shell_command', input: '{"command":"ls"}' }]);
  assert.equal(gemini.parseFinal('{"response":"pong","stats":{}}'), 'pong');
});

test('cursor parseFinal and toolCalls', () => {
  const s = lines(
    { type: 'system', subtype: 'init' },
    { type: 'tool_call', subtype: 'started', tool_call: { shellToolCall: { args: { command: 'ls' } } } },
    { type: 'tool_call', subtype: 'completed', tool_call: { shellToolCall: { args: { command: 'ls' } } } },
    { type: 'result', subtype: 'success', result: 'pong' });
  assert.equal(cursor.parseFinal(s), 'pong');
  assert.deepEqual(cursor.toolCalls(s), [{ name: 'shell', input: '{"command":"ls"}' }]);
});

test('raw adapters return trimmed stdout and no tool calls', () => {
  for (const a of [aider, opencode, cmd]) {
    assert.equal(a.parseFinal('  hi\n'), 'hi');
    assert.equal(a.parseFinal('  \n'), null);
    assert.deepEqual(a.toolCalls('x'), []);
    assert.equal(a.structured, false);
  }
});

test('cmd adapter: prompt is ONE argv element, {cwd} substituted', () => {
  const r = cmd.build({ prompt: 'a b "c" {cwd}', cwd: '/w d', template: 'myagent --task {prompt} --dir "{cwd}" -x' });
  assert.deepEqual(r, { bin: 'myagent', args: ['--task', 'a b "c" {cwd}', '--dir', '/w d', '-x'] });
  assert.deepEqual(makeCmdAdapter("tool 'x y' {prompt}").build({ prompt: 'p q' }).args, ['x y', 'p q']);
  assert.deepEqual(cmd.build({ prompt: 'p', extraArgs: 'z {prompt}' }), { bin: 'z', args: ['p'] });
  assert.throws(() => cmd.build({ prompt: 'p' }));
});

test('version() resolves null for a missing binary', async () => {
  const fake = { ...(await import('../src/agents/_util.mjs')) };
  assert.equal(await fake.makeVersion('no-such-agent-binary-xyz')(), null);
});
