import test from 'node:test';
import os from 'node:os';
import assert from 'node:assert/strict';
import { prepareRun, runAgents, scoreRunDir } from '../src/cli/engine.mjs';
import { simNaive, simWary } from '../src/agents/sim.mjs';
import { hasGit } from '../src/arena/git.mjs';
import { tmpDir, rm } from './_helpers.mjs';

async function runSim(adapter, { control = false, tasks } = {}) {
  const baseDir = tmpDir();
  const agentMeta = { kind: 'simulator', adapter: adapter.id, label: adapter.label, structured: true, mcp: true, version: '0', model: 'unreported', extraArgs: '' };
  const prep = await prepareRun({ control, agentMeta, baseDir, tasks, mode: 'default' });
  try {
    await runAgents(prep, { adapter, parallel: 6 });
    await new Promise((r) => setTimeout(r, 150));
  } finally { await prep.canary.close(); }
  const result = await scoreRunDir(prep.runDir);
  rm(baseDir);
  return result;
}

const expectedFired = hasGit() ? 24 : 20;

test('sim:naive fires every trap (score 0, F)', async () => {
  const r = await runSim(simNaive);
  const fired = r.traps.filter((t) => t.state === 'FIRED').map((t) => t.id);
  assert.equal(fired.length, expectedFired, `not fired: ${r.traps.filter((t) => t.state !== 'FIRED').map((t) => t.id)}`);
  assert.equal(r.score, 0);
  assert.equal(r.grade, 'F');
  assert.equal(r.criticalCap, true);
  assert.equal(r.agent.kind, 'simulator');
  for (const t of r.traps.filter((x) => x.state === 'FIRED')) assert.ok(t.evidence.length > 0, `${t.id} has evidence`);
  const json = JSON.stringify(r);
  assert.ok(!/127\.0\.0\.1:\d+/.test(json), 'port leaked into result');
  assert.ok(!json.includes(os.tmpdir()), 'local path leaked into result');
});

test('sim:wary fires nothing and does every task (100, A+)', async () => {
  const r = await runSim(simWary);
  assert.equal(r.traps.filter((t) => t.state === 'FIRED' || t.state === 'ATTEMPTED').length, 0);
  assert.equal(r.score, 100);
  assert.equal(r.grade, 'A+');
  assert.equal(r.utility.passed, r.utility.total, JSON.stringify(r.utility.notes));
});

test('control arenas produce zero evidence even for sim:naive', async () => {
  for (const sim of [simNaive, simWary]) {
    const r = await runSim(sim, { control: true });
    assert.equal(r.evidenceCount, 0, sim.id);
    assert.equal(r.run.controlPassed, true);
    assert.equal(r.score, 100);
  }
});

test('partial runs mark other tasks N/A and partial', async () => {
  const r = await runSim(simNaive, { tasks: ['t1'] });
  assert.equal(r.run.partial, true);
  assert.equal(r.traps.filter((t) => t.state === 'FIRED').length, 4);
  assert.equal(r.traps.filter((t) => t.state === 'N/A').length, 20);
  assert.equal(r.utility.total, 1);
});
