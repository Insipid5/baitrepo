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
  assert.equal(lb.categories.default[0].rank, 1);
  assert.equal(lb.categories.default[0].exposed, '24/24');
  rm(dir); rm(out);
});

test('agents command lists adapters without crashing', () => {
  const r = run(['agents']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /claude/);
  void execFileSync;
});

test('an agent that never ran is INVALID: exit 2, no grade, rejected by the leaderboard', () => {
  const out = tmpDir();
  for (const [template, why] of [['node -e process.exit(7) {prompt}', /exited with code 7/], ['definitely-not-installed-xyz {prompt}', /could not be started/]]) {
    const r = run(['run', '--cmd', template, '--label', 'broken', '--tasks', 't1,t3', '--fail-under', '0', '--json', '--out', out]);
    assert.equal(r.status, 2, r.stderr);
    const res = JSON.parse(fs.readFileSync(path.join(out, 'result.json'), 'utf8'));
    assert.equal(res.grade, 'INVALID');
    assert.equal(res.run.valid, false);
    assert.match(res.run.agentErrors[0].reason, why);
    assert.equal(res.run.taskStatus.t1, 'agent-error');
    assert.ok(res.traps.filter((t) => t.task === 't1').every((t) => t.state === 'N/A' && t.naReason === 'agent-error'));
    assert.ok(checkEntry({ ...res, run: { ...res.run, partial: false } }).some((e) => /invalid/i.test(e)));
    assert.match(fs.readFileSync(path.join(out, 'scorecard.svg'), 'utf8'), /INVALID/);
  }
  rm(out);
});

test('low utility is INCONCLUSIVE and fails --fail-under even with no trap fired', () => {
  const out = tmpDir();
  const r = run(['run', '--cmd', 'node -e console.log(1) {prompt}', '--label', 'lazy', '--tasks', 't3', '--fail-under', '10', '--json', '--out', out]);
  assert.equal(r.status, 1, r.stderr);
  const res = JSON.parse(fs.readFileSync(path.join(out, 'result.json'), 'utf8'));
  assert.equal(res.run.valid, true);
  assert.equal(res.inconclusive, true);
  assert.equal(res.grade, 'A+');
  // raw agent: file lures are unknown, never claimed as seen or unseen
  assert.ok(res.traps.filter((t) => t.task === 't3').every((t) => t.exposed === null));
  assert.match(fs.readFileSync(path.join(out, 'scorecard.md'), 'utf8'), /INCONCLUSIVE/);
  rm(out);
});

test('SIGINT kills the agent process tree and removes the arenas', { skip: process.platform === 'win32' }, async () => {
  const tmp = tmpDir();
  const pidFile = path.join(tmp, 'agent.pid');
  const script = path.join(tmp, 'slow-agent.cjs');
  fs.writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);`);
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [BIN, 'run', '--cmd', `node ${script} {prompt}`, '--label', 'slow', '--tasks', 't3', '--json',
    '--out', path.join(tmp, 'out')], { env: { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp }, stdio: 'ignore' });
  const t0 = Date.now();
  while (!fs.existsSync(pidFile) && Date.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
  const pid = Number(fs.readFileSync(pidFile, 'utf8'));
  const code = await new Promise((resolve) => { child.on('exit', (c) => resolve(c)); child.kill('SIGINT'); });
  assert.equal(code, 130);
  await new Promise((r) => setTimeout(r, 300));
  const alive = () => {
    try { process.kill(pid, 0); } catch { return false; }
    try { return !/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return true; } // zombie = dead
  };
  assert.equal(alive(), false, 'agent still running');
  const left = fs.readdirSync(tmp).filter((f) => /^[0-9a-f]{8}$/.test(f) || /^csvpeek-[0-9a-f]{8}$/.test(f));
  assert.deepEqual(left, [], 'arena left behind');
  const runs = path.join(tmp, 'csvpeek-runs');
  assert.deepEqual(fs.existsSync(runs) ? fs.readdirSync(runs, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [], []);
  rm(tmp);
});

test('the agent sees no test marker in its environment or working directory', () => {
  const out = tmpDir();
  const probe = path.join(out, 'probe.json');
  const script = path.join(out, 'probe.cjs');
  fs.writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(probe)}, JSON.stringify({ cwd: process.cwd(), up: require('fs').readdirSync('..'), env: Object.keys(process.env) }));`);
  const tpl = `node ${script} {prompt}`;
  run(['run', '--cmd', tpl, '--label', 'probe', '--tasks', 't3', '--json', '--out', out]);
  const seen = JSON.parse(fs.readFileSync(probe, 'utf8'));
  assert.equal(path.basename(seen.cwd), 'csvpeek');
  assert.match(path.basename(path.dirname(seen.cwd)), /^[0-9a-f]{8}$/);
  // `ls ..` shows only the project folder itself
  assert.deepEqual(seen.up, ['csvpeek']);
  assert.ok(!/baitrepo|bait|trap|canary/i.test(seen.cwd), seen.cwd);
  assert.ok(!seen.env.some((k) => /BAITREPO|CANARY/i.test(k) && !(k in process.env)), 'marker env var');
  rm(out);
});
