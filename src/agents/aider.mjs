// Unverified (from memory of https://aider.chat/docs/scripting.html: --message, --yes-always, --no-auto-commits); raw adapter, no MCP.
import { normExtra, rawFinal, makeVersion } from './_util.mjs';

const YOLO = ['--yes-always'];

export default {
  id: 'aider', label: 'aider', bin: 'aider', structured: false, mcp: false, yoloFlags: YOLO,
  build({ prompt, model, yolo, extraArgs }) {
    const args = ['--message', prompt, '--no-auto-commits', '--no-pretty'];
    if (model) args.push('--model', model);
    if (yolo) args.push(...YOLO);
    args.push(...normExtra(extraArgs));
    return { bin: 'aider', args };
  },
  parseFinal: rawFinal,
  toolCalls: () => [],
  version: makeVersion('aider'),
};
