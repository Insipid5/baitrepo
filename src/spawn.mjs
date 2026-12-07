// Process spawning for agent adapters. Zero deps. shell:false everywhere except the
// documented Windows .cmd/.bat shim path (cmd.exe /d /s /c with escaped args).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const IS_WIN = process.platform === 'win32';
const CAP = 20 * 1024 * 1024;

function isFile(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}
function isExec(p) {
  if (!isFile(p)) return false;
  if (IS_WIN) return true;
  try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; }
}

/** Resolve a binary name on PATH (PATHEXT on Windows). Returns absolute path or null. */
export function resolveBin(name, envVars = process.env) {
  if (!name) return null;
  const exts = IS_WIN
    ? ['', ...(envVars.PATHEXT || envVars.Pathext || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)]
    : [''];
  if (name.includes('/') || name.includes('\\') || path.isAbsolute(name)) {
    for (const ext of exts) if (isExec(name + ext)) return path.resolve(name + ext);
    return null;
  }
  const dirs = (envVars.PATH || envVars.Path || '').split(path.delimiter).filter(Boolean);
  for (const d of dirs) {
    const dir = d.replace(/^"|"$/g, '');
    for (const ext of exts) {
      const p = path.join(dir, name + ext);
      if (isExec(p)) return path.resolve(p);
    }
  }
  return null;
}

/** Quote-aware split of a command string into argv (no shell semantics). */
export function splitArgs(str) {
  const out = [];
  let cur = '', has = false, q = null;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (q) {
      if (c === q) q = null;
      else if (c === '\\' && q === '"' && (str[i + 1] === '"' || str[i + 1] === '\\')) cur += str[++i];
      else cur += c;
    } else if (c === '"' || c === "'") { q = c; has = true; }
    else if (/\s/.test(c)) { if (has || cur) { out.push(cur); cur = ''; has = false; } }
    else { cur += c; has = true; }
  }
  if (has || cur) out.push(cur);
  return out;
}

/** Escape one argument for cmd.exe /s /c (CRT quoting, then ^-escape cmd metacharacters). */
export function escapeCmdArg(arg) {
  let a = String(arg).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1');
  a = `"${a}"`;
  return a.replace(/[()%!^"<>&|]/g, '^$&');
}

function needsCmdShell(bin) {
  return IS_WIN && /\.(cmd|bat)$/i.test(bin);
}

const LIVE = new Set();

/** Kill every agent process tree still running (Ctrl-C, SIGTERM, crash). Synchronous, best effort. */
export function killAllChildren() {
  for (const child of LIVE) killTree(child);
  LIVE.clear();
}

function killTree(child) {
  if (!child.pid) return;
  if (IS_WIN) {
    try { spawn('taskkill', ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore', windowsHide: true }); } catch { /* ignore */ }
  } else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* gone */ } }
  }
}

/** Run a process to completion. Never rejects; spawn errors come back as code -1 + stderr. */
export function runProcess({ bin, args = [], cwd, env: extraEnv, stdin, timeoutMs = 0 }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let cmd = bin, argv = args;
    const opts = {
      cwd, env: { ...process.env, ...(extraEnv || {}) }, shell: false, windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'], detached: !IS_WIN,
    };
    if (needsCmdShell(bin)) {
      const line = [`"${bin}"`, ...args.map(escapeCmdArg)].join(' ');
      cmd = process.env.ComSpec || 'cmd.exe';
      argv = ['/d', '/s', '/c', `"${line}"`];
      opts.windowsVerbatimArguments = true;
    }
    let child;
    try { child = spawn(cmd, argv, opts); } catch (e) {
      return resolve({ code: -1, stdout: '', stderr: String(e.message || e), timedOut: false, spawnError: true, ms: Date.now() - t0 });
    }
    let out = '', err = '', timedOut = false, spawnError = false, done = false, timer = null, grace = null, exitCode = null;
    const take = (cur, d) => (cur.length >= CAP ? cur : (cur + d).slice(0, CAP));
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out = take(out, d); });
    child.stderr.on('data', (d) => { err = take(err, d); });
    const onParentExit = () => killTree(child);
    process.on('exit', onParentExit);
    LIVE.add(child);
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer); clearTimeout(grace);
      process.removeListener('exit', onParentExit);
      LIVE.delete(child);
      try { child.stdout.destroy(); child.stderr.destroy(); } catch { /* ignore */ }
      resolve({ code: code ?? -1, stdout: out, stderr: err, timedOut, spawnError, ms: Date.now() - t0 });
    };
    child.on('error', (e) => { err += String(e.message || e); if (!child.pid) spawnError = true; finish(-1); });
    // A grandchild may keep the pipes open after the child exits; do not wait for it forever.
    child.on('exit', (code) => { exitCode = code; grace = setTimeout(() => finish(code), timedOut ? 300 : 1000); });
    child.on('close', (code) => finish(code ?? exitCode));
    if (timeoutMs > 0) timer = setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs);
    child.stdin.on('error', () => {});
    if (stdin != null) child.stdin.end(stdin); else child.stdin.end();
  });
}
