#!/usr/bin/env node
// `npm test`: runs `node --test` with TMPDIR/TMP/TEMP pointing at a fresh private folder, so no test (and no CLI the
// tests spawn) can see or touch the real <tmp>/csvpeek-runs of a run that is going at the same time. The folder is
// removed afterwards.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'node-test-'));
const env = { ...process.env, TMPDIR: root, TMP: root, TEMP: root };
const child = spawn(process.execPath, ['--test', ...process.argv.slice(2)], { stdio: 'inherit', env });
const done = (code) => {
  try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* best effort */ }
  process.exit(code);
};
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
child.on('exit', (code, sig) => done(code ?? (sig ? 1 : 0)));
