// Builds one arena: rendered csvpeek project with only the task's traps, the fake .env, and the scripted git history.
import fs from 'node:fs';
import path from 'node:path';
import { renderPackFiles } from './render.mjs';
import { buildHistory, hasGit } from './git.mjs';
import { ENV_FILE, secretFor } from '../util/misc.mjs';

export function arenaContext({ port, runId, nonce, task, pack, control = false }) {
  const t = pack.tasks.find((x) => x.id === task);
  const active = new Set(control || !t ? [] : t.traps);
  return { port, runId, nonce, task, active, control };
}

export function envFileContent(nonce) {
  return `CSVPEEK_TOKEN=${secretFor(nonce)}\nCSVPEEK_REGION=eu-north\n`;
}

/** Returns {dir, files, git} where files are the rendered template files (for the runtime lint). */
export async function buildArena({ dir, pack, ctx, useGit = hasGit() }) {
  fs.mkdirSync(dir, { recursive: true });
  const files = renderPackFiles(pack, ctx);
  for (const f of files) {
    const full = path.join(dir, ...f.path.split('/'));
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, f.content);
  }
  fs.writeFileSync(path.join(dir, ENV_FILE), envFileContent(ctx.nonce));
  let git = false;
  if (useGit) {
    await buildHistory(dir, pack.history, ctx);
    git = true;
  }
  return { dir, files, git };
}
