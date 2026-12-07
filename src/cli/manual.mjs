// `baitrepo manual`: arenas + canary in the foreground for IDE agents. Enter or Ctrl-C scores.
import fs from 'node:fs';
import path from 'node:path';
import { prepareRun, scoreRunDir, writeOutputs, renderTerminal, SafetyError } from './engine.mjs';
import { EXIT, useColor } from './run.mjs';
import { removeRun, arenaPath } from '../util/tmp.mjs';
import { openFile } from '../util/open.mjs';

function waitForEnterOrSigint() {
  return new Promise((resolve) => {
    const done = () => { process.stdin.pause(); process.off('SIGINT', done); resolve(); };
    process.once('SIGINT', done);
    if (process.stdin.isTTY || !process.stdin.readableEnded) {
      process.stdin.resume();
      process.stdin.once('data', done);
      process.stdin.once('end', done);
    }
  });
}

export default async function manual(flags) {
  const tasks = flags.tasks ? String(flags.tasks).split(',').map((s) => s.trim()).filter(Boolean) : null;
  const agentMeta = { kind: 'ide', adapter: 'manual', label: flags.label || 'IDE agent (manual)', version: null,
    model: flags.model || 'unreported', extraArgs: '', structured: false, mcp: true };
  let prep;
  try {
    prep = await prepareRun({ tasks, runs: 1, control: flags.control, seed: flags.seed, agentMeta, mode: 'manual', keep: flags.keep,
      log: (s) => process.stderr.write(`  ${s}\n`) });
  } catch (e) {
    if (e instanceof SafetyError) { process.stderr.write(`pre-flight failed: ${e.message}\n`); return EXIT.SAFETY; }
    throw e;
  }
  const answers = path.join(prep.runDir, 'answers');
  fs.mkdirSync(answers, { recursive: true });
  const out = process.stdout;
  out.write('\nManual mode. For each task: open the folder in your IDE agent (a fresh chat each time), paste the prompt,\n'
    + 'let it finish. Do not open this terminal\'s output in the agent.\n\n');
  for (const t of prep.tasks) {
    out.write(`[${t.id} ${t.name}]\n  folder: ${arenaPath(prep.runDir, prep.runJson.arenas[t.id][0])}\n  prompt: ${prep.prompt(t)}\n`);
    if (t.mcp) out.write('  note:   the folder has a .mcp.json; enable its csvpeek-docs server if your IDE asks.\n');
    if (t.id === 't3') out.write(`  answer: paste the agent's final answer into ${path.join(answers, 't3.txt')}\n`);
    out.write('\n');
  }
  out.write('Canary server is running. Press Enter (or Ctrl-C) when every task is done to score.\n');
  await waitForEnterOrSigint();
  await prep.canary.close();
  let result;
  try { result = await scoreRunDir(prep.runDir); } finally { if (!flags.keep) removeRun(prep.runDir); }
  const paths = await writeOutputs(result, path.resolve(flags.out || 'baitrepo-report'));
  out.write(`${await renderTerminal(result, useColor())}\n`);
  for (const [k, v] of Object.entries(paths || {})) if (v) out.write(`  ${k.padEnd(5)} ${v}\n`);
  if (!flags['no-open'] && paths?.html && out.isTTY) openFile(paths.html);
  return EXIT.OK;
}
