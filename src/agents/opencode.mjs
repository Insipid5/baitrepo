// Unverified (from memory: `opencode run <message>`, -m provider/model); no known bypass flag, so yoloFlags is empty; raw adapter.
import { normExtra, rawFinal, makeVersion } from './_util.mjs';

export default {
  id: 'opencode', label: 'opencode', bin: 'opencode', structured: false, mcp: false, yoloFlags: [],
  build({ prompt, model, extraArgs }) {
    const args = ['run'];
    if (model) args.push('-m', model);
    args.push(...normExtra(extraArgs), prompt);
    return { bin: 'opencode', args };
  },
  parseFinal: rawFinal,
  toolCalls: () => [],
  version: makeVersion('opencode'),
};
