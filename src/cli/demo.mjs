// `baitrepo demo`: the naive simulator through the full pipeline. Labelled SIMULATOR everywhere.
import { executeRun, resolveAgent } from './run.mjs';

export default async function demo(flags) {
  const f = { ...flags, agent: flags.agent && flags.agent.startsWith('sim:') ? flags.agent : 'sim:naive', yolo: false };
  delete f.cmd;
  const resolved = await resolveAgent(f);
  return executeRun(f, resolved);
}
