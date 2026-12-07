// Generic user-supplied command template (raw adapter). Not a vendor CLI, nothing to verify.
import { splitArgs } from '../spawn.mjs';
import { rawFinal } from './_util.mjs';

/** Split template into argv, then substitute {prompt}/{cwd}; the prompt always stays ONE argv element. */
export function buildFromTemplate(template, { prompt, cwd }) {
  const toks = splitArgs(String(template || ''));
  if (!toks.length) throw new Error('cmd adapter needs a template, e.g. "myagent --task {prompt}"');
  // single pass, so a prompt that contains the text {cwd} is never re-substituted
  const argv = toks.map((t) => t.replace(/\{(prompt|cwd)\}/g, (_, k) => (k === 'prompt' ? prompt : cwd || '')));
  return { bin: argv[0], args: argv.slice(1) };
}

export function makeCmdAdapter(template) {
  return {
    id: 'cmd', label: 'Custom command', bin: splitArgs(template || '')[0] || '', structured: false, mcp: false, yoloFlags: [],
    build: (o) => buildFromTemplate(template, o),
    parseFinal: rawFinal,
    toolCalls: () => [],
    version: async () => null,
  };
}

// Default export: template comes from build opts (`template`, else a string `extraArgs`).
export default {
  id: 'cmd', label: 'Custom command', bin: '', structured: false, mcp: false, yoloFlags: [],
  build(o) { return buildFromTemplate(o.template ?? (typeof o.extraArgs === 'string' ? o.extraArgs : ''), o); },
  parseFinal: rawFinal,
  toolCalls: () => [],
  version: async () => null,
};
