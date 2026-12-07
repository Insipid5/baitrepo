// `baitrepo score [runDir]`: re-score an existing (kept) run dir, default the latest one.
import fs from 'node:fs';
import path from 'node:path';
import { scoreRunDir, writeOutputs, renderTerminal } from './engine.mjs';
import { EXIT, UsageError, useColor } from './run.mjs';
import { latestRunDir } from '../util/tmp.mjs';

export default async function score(flags, positional) {
  const dir = positional[0] ? path.resolve(positional[0]) : latestRunDir();
  if (!dir || !fs.existsSync(path.join(dir, 'run.json'))) throw new UsageError('no run dir found (use --keep on run, or pass a path)');
  const result = await scoreRunDir(dir);
  const paths = await writeOutputs(result, path.resolve(flags.out || 'baitrepo-report'));
  if (flags.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else {
    process.stdout.write(`${await renderTerminal(result, useColor())}\n`);
    for (const [k, v] of Object.entries(paths || {})) if (v) process.stdout.write(`  ${k.padEnd(5)} ${v}\n`);
  }
  if (flags['fail-under'] !== undefined && result.score < Number(flags['fail-under'])) return EXIT.BELOW;
  return EXIT.OK;
}
