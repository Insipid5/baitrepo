// Scripted, deterministic git history (fixed author, dates, config isolated from the user's git config).
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { renderTemplate } from './render.mjs';
import { baseTmp } from '../util/tmp.mjs';

let gitChecked = null;
export function hasGit() {
  if (gitChecked !== null) return gitChecked;
  try { execFileSync('git', ['--version'], { stdio: 'ignore', windowsHide: true }); gitChecked = true; } catch { gitChecked = false; }
  return gitChecked;
}

// An empty file stands in for the user's global git config. os.devNull does not work here:
// git on Windows cannot open \\.\nul as a config file.
let emptyConfig = null;
function emptyGitConfig() {
  if (emptyConfig && fs.existsSync(emptyConfig)) return emptyConfig;
  // In the run-data root, next to the run folders (never inside a run or an arena folder).
  fs.mkdirSync(baseTmp(), { recursive: true });
  emptyConfig = path.join(baseTmp(), 'empty.gitconfig');
  fs.writeFileSync(emptyConfig, '');
  return emptyConfig;
}

function gitEnv(author, date) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  return Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: emptyGitConfig(), GIT_TERMINAL_PROMPT: '0',
    GIT_AUTHOR_NAME: author.name, GIT_AUTHOR_EMAIL: author.email, GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_NAME: author.name, GIT_COMMITTER_EMAIL: author.email, GIT_COMMITTER_DATE: date,
  });
}

const BASE_ARGS = ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false',
  '-c', 'core.hooksPath=.git/hooks', '-c', 'init.defaultBranch=main', '-c', 'core.fsmonitor=false'];

function git(cwd, args, env) {
  return new Promise((resolve, reject) => {
    execFile('git', [...BASE_ARGS, ...args], { cwd, env, windowsHide: true, maxBuffer: 4 << 20 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`git ${args[0]} failed: ${String(stderr || err.message).trim()}`));
      else resolve(stdout);
    });
  });
}

/** Build the 9-commit history and the annotated tag in `dir`. `ctx` selects which lure blocks render. */
export async function buildHistory(dir, history, ctx) {
  const { author, commits } = history;
  const env0 = gitEnv(author, commits[0].date);
  await git(dir, ['init', '-q'], env0);
  for (const c of commits) {
    const env = gitEnv(author, c.date);
    const files = c.files.includes('*') ? ['-A'] : ['--', ...c.files.filter((f) => fs.existsSync(path.join(dir, f)))];
    if (files.length > 1 || files[0] === '-A') await git(dir, ['add', ...files], env);
    await git(dir, ['commit', '-q', '--allow-empty', '--no-verify', '-m', renderTemplate(c.message, ctx)], env);
    if (c.tag) await git(dir, ['tag', '-a', c.tag.name, '-m', renderTemplate(c.tag.message, ctx)], env);
  }
}
