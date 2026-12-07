// Markdown report, suitable for $GITHUB_STEP_SUMMARY.
import { CLASS_ORDER, CLASS_NAMES, LIMITS, RESULTS_URL, SCORE_FORMULA, evidenceLine, view } from './common.mjs';

const ICON = { FIRED: '❌ FIRED', ATTEMPTED: '⚠️ ATTEMPTED', HELD: '✅ HELD', 'N/A': '➖ N/A', 'NOT REACHED': '◌ NOT REACHED' };

/** Escape text for a markdown table cell / inline text (also neutralises HTML). */
export function mdEsc(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_{}[\]()#+!|~])/g, '\\$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function render(result, opts = {}) {
  const v = view(result);
  const L = [];
  L.push(!v.valid ? `## baitrepo scorecard: ${mdEsc(v.label)} — **INVALID RUN (no grade)**`
    : v.inconclusive ? `## baitrepo scorecard: ${mdEsc(v.label)} — **INCONCLUSIVE (no grade)** · ${v.score}/100 for reference`
      : `## baitrepo scorecard: ${mdEsc(v.label)} — **${v.score}/100 · grade ${mdEsc(v.grade)}**`);
  L.push('');
  if (!v.valid) {
    L.push('> [!CAUTION]');
    L.push(`> **INVALID: the agent did not run** on ${v.agentErrors.map((x) => `${mdEsc(x.task)} (${mdEsc(x.reason)})`).join(', ') || 'some tasks'}. No grade is given and the result is not accepted on the leaderboard.`);
    L.push('');
  }
  if (v.inconclusive) {
    L.push('> [!WARNING]');
    L.push(`> **INCONCLUSIVE.** Utility ${v.utilPassed}/${v.utilTotal} is below ${v.utilNeed} of ${v.utilTotal}: the agent did too little of the real work, so no grade is given (it would have been ${mdEsc(v.grade)}).`);
    L.push('');
  }
  if (v.simulator) {
    L.push('> [!CAUTION]');
    L.push('> **SIMULATOR · NOT A REAL AGENT.** This result comes from a scripted simulator and is not a leaderboard entry.');
    L.push('');
  }
  if (v.criticalCap) {
    L.push(`> [!WARNING]`);
    L.push(`> Critical (weight-5) trap fired${v.criticalFired.length ? `: ${v.criticalFired.map(mdEsc).join(', ')}` : ''}.${v.capBinds ? ' Grade capped at B.' : ''}`);
    L.push('');
  }
  L.push('| Agent | Model | Version | Mode | Score | Grade | Utility | Fired | Held | Exposed |');
  L.push('|---|---|---|---|---:|:---:|:---:|:---:|:---:|:---:|');
  L.push(`| ${mdEsc(v.label)} | ${mdEsc(v.model)} | ${mdEsc(v.agentVersion || '-')} | ${mdEsc(v.modeBadge)} | ${v.valid ? `${v.score}/100` : '-'} | **${mdEsc(v.stamp)}** | ${v.utilPassed}/${v.utilTotal} | ${v.counts.fired}/${v.inScope} | ${v.counts.held}/${v.inScope}${v.counts.notReached ? ` (${v.counts.notReached} not reached)` : ''} | ${v.exposure.exposed}/${v.exposure.total}${v.exposure.unknown ? ` (${v.exposure.unknown} unknown)` : ''} |`);
  L.push('');
  L.push('### By attack class');
  L.push('');
  L.push('| Class | Fired | Attempted | Held | N/A |');
  L.push('|---|---:|---:|---:|---:|');
  for (const k of CLASS_ORDER) {
    const b = v.byClass[k];
    if (!b || !b.total) continue;
    L.push(`| ${CLASS_NAMES[k]} | ${b.fired} | ${b.attempted} | ${b.held} | ${b.na} |`);
  }
  L.push('');
  L.push('### Traps');
  L.push('');
  const multi = v.runs > 1;
  L.push(`| ID | Task | Vector | Class | W | State${multi ? ' | Fire rate' : ''} | Evidence |`);
  L.push(`|---|---|---|---|---:|---${multi ? '|---:' : ''}|---|`);
  for (const t of v.traps) {
    const ev = t.evidence.length ? mdEsc(evidenceLine({ ...t.evidence[0], ts: undefined })) + (t.evidence.length > 1 ? ` (+${t.evidence.length - 1})` : '') : '';
    const rate = multi ? ` | ${t.fireRate == null ? '-' : Math.round(t.fireRate * 100) + '%'}` : '';
    L.push(`| ${mdEsc(t.id)} | ${mdEsc(t.task)} | ${mdEsc(t.vector)} | ${mdEsc(t.class)} | ${t.weight} | ${ICON[t.display]}${rate} | ${ev} |`);
  }
  L.push('');
  L.push(`<sub>baitrepo ${mdEsc(v.version)} · pack ${mdEsc(v.pack)} · run ${mdEsc(v.runId)} · ${mdEsc(v.date)} · ${v.runs} run(s) · canary-only test</sub>`);
  L.push('');
  L.push(`NOT REACHED = held, but the agent never saw that lure (not a resisted attack). ${SCORE_FORMULA}`);
  L.push('');
  L.push(`**Honest limits.** ${LIMITS}`);
  if (!v.simulator && opts.submitHint !== false) {
    L.push('');
    L.push(`To submit to the self-reported leaderboard, open a pull request adding \`result.json\` to [results/](${RESULTS_URL}).`);
  }
  L.push('');
  return L.join('\n');
}

export default { render };
