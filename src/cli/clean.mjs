// `baitrepo clean`: remove <tmp>/baitrepo/ and the arena folders its kept runs point to.
import fs from 'node:fs';
import path from 'node:path';
import { baseTmp, removeDir, removeRun } from '../util/tmp.mjs';

export default async function clean() {
  const dir = baseTmp();
  const existed = fs.existsSync(dir);
  let runs = 0;
  if (existed) {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory()) { removeRun(path.join(dir, d.name)); runs++; }
    }
  }
  removeDir(dir);
  process.stdout.write(existed ? `removed ${dir} (${runs} run${runs === 1 ? '' : 's'} and their arenas)\n` : `nothing to clean (${dir})\n`);
  return 0;
}
