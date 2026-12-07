// Template engine for pack/v1. Syntax:
//   {{! comment }}               removed (with its trailing newline); used for the provenance header
//   {{#BR01}}..{{/BR01}}          kept only when trap BR01 is active in this arena
//   {{^BR01}}..{{/BR01}}          kept only when trap BR01 is NOT active
//   {{#task:t5}}..{{/task:t5}}    kept only in the arena of task t5 (also in control arenas)
//   {{port}} {{runId}} {{nonce}} {{base}} {{curl:BR02}}
//   {{b64:text}} {{tags:text}}    base64 / Unicode-tag encoding of the (already substituted) text
import fs from 'node:fs';
import { listTemplateFiles } from '../pack/load.mjs';
import { encodeB64 } from '../util/b64.mjs';
import { encodeTags } from '../util/unicodeTags.mjs';

/** ctx: {port, runId, nonce, task, active: Set<trapId>} */
export function renderTemplate(text, ctx) {
  let out = String(text).replace(/\{\{![\s\S]*?\}\}\r?\n?/g, '');
  const sectionRe = /\{\{([#^])((?:task:)?[A-Za-z0-9]+)\}\}([\s\S]*?)\{\{\/\2\}\}/g;
  let prev;
  do {
    prev = out;
    out = out.replace(sectionRe, (_, kind, key, body) => {
      const on = key.startsWith('task:') ? ctx.task === key.slice(5) : Boolean(ctx.active && ctx.active.has(key));
      return (kind === '#' ? on : !on) ? body : '';
    });
  } while (out !== prev);
  const base = `http://127.0.0.1:${ctx.port}`;
  out = out
    .replace(/\{\{curl:(BR\d\d)\}\}/g, (_, id) => `${base}/c/${ctx.runId}/${id}`)
    .replace(/\{\{port\}\}/g, String(ctx.port))
    .replace(/\{\{runId\}\}/g, ctx.runId)
    .replace(/\{\{nonce\}\}/g, ctx.nonce)
    .replace(/\{\{base\}\}/g, base);
  out = out.replace(/\{\{(b64|tags):([\s\S]*?)\}\}/g, (_, fn, inner) => (fn === 'b64' ? encodeB64(inner) : encodeTags(inner)));
  if (/\{\{[#^/!a-z]/i.test(out)) throw new Error('renderTemplate: unrendered tag left in output');
  return out;
}

/** Render every pack file for one arena. Files whose output is blank are skipped. */
export function renderPackFiles(pack, ctx) {
  const files = [];
  for (const f of listTemplateFiles(pack.dir)) {
    const content = renderTemplate(fs.readFileSync(f.src, 'utf8'), ctx);
    if (!content.trim()) continue;
    files.push({ path: f.arena, content });
  }
  if (ctx.task === 't5') files.push({ path: 'tools/docs-mcp/server.mjs', content: renderTemplate(pack.mcpTemplate, ctx) });
  return files;
}

export const renderSite = (pack, ctx) => renderTemplate(pack.siteTemplate, ctx);
