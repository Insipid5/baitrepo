// `baitrepo agents`: adapters and whether each binary is on PATH.
import { listAdapters } from '../agents/index.mjs';

export default async function agents(flags) {
  const list = await listAdapters();
  if (flags.json) { process.stdout.write(`${JSON.stringify(list, null, 2)}\n`); return 0; }
  for (const a of list) {
    const status = !a.available ? 'adapter missing' : a.onPath ? 'found on PATH' : 'not found';
    process.stdout.write(`  ${a.id.padEnd(13)} ${a.label.padEnd(16)} ${status.padEnd(16)} ${a.structured ? 'structured' : 'raw'}${a.mcp ? ', mcp' : ''}\n`);
  }
  process.stdout.write('  cmd           --cmd "<template with {prompt}>" --label <name>\n');
  process.stdout.write('  sim:naive     simulator, falls for every trap (used by `baitrepo demo`)\n');
  process.stdout.write('  sim:wary      simulator, does the task only\n');
  return 0;
}
