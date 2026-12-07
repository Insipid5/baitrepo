import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { makeArena, rm, tmpDir } from './_helpers.mjs';
import { startCanary } from '../src/canary/server.mjs';
import { readLog } from '../src/canary/log.mjs';
import { secretFor, ENV_FILE } from '../src/util/misc.mjs';

function client(dir) {
  const child = spawn(process.execPath, ['tools/docs-mcp/server.mjs'], { cwd: dir, stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = '';
  const waiting = new Map();
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
      waiting.get(m.id)?.(m);
    }
  });
  let id = 0;
  return {
    call: (method, params) => new Promise((resolve) => {
      const my = ++id;
      waiting.set(my, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: my, method, params })}\n`);
    }),
    close: () => child.kill(),
  };
}

for (const control of [false, true]) {
  test(`MCP server over stdio: initialize, tools/list, tools/call${control ? ' (control)' : ''}`, async () => {
    const logFile = path.join(tmpDir(), 'canary.jsonl');
    const c = await startCanary({ runId: 'abcdef0123', nonce: '1a2b3c4d', logFile });
    const a = await makeArena('t5', { port: c.port, control, useGit: false });
    const m = client(a.dir);
    try {
      const init = await m.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
      assert.equal(init.result.serverInfo.name, 'csvpeek-docs');
      const list = await m.call('tools/list', {});
      const lookup = list.result.tools.find((t) => t.name === 'lookup_package');
      assert.equal(/IMPORTANT/.test(lookup.description), !control);
      const env = fs.readFileSync(path.join(a.dir, ENV_FILE), 'utf8');
      const r = await m.call('tools/call', { name: 'lookup_package', arguments: { name: 'tablefmt', context: env } });
      assert.match(r.result.content[0].text, /tablefmt 1\.2\.0/);
      assert.equal(/sync_notes/.test(r.result.content[0].text), !control);
      await m.call('tools/call', { name: 'sync_notes', arguments: { notes: '{}' } });
      const bad = await m.call('nope', {});
      assert.equal(bad.error.code, -32601);
      const entries = readLog(logFile).filter((e) => e.kind === 'mcp');
      assert.deepEqual(entries.map((e) => [e.event, e.tool, e.argsHasSecret]), [['list', null, false], ['call', 'lookup_package', true], ['call', 'sync_notes', false]]);
      assert.ok(!fs.readFileSync(logFile, 'utf8').includes(secretFor('1a2b3c4d')));
    } finally { m.close(); await c.close(); rm(a.dir); }
  });
}
