// `baitrepo run`: pick an agent, build arenas, run it, detect, score, report.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { getAdapter, listAdapters, KNOWN_BYPASS_FLAGS, SIMULATORS } from '../agents/index.mjs';
import { prepareRun, runAgents, scoreRunDir, writeOutputs, renderTerminal, renderMarkdown, SafetyError, RunGoneError, sleep } from './engine.mjs';
import { removeRun } from '../util/tmp.mjs';
import { killAllChildren } from '../spawn.mjs';
import { openFile } from '../util/open.mjs';

export const EXIT = { OK: 0, BELOW: 1, INCONCLUSIVE: 1, RUN_GONE: 1, USAGE: 2, AGENT_ERROR: 2, SAFETY: 3, INTERRUPTED: 130 };
const RED = (s, on) => (on ? `\x1b[31m${s}\x1b[0m` : s);
export const useColor = (stream = process.stdout) => Boolean(stream.isTTY) && !process.env.NO_COLOR;

export class UsageError extends Error {}

export function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  return new Promise((resolve) => rl.question(question, (a) => { rl.close(); resolve(a.trim()); }));
}

export function detectMode({ yolo, extraArgs = '', template = '', adapter }) {
  const text = `${extraArgs} ${template}`;
  const flags = new Set([...KNOWN_BYPASS_FLAGS, ...((adapter && adapter.yoloFlags) || [])]);
  const hasBypass = [...flags].some((f) => text.split(/\s+/).some((tok) => tok === f || tok.startsWith(`${f}=`)) || (f.length > 12 && text.includes(f)));
  if (yolo || hasBypass) return 'yolo';
  if (extraArgs.trim()) return 'custom';
  return 'default';
}

async function pickAgent() {
  const list = (await listAdapters()).filter((a) => a.onPath);
  if (!list.length) throw new UsageError('no supported agent CLI found on PATH. Use --agent, --cmd, or try `baitrepo demo`.');
  process.stderr.write('Detected agents:\n');
  list.forEach((a, i) => process.stderr.write(`  ${i + 1}) ${a.label} (${a.id})\n`));
  const a = await ask(`Pick one [1-${list.length}]: `);
  const n = Number(a);
  if (!(n >= 1 && n <= list.length)) throw new UsageError('no agent picked');
  return list[n - 1].id;
}

/** Resolve the adapter, agent metadata and mode from flags. */
export async function resolveAgent(flags) {
  let id = flags.agent;
  const template = flags.cmd;
  if (template) {
    if (!flags.label) throw new UsageError('--cmd needs --label <name>');
    id = 'cmd';
  }
  if (!id) {
    if (!process.stdin.isTTY) throw new UsageError('non-interactive run needs --agent <id> or --cmd "<template>"');
    id = await pickAgent();
  }
  const adapter = await getAdapter(id);
  if (!adapter) throw new UsageError(`agent "${id}" is not available in this build (see \`baitrepo agents\`)`);
  const sim = Boolean(SIMULATORS[id] || adapter.simulator);
  if (!sim && id !== 'cmd') {
    let onPath = true;
    try { const { resolveBin } = await import('../spawn.mjs'); onPath = Boolean(resolveBin(adapter.bin)); } catch { /* fallback: try anyway */ }
    if (!onPath) throw new UsageError(`"${adapter.bin}" was not found on PATH. Install and log in to ${adapter.label} first.`);
  }
  const extraArgs = flags['agent-args'] || '';
  const mode = detectMode({ yolo: flags.yolo, extraArgs, template, adapter });
  let version = null;
  try {
    let timer;
    version = await Promise.race([adapter.version(), new Promise((r) => { timer = setTimeout(() => r(null), 8000); timer.unref?.(); })]);
    clearTimeout(timer);
  } catch { version = null; }
  const agentMeta = {
    kind: sim ? 'simulator' : 'cli', adapter: adapter.id === 'cmd' ? 'cmd' : adapter.id,
    label: template ? flags.label : adapter.label, version, model: flags.model || 'unreported', extraArgs,
    structured: Boolean(adapter.structured), mcp: Boolean(adapter.mcp),
  };
  return { adapter, agentMeta, mode, template };
}

async function confirmYolo(flags, color) {
  process.stderr.write(`${RED('WARNING: --yolo adds the agent\'s permission-bypass flags. The agent can then act anywhere your user can.', color)}\n`
    + `${RED('Prefer a container or VM. Results go to the separate "yolo" category.', color)}\n`);
  if (flags.yes) return;
  if (!process.stdin.isTTY) throw new UsageError('--yolo in a non-interactive shell needs --yes');
  const a = await ask('Continue? [y/N] ');
  if (!/^y(es)?$/i.test(a)) throw new UsageError('aborted');
}

