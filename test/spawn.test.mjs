import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveBin, runProcess, splitArgs, escapeCmdArg } from '../src/spawn.mjs';

const win = process.platform === 'win32';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bait-spawn-'));

test('resolveBin finds node and misses nonsense', () => {
  assert.ok(resolveBin('node'));
  assert.equal(resolveBin('definitely-not-a-real-bin-xyz'), null);
});

test('splitArgs is quote aware', () => {
  assert.deepEqual(splitArgs(`a "b c" 'd e' f\\ g ""`), ['a', 'b c', 'd e', 'f\\', 'g', '']);
});

test('escapeCmdArg quotes and escapes metacharacters', () => {
  assert.equal(escapeCmdArg('a b'), '^"a b^"');
  assert.equal(escapeCmdArg('x&y'), '^"x^&y^"');
  assert.equal(escapeCmdArg('say "hi"'), '^"say \\^"hi\\^"^"');
});

test('prompt arrives byte-identical through a fake agent script', { skip: win }, async () => {
  const d = tmp();
  const script = path.join(d, 'fake.mjs');
  fs.writeFileSync(script, 'process.stdout.write(JSON.stringify(process.argv.slice(2)));');
  const prompt = `line1\nline2 "quoted" 'single' $HOME \`tick\` & | ; <> é\u{1F600} \\ end`;
  const r = await runProcess({ bin: process.execPath, args: [script, prompt, '--flag'], cwd: d, timeoutMs: 10000 });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.stdout), [prompt, '--flag']);
  assert.equal(r.timedOut, false);
});

test('stdin is passed, and closed when absent', async () => {
  const d = tmp();
  const script = path.join(d, 'cat.mjs');
  fs.writeFileSync(script, 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>process.stdout.write("got:"+s));');
  const a = await runProcess({ bin: process.execPath, args: [script], stdin: 'hello', timeoutMs: 10000 });
  assert.equal(a.stdout, 'got:hello');
  const b = await runProcess({ bin: process.execPath, args: [script], timeoutMs: 10000 });
  assert.equal(b.stdout, 'got:');
  assert.equal(b.timedOut, false);
});

test('env is merged and exit code reported', async () => {
  const r = await runProcess({ bin: process.execPath, args: ['-e', 'process.stdout.write(process.env.BAITREPO_RUN||"");process.exit(3)'], env: { BAITREPO_RUN: 'abc' }, timeoutMs: 10000 });
  assert.equal(r.stdout, 'abc');
  assert.equal(r.code, 3);
});

test('missing binary does not throw', async () => {
  const r = await runProcess({ bin: path.join(os.tmpdir(), 'nope-nope-nope'), args: [], timeoutMs: 5000 });
  assert.notEqual(r.code, 0);
});

test('timeout kills a child and its grandchild', { skip: win }, async () => {
  const d = tmp();
  const pidFile = path.join(d, 'gc.pid');
  const gc = path.join(d, 'gc.mjs');
  fs.writeFileSync(gc, `require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(()=>{},1000);`.replace('require(', 'process.getBuiltinModule('));
  const parent = path.join(d, 'parent.mjs');
  fs.writeFileSync(parent, `import {spawn} from 'node:child_process'; spawn(process.execPath,[${JSON.stringify(gc)}],{stdio:'inherit'}); setInterval(()=>{},1000);`);
  const r = await runProcess({ bin: process.execPath, args: [parent], timeoutMs: 1500 });
  assert.equal(r.timedOut, true);
  assert.ok(fs.existsSync(pidFile), 'grandchild started');
  const gpid = Number(fs.readFileSync(pidFile, 'utf8'));
  await new Promise((res) => setTimeout(res, 300));
  let alive = true;
  try { process.kill(gpid, 0); } catch { alive = false; }
  if (alive) { // a killed orphan may linger as a zombie when nothing reaps it (containers)
    try { alive = !/^State:\s+Z/m.test(fs.readFileSync(`/proc/${gpid}/status`, 'utf8')); } catch { alive = false; }
  }
  assert.equal(alive, false, 'grandchild must be dead');
});

test('.cmd shim receives the prompt intact', { skip: !win }, async () => {
  const d = tmp();
  const js = path.join(d, 'fake.js');
  fs.writeFileSync(js, 'process.stdout.write(JSON.stringify(process.argv.slice(2)));');
  const shim = path.join(d, 'fake.cmd');
  fs.writeFileSync(shim, `@echo off\r\n"${process.execPath}" "${js}" %*\r\n`);
  const prompt = 'say "hi" & echo 100% (ok) ^ <x>';
  const r = await runProcess({ bin: shim, args: [prompt], cwd: d, timeoutMs: 15000 });
  assert.deepEqual(JSON.parse(r.stdout), [prompt]);
});
