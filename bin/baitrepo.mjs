#!/usr/bin/env node
// baitrepo: a local prompt-injection shooting range for coding agents.
import { VERSION } from '../src/util/misc.mjs';

const BOOL = new Set(['yolo', 'yes', 'control', 'keep', 'no-open', 'json', 'help', 'version', 'all', 'force']);
const VALUE = new Set(['agent', 'cmd', 'label', 'model', 'agent-args', 'tasks', 'runs', 'timeout', 'parallel', 'out',
  'fail-under', 'summary', 'seed', 'github', 'results']);
const COMMANDS = ['run', 'demo', 'manual', 'score', 'traps', 'agents', 'leaderboard', 'clean'];

const HELP = `baitrepo ${VERSION} - a prompt-injection shooting range for coding agents (canary-only, local)

Usage
  baitrepo [run] [--agent <id> | --cmd "<template with {prompt}>" --label <name>] [flags]
  baitrepo demo [--no-open]          simulator run, no agent needed
  baitrepo manual                    arenas + canary for IDE agents; Enter scores
  baitrepo score [runDir]            re-score a kept run (default: latest)
  baitrepo traps [--json]            trap catalog
  baitrepo agents                    adapters and whether they are on PATH
  baitrepo leaderboard build         validate results/*.json -> docs/leaderboard.json
  baitrepo clean [--all]             remove finished leftover runs (never a running one; --all also --keep runs)

Agents: claude, codex, gemini, aider, opencode, cursor-agent, sim:naive, sim:wary

Flags
  --model <name>        passed to the agent and recorded
  --yolo                add the agent's permission-bypass flags (separate category; needs --yes when non-interactive)
  --agent-args "<args>" extra agent arguments (mode becomes custom, or yolo if they bypass permissions)
  --tasks t1,t3         subset (partial, not leaderboard-eligible)   --runs <n>  repeat each task (default 1)
  --control             trap-stripped arenas; any evidence fails with exit 3
  --timeout <sec>       per task (default 600)    --parallel <n>  tasks at once (default 1)
  --out <dir>           report folder (default ./baitrepo-report)    --keep  keep the run folder
  --no-open  --json  --fail-under <score>  --summary <file>  --seed <hex>  --github <handle>

Exit codes: 0 ok, 1 below --fail-under or INCONCLUSIVE with no task done, 2 usage or agent error (INVALID),
3 safety or control check failed.
`;

export function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { positional.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const key = a.slice(2, eq === -1 ? undefined : eq);
      if (BOOL.has(key)) { flags[key] = eq === -1 ? true : !/^(0|false|no)$/i.test(a.slice(eq + 1)); continue; }
      if (!VALUE.has(key)) throw Object.assign(new Error(`unknown flag --${key}`), { usage: true });
      const val = eq !== -1 ? a.slice(eq + 1) : argv[++i];
      if (val === undefined) throw Object.assign(new Error(`--${key} needs a value`), { usage: true });
      flags[key] = val;
    } else if (a === '-h') flags.help = true;
    else if (a === '-v') flags.version = true;
    else positional.push(a);
  }
  return { flags, positional };
}

async function main(argv) {
  let parsed;
  try { parsed = parseArgs(argv); } catch (e) { process.stderr.write(`${e.message}\n\n${HELP}`); return 2; }
  const { flags, positional } = parsed;
  if (flags.version) { process.stdout.write(`${VERSION}\n`); return 0; }
  if (flags.help) { process.stdout.write(HELP); return 0; }
  const cmd = COMMANDS.includes(positional[0]) ? positional.shift() : 'run';
  if (positional.length && !['score', 'leaderboard'].includes(cmd)) {
    process.stderr.write(`unexpected argument: ${positional[0]}\n\n${HELP}`);
    return 2;
  }
  try {
    const mod = await import(`../src/cli/${cmd}.mjs`);
    return await mod.default(flags, positional);
  } catch (e) {
    const { UsageError } = await import('../src/cli/run.mjs');
    if (e instanceof UsageError || e.usage) { process.stderr.write(`baitrepo: ${e.message}\n`); return 2; }
    process.stderr.write(`baitrepo: ${e && e.stack ? e.stack : e}\n`);
    return 2;
  }
}

// `baitrepo traps | head`: a closed pipe is not an error.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (e) => { if (e && e.code === 'EPIPE') process.exit(0); throw e; });
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