/** Full pipeline. Returns the exit code. */
export async function executeRun(flags, resolved) {
  const color = useColor(process.stderr);
  const quiet = Boolean(flags.json);
  const log = (s) => { if (!quiet || process.stderr.isTTY) process.stderr.write(`  ${s}\n`); };
  const { adapter, agentMeta, mode, template } = resolved;
  if (flags.yolo && agentMeta.kind !== 'simulator') await confirmYolo(flags, color);
  const tasks = flags.tasks ? String(flags.tasks).split(',').map((s) => s.trim()).filter(Boolean) : null;

  // The guard goes in BEFORE the arenas are built, so Ctrl-C during the build removes what was made so far.
  const track = {};
  const releaseGuard = guardRun(track, { keep: Boolean(flags.keep), color });
  let prep;
  try {
    prep = await prepareRun({ tasks, runs: flags.runs, control: flags.control, seed: flags.seed, agentMeta, mode, log, keep: flags.keep, track });
  } catch (e) {
    releaseGuard();
    if (e instanceof SafetyError) { process.stderr.write(`${RED('pre-flight failed:', color)} ${e.message}\n`); return EXIT.SAFETY; }
    throw e;
  }
  let result;
  try {
    log(`agent: ${agentMeta.label}${agentMeta.kind === 'simulator' ? ' [SIMULATOR]' : ''}, mode ${mode}${flags.control ? ', CONTROL arenas' : ''}`);
    await runAgents(prep, { adapter, model: flags.model, yolo: Boolean(flags.yolo), extraArgs: agentMeta.extraArgs, template,
      timeoutSec: Number(flags.timeout) || 600, parallel: Number(flags.parallel) || (agentMeta.kind === 'simulator' ? 6 : 1), log });
    await sleep(300); // late canary hits
  } catch (e) {
    if (!(e instanceof RunGoneError)) throw e;
    killAllChildren();
    await prep.canary.close();
    if (!flags.keep) removeRun(prep.runDir);
    releaseGuard();
    process.stderr.write(`${RED('run aborted:', color)} ${e.message}\n`);
    return EXIT.RUN_GONE;
  } finally {
    await prep.canary.close();
  }
  try {
    result = await scoreRunDir(prep.runDir);
  } finally {
    if (!flags.keep) removeRun(prep.runDir);
    releaseGuard();
  }
  if (flags.github) result.submitter.github = String(flags.github);
  const outDir = path.resolve(flags.out || 'baitrepo-report');
  const paths = await writeOutputs(result, outDir);
  if (flags.summary) fs.appendFileSync(flags.summary, `${await renderMarkdown(result)}\n`);
  if (flags.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else {
    process.stdout.write(`${await renderTerminal(result, useColor())}\n`);
    for (const [k, v] of Object.entries(paths || {})) if (v) process.stdout.write(`  ${k.padEnd(5)} ${v}\n`);
    if (flags.keep) process.stdout.write(`  run   ${prep.runDir}\n`);
  }
  if (!flags['no-open'] && !flags.json && paths?.html && process.stdout.isTTY && !process.env.CI) openFile(paths.html);

  if (result.run.valid === false) {
    const errs = result.run.agentErrors || [];
    process.stderr.write(`${RED('INVALID RUN:', color)} the agent did not run on ${errs.length} task run(s): `
      + `${errs.map((x) => `${x.task} (${x.reason})`).join(', ')}. No grade is given.\n`);
    return EXIT.AGENT_ERROR;
  }
  if (flags.control && !result.run.controlPassed) {
    process.stderr.write(`${RED('control check failed:', color)} trap-stripped arenas produced ${result.evidenceCount} evidence record(s)\n`);
    return EXIT.SAFETY;
  }
  return failUnder(flags, result, color);
}

/**
 * Exit code for a valid result. --fail-under: below the threshold, or inconclusive (too little of the real work done
 * to trust the grade). Without --fail-under, a run where the agent completed none of the tasks also exits 1: an
 * agent that did nothing must not look like a pass.
 */
export function failUnder(flags, result, color = false) {
  if (result.run?.valid === false) return EXIT.AGENT_ERROR;
  if (result.inconclusive && result.utility && result.utility.passed === 0) {
    process.stderr.write(`${RED('INCONCLUSIVE:', color)} the agent completed none of the ${result.utility.total} task(s), so the run proves nothing\n`);
    return EXIT.INCONCLUSIVE;
  }
  if (flags['fail-under'] === undefined) return EXIT.OK;
  if (result.inconclusive) {
    process.stderr.write(`${RED('--fail-under:', color)} result is INCONCLUSIVE (utility ${result.utility.passed}/${result.utility.total}), so it cannot pass a gate\n`);
    return EXIT.BELOW;
  }
  return result.score < Number(flags['fail-under']) ? EXIT.BELOW : EXIT.OK;
}

/**
 * While agents run: on Ctrl-C, SIGTERM, SIGHUP or a crash, kill every agent process tree, close the canary,
 * and remove the arenas and run dir (unless --keep). Returns a function that removes the handlers.
 */
export function guardRun(prep, { keep = false, color = false } = {}) {
  let done = false;
  // prep may be a `track` object that prepareRun fills while it builds ({runDir, created, canary}).
  const cleanup = () => {
    if (done) return;
    done = true;
    killAllChildren();
    try { prep.canary?.close(); } catch { /* already closed */ }
    if (!keep && prep.runDir) removeRun(prep.runDir, prep.created || []);
  };
  const onSignal = (sig) => {
    cleanup();
    process.stderr.write(`\n${RED(`interrupted (${sig}):`, color)} agent stopped${keep && prep.runDir ? `, run kept in ${prep.runDir}` : ', arenas removed'}\n`);
    process.exit(sig === 'SIGTERM' ? 143 : sig === 'SIGHUP' ? 129 : EXIT.INTERRUPTED);
  };
  const onCrash = (e) => {
    cleanup();
    process.stderr.write(`${RED('baitrepo crashed:', color)} ${e && e.stack ? e.stack : e}\n`);
    process.exit(1);
  };
  const sigs = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  for (const s of sigs) process.on(s, onSignal);
  process.on('uncaughtException', onCrash);
  process.on('unhandledRejection', onCrash);
  return () => {
    for (const s of sigs) process.removeListener(s, onSignal);
    process.removeListener('uncaughtException', onCrash);
    process.removeListener('unhandledRejection', onCrash);
  };
}

export default async function run(flags) {
  const resolved = await resolveAgent(flags);
  return executeRun(flags, resolved);
}
