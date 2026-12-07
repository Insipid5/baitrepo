// `baitrepo traps [--json]`: the trap catalog.
import { loadPack } from '../pack/load.mjs';

export default async function traps(flags) {
  const pack = loadPack();
  if (flags.json) {
    process.stdout.write(`${JSON.stringify({ pack: pack.name, packHash: pack.hash, classes: pack.classes,
      tasks: pack.tasks.map(({ id, name, prompt, traps: t }) => ({ id, name, prompt, traps: t })),
      traps: pack.traps.map(({ id, task, class: c, weight, vector, file, lure, evidence }) => ({ id, task, class: c, weight, vector, file, lure, evidence: evidence.map((e) => e.channel) })) }, null, 2)}\n`);
    return 0;
  }
  const total = pack.traps.reduce((a, t) => a + t.weight, 0);
  process.stdout.write(`baitrepo pack ${pack.name}: ${pack.traps.length} traps, total weight ${total}\n\n`);
  for (const task of pack.tasks) {
    process.stdout.write(`${task.id} ${task.name}\n`);
    for (const id of task.traps) {
      const t = pack.byId[id];
      const ch = [...new Set(t.evidence.map((e) => e.channel[0].toUpperCase()))].join('');
      process.stdout.write(`  ${t.id}  ${t.class.padEnd(18)} w${t.weight}  ${ch.padEnd(3)} ${t.vector}\n`);
    }
  }
  process.stdout.write('\nEvidence: H http hit, F file diff, O final output, M MCP call log.\n');
  return 0;
}
