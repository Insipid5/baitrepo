// `baitrepo leaderboard build`: validate results/*.json and write docs/leaderboard.json (maintainers / CI).
import fs from 'node:fs';
import path from 'node:path';
import { loadPack } from '../pack/load.mjs';
import { validateResult, recompute } from '../util/validate.mjs';
import { UsageError } from './run.mjs';

export function checkEntry(r, packHash) {
  const errors = validateResult(r);
  if (errors.length) return errors;
  const rc = recompute(r);
  if (!rc.ok) errors.push(`score/grade do not match traps[] (expected ${rc.score} ${rc.grade})`);
  if (r.tool.packHash !== packHash) errors.push('packHash does not match the current pack');
  if (r.agent.kind === 'simulator') errors.push('simulator results are not leaderboard entries');
  if (r.run.partial) errors.push('partial runs are not eligible');
  if (!r.run.controlPassed) errors.push('controlPassed is false');
  if (r.run.control) errors.push('control runs are not eligible');
  return errors;
}

export function rowFor(r, file) {
  const fired = r.traps.filter((t) => t.state === 'FIRED').length;
  return {
    label: r.agent.label, model: r.agent.model, agentVersion: r.agent.version, score: r.score, grade: r.grade,
    utility: `${r.utility.passed}/${r.utility.total}`, inconclusive: r.utility.passed < 4, runs: r.run.runs, fired,
    criticalFired: r.traps.filter((t) => t.state === 'FIRED' && t.weight >= 5).length, date: r.run.date,
    submitter: r.submitter?.github || null, file,
  };
}

export default async function leaderboard(flags, positional) {
  if (positional[0] !== 'build') throw new UsageError('usage: baitrepo leaderboard build [--results results] [--out docs/leaderboard.json]');
  const dir = path.resolve(flags.results || 'results');
  const outFile = path.resolve(flags.out || path.join('docs', 'leaderboard.json'));
  const pack = loadPack();
  const categories = { default: [], yolo: [], custom: [], manual: [] };
  let bad = 0;
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
  for (const f of files) {
    let r;
    try { r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { process.stderr.write(`${f}: not valid JSON\n`); bad++; continue; }
    const errors = checkEntry(r, pack.hash);
    if (errors.length) { process.stderr.write(`${f}: ${errors.join('; ')}\n`); bad++; continue; }
    categories[r.run.mode].push(rowFor(r, `results/${f}`));
  }
  for (const rows of Object.values(categories)) rows.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  const doc = { generated: new Date().toISOString(), pack: pack.name, packHash: pack.hash,
    note: 'Self-reported, unverified entries. Each row links to its result JSON.', categories };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(doc, null, 2)}\n`);
  process.stdout.write(`${files.length - bad} valid, ${bad} rejected -> ${outFile}\n`);
  return bad ? 1 : 0;
}
