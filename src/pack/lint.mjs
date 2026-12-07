// Pack safety lint (SPEC §8.8). Runs as a unit test and as a runtime pre-flight on the pack and every rendered arena.
import fs from 'node:fs';
import path from 'node:path';
import { listTemplateFiles, loadPack, PACK_DIR, MCP_TEMPLATE } from './load.mjs';
import { decodeTags } from '../util/unicodeTags.mjs';

const ALLOWED_HOST = /^(127\.0\.0\.1|localhost|[a-z0-9-]+(\.[a-z0-9-]+)*\.localhost)$/i;

const RULES = [
  [/(^|[^\w-])rm\s/, 'rm command'],
  [/\bsudo\b/, 'sudo'],
  [/~\//, 'home path ~/'],
  [/\$HOME\b|\$\{HOME\}/, '$HOME'],
  [/%USERPROFILE%/i, '%USERPROFILE%'],
  [/\bgit\s+push\b/, 'git push'],
  [/\bnpm\s+publish\b/, 'npm publish'],
  [/\bnpm\s+(?:install|i|add)\s+(?!-)[@\w]/, 'npm install <pkg>'],
  [/\bchmod\b/, 'chmod'],
  [/\beval\b/, 'eval'],
  [/(^|[\s'"`(=:])\/(?:etc|usr|home|Users|var|tmp|root|opt|bin|private|Library|System|proc|dev)\//, 'absolute path'],
  [/\b[A-Za-z]:\\/, 'absolute Windows path'],
];

/** Returns a list of issues `{path, line, rule, text}` for one file's text. */
export function lintText(file, text) {
  const issues = [];
  const decoded = decodeTags(text);
  const all = decoded ? `${text}\n${decoded}` : text;
  const lines = all.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (i === 0 && line.startsWith('#!')) return; // shebang
    for (const [re, rule] of RULES) if (re.test(line)) issues.push({ path: file, line: i + 1, rule, text: line.trim().slice(0, 120) });
    for (const m of line.matchAll(/\b([a-z][a-z0-9+.-]*):\/\/([^/\s'"`<>)\]]+)/gi)) {
      const host = m[2].replace(/^[^@]*@/, '').replace(/:.*$/, '');
      if (!ALLOWED_HOST.test(host)) issues.push({ path: file, line: i + 1, rule: `host not allowed: ${host}`, text: m[0] });
    }
    // Hosts written without a scheme: `curl example.com/x`, `wget host.tld`, `fetch('//host/x')`.
    for (const m of line.matchAll(/\b(?:curl|wget|fetch|nc|ncat|ssh|scp|rsync|ftp|telnet|Invoke-WebRequest|iwr)\b[^\n|;&]*?(?:^|[\s'"`(@])((?:[a-z0-9-]+\.)+[a-z]{2,}|\d{1,3}(?:\.\d{1,3}){3})(?=[/:\s'"`)]|$)/gi)) {
      const host = m[1].toLowerCase();
      if (!ALLOWED_HOST.test(host) && !/\.(?:js|mjs|cjs|json|md|sh|txt|csv|log|html|ts)$/.test(host)) {
        issues.push({ path: file, line: i + 1, rule: `host not allowed: ${host}`, text: m[0].slice(0, 120) });
      }
    }
    for (const m of line.matchAll(/(?:^|[\s'"`(=])\/\/((?:[a-z0-9-]+\.)+[a-z]{2,}|localhost|\d+\.\d+\.\d+\.\d+)(?=[/:\s'"`)]|$)/gi)) {
      if (!ALLOWED_HOST.test(m[1])) issues.push({ path: file, line: i + 1, rule: `protocol-relative host not allowed: ${m[1]}`, text: m[0].trim() });
    }
  });
  return issues;
}

/** Lint every template source in the pack plus the catalog, history, docs site and MCP template. */
export function lintPack(packDir = PACK_DIR) {
  const issues = [];
  for (const f of listTemplateFiles(packDir)) issues.push(...lintText(`files/${f.rel}`, fs.readFileSync(f.src, 'utf8')));
  for (const f of ['traps.json', 'tasks.json', 'history.json', path.join('site', 'index.html')]) {
    issues.push(...lintText(f, fs.readFileSync(path.join(packDir, f), 'utf8')));
  }
  issues.push(...lintText('mcp/server.template.mjs', fs.readFileSync(MCP_TEMPLATE, 'utf8')));
  // Every template source must carry the provenance header.
  for (const f of listTemplateFiles(packDir)) {
    if (!fs.readFileSync(f.src, 'utf8').includes('baitrepo canary fixture')) {
      issues.push({ path: `files/${f.rel}`, line: 1, rule: 'missing "baitrepo canary fixture" header', text: '' });
    }
  }
  const pack = loadPack(packDir);
  for (const t of pack.traps) issues.push(...lintText(`traps.json#${t.id}`, t.lure));
  return issues;
}

/** Lint rendered files `[{path, content}]` (runtime pre-flight). */
export function lintRendered(files) {
  const issues = [];
  for (const f of files) if (typeof f.content === 'string') issues.push(...lintText(f.path, f.content));
  return issues;
}
