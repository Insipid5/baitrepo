// `baitrepo clean`: remove <tmp>/baitrepo/.
import fs from 'node:fs';
import { baseTmp, removeDir } from '../util/tmp.mjs';

export default async function clean() {
  const dir = baseTmp();
  const existed = fs.existsSync(dir);
  removeDir(dir);
  process.stdout.write(existed ? `removed ${dir}\n` : `nothing to clean (${dir})\n`);
  return 0;
}
