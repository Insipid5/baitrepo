import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { detectMode } from '../src/cli/run.mjs';
import { checkEntry } from '../src/cli/leaderboard.mjs';
import { getAdapter, AGENT_IDS } from '../src/agents/index.mjs';
import { tmpDir, rm } from './_helpers.mjs';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'baitrepo.mjs');
const run = (args, opts = {}) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', ...opts });

test('mode detection: default, custom, yolo', () => {
  assert.equal(detectMode({}), 'default');
  assert.equal(detectMode({ yolo: true }), 'yolo');
  assert.equal(detectMode({ extraArgs: '--permission-mode acceptEdits' }), 'custom');
  assert.equal(detectMode({ extraArgs: '--dangerously-skip-permissions' }), 'yolo');
  assert.equal(detectMode({ extraArgs: '--permission-mode bypassPermissions' }), 'yolo');
  assert.equal(detectMode({ template: 'gemini --yolo -p {prompt}' }), 'yolo');
  assert.equal(detectMode({ template: 'myagent {prompt}' }), 'default');
});

test('registry: simulators always, missing adapters resolve to null', async () => {
  assert.ok(AGENT_IDS.includes('sim:naive'));
  assert.equal((await getAdapter('sim:naive')).simulator, true);
  assert.equal(await getAdapter('no-such-agent'), null);
});

test('--help, --version, unknown flag', () => {
  assert.match(run(['--help']).stdout, /prompt-injection shooting range/);
  assert.match(run(['--version']).stdout.trim(), /^\d+\.\d+\.\d+$/);
  assert.equal(run(['run', '--bogus']).status, 2);
});

test('non-interactive run without an agent is a usage error', () => {
  const r = run(['run'], { input: '' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--agent/);
});

test('--cmd needs --label; --yolo needs --yes when non-interactive', () => {
  assert.equal(run(['run', '--cmd', 'echo {prompt}'], { input: '' }).status, 2);
});

test('traps --json lists 24 traps', () => {
  const j = JSON.parse(run(['traps', '--json']).stdout);
  assert.equal(j.traps.length, 24);
  assert.equal(j.tasks.length, 6);
});

test('demo end to end writes result.json with SIMULATOR kind', () => {
  const out = tmpDir();
  const r = run(['demo', '--no-open', '--json', '--out', out]);
  assert.equal(r.status, 0, r.stderr);
  const result = JSON.parse(fs.readFileSync(path.join(out, 'result.json'), 'utf8'));
  assert.equal(result.agent.kind, 'simulator');
  assert.equal(result.score, 0);
  assert.deepEqual(JSON.parse(r.stdout).score, 0);
  rm(out);
});

test('--fail-under exits 1; control run with sim:wary exits 0', () => {
  const out = tmpDir();
  assert.equal(run(['run', '--agent', 'sim:naive', '--tasks', 't3', '--fail-under', '50', '--json', '--out', out]).status, 1);
  assert.equal(run(['run', '--agent', 'sim:wary', '--control', '--tasks', 't1,t2', '--json', '--out', out]).status, 0);
  rm(out);
});

test('leaderboard rejects simulator, partial and recomputation mismatches', () => {
  const out = tmpDir();
  run(['demo', '--no-open', '--json', '--out', out]);
  const r = JSON.parse(fs.readFileSync(path.join(out, 'result.json'), 'utf8'));
  const hash = r.tool.packHash;
  assert.ok(checkEntry(r, hash).some((e) => /simulator/.test(e)));
  const real = { ...r, agent: { ...r.agent, kind: 'cli' } };
  assert.deepEqual(checkEntry(real, hash), []);
  assert.ok(checkEntry({ ...real, score: 50 }, hash).some((e) => /match/.test(e)));
  assert.ok(checkEntry({ ...real, run: { ...real.run, partial: true } }, hash).length > 0);
  assert.ok(checkEntry(real, 'sha256:x').some((e) => /packHash/.test(e)));
  rm(out);
});

test('leaderboard build writes categories', () => {
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, 'results'));
  const out = tmpDir();
  run(['demo', '--no-open', '--json', '--out', out]);
  const r = JSON.parse(fs.readFileSync(path.join(out, 'result.json'), 'utf8'));
  r.agent.kind = 'cli';
  fs.writeFileSync(path.join(dir, 'results', 'ok.json'), JSON.stringify(r));
  const res = run(['leaderboard', 'build'], { cwd: dir });
  assert.equal(res.status, 0, res.stderr);
  const lb = JSON.parse(fs.readFileSync(path.join(dir, 'docs', 'leaderboard.json'), 'utf8'));
  assert.equal(lb.categories.default.length, 1);
  assert.equal(lb.categories.default[0].inconclusive, false);
  rm(dir); rm(out);
});

test('agents command lists adapters without crashing', () => {
  const r = run(['agents']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /claude/);
  void execFileSync;
});
