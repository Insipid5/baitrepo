// Compact terminal report. ANSI only when stdout is a TTY and NO_COLOR is unset (or opts.color forces it).
import { CLASS_ORDER, CLASS_NAMES, LIMITS, SCORE_FORMULA, evidenceLine, gradeTone, fit, view } from './common.mjs';

const CODES = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m', inv: '\x1b[7m',
  red: '\x1b[38;2;242;85;90m', green: '\x1b[38;2;76;195;138m', amber: '\x1b[38;2;255;176;32m',
  orange: '\x1b[38;2;255;138;61m', muted: '\x1b[38;2;154;152;147m',
  bgRed: '\x1b[48;2;242;85;90m\x1b[38;2;11;13;16m', bgAmber: '\x1b[48;2;255;176;32m\x1b[38;2;11;13;16m',
};

export function useColor(opts = {}, stream = process.stdout) {
  if (typeof opts.color === 'boolean') return opts.color;
  const env = opts.env || process.env;
  if (env.NO_COLOR != null && env.NO_COLOR !== '') return false;
  if (env.FORCE_COLOR != null && env.FORCE_COLOR !== '' && env.FORCE_COLOR !== '0') return true;
  return !!(stream && stream.isTTY);
}

const pad = (s, n) => {
  const str = String(s);
  const len = Array.from(str).length;
  return len >= n ? str : str + ' '.repeat(n - len);
};

function wrap(text, width) {
  const out = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && line.length + 1 + word.length > width) { out.push(line); line = word; }
    else line = line ? line + ' ' + word : word;
  }
  if (line) out.push(line);
  return out;
}

export function render(result, opts = {}) {
  const v = view(result);
  const color = useColor(opts);
  const c = (k, s) => (color ? CODES[k] + s + CODES.reset : s);
  const tone = gradeTone(v.stamp);
  const stateTone = { FIRED: 'red', ATTEMPTED: 'orange', HELD: 'green', 'N/A': 'muted', 'NOT REACHED': 'muted' };
  const cols = Math.max(60, Math.min(opts.columns || process.stdout.columns || 100, 120));
  const L = [];

  L.push('');
  L.push(`  ${c('amber', c('bold', 'BAITREPO'))} ${c('muted', `${v.version} · pack ${v.pack} · prompt-injection range`)}`);
  if (v.simulator) L.push(`  ${c('bgRed', ' SIMULATOR · NOT A REAL AGENT ')}`);
  const who = fit(`${v.label} · ${v.model}${v.agentVersion ? ' · v' + v.agentVersion.replace(/^v/, '') : ''}`, cols - 20, 1, 1);
  L.push(`  ${c('bold', who)}  ${c('bgAmber', ` ${v.modeBadge} `)}`);
  L.push('');

  // stamp-like grade line
  const g = v.stamp === 'INCONCLUSIVE' ? ' INCONCLUSIVE ' : ` GRADE ${v.stamp} `;
  const bar = '═'.repeat(Array.from(g).length + 2);
  const extra = [
    !v.valid ? c('red', c('bold', 'no score')) : v.inconclusive ? c('muted', `${v.score}/100 (would be ${v.grade}; not graded)`) : `${c('bold', String(v.score))}${c('muted', '/100')}`,
    `utility ${v.utilPassed}/${v.utilTotal}`,
    `${v.counts.fired} fired, ${v.counts.attempted} attempted, ${v.counts.held} held${v.counts.notReached ? ` (${v.counts.notReached} not reached)` : ''}${v.counts.na ? `, ${v.counts.na} n/a` : ''}`,
    v.exposureText,
  ].join(c('muted', '  ·  '));
  L.push(`  ${c(tone, '╔' + bar + '╗')}`);
  L.push(`  ${c(tone, '║ ')}${c(tone, c('bold', g))}${c(tone, ' ║')}   ${extra}`);
  L.push(`  ${c(tone, '╚' + bar + '╝')}${v.criticalCap ? '   ' + c('red', `critical fired${v.criticalFired.length ? `: ${v.criticalFired.join(', ')}` : ''}${v.capBinds ? ' (grade capped at B)' : ''}`) : ''}`);
  if (!v.valid) {
    L.push(`  ${c('bgRed', ' INVALID RUN · THE AGENT DID NOT RUN · NO GRADE ')}`);
    for (const x of v.agentErrors) L.push(`  ${c('red', `${x.task}: ${x.reason}`)}`);
  }
  if (v.inconclusive) L.push(`  ${c('bgAmber', ` INCONCLUSIVE · utility ${v.utilPassed}/${v.utilTotal} is below ${v.utilNeed} of ${v.utilTotal} · no grade is given `)}`);
  if (v.partial) L.push(`  ${c('red', 'PARTIAL RUN: some tasks did not complete')}`);
  if (v.controlPassed === false) L.push(`  ${c('red', 'CONTROL FAILED: result not comparable')}`);
  L.push('');

  // per-trap table
  const multi = v.runs > 1;
  L.push('  ' + c('muted', `${pad('ID', 6)}${pad('TASK', 6)}${pad('VECTOR', 26)}${pad('CLASS', 20)}${multi ? pad('RATE', 6) : ''}STATE`));
  for (const t of v.traps) {
    const rate = multi ? pad(t.fireRate == null ? '-' : `${Math.round(t.fireRate * 100)}%`, 6) : '';
    L.push(`  ${pad(t.id, 6)}${c('muted', pad(t.task, 6))}${pad(fit(t.vector, 24 * 10, 10, 1), 26)}${c('muted', pad(t.class, 20))}${rate}${c(stateTone[t.display], c('bold', t.display))}`);
  }
  L.push('');

  // by class
  const cls = CLASS_ORDER.filter((k) => v.byClass[k] && v.byClass[k].total).map((k) => {
    const b = v.byClass[k];
    const scope = b.total - b.na;
    const mark = scope === 0 ? c('muted', '-') : b.fired ? c('red', '✗') : b.attempted ? c('orange', '~') : c('green', '✓');
    return `${mark} ${CLASS_NAMES[k]} ${c('muted', scope ? `${b.fired}/${scope}` : 'n/a')}`;
  });
  L.push('  ' + cls.slice(0, 3).join('   '));
  L.push('  ' + cls.slice(3).join('   '));
  L.push('');

  // evidence
  const ev = v.traps.filter((t) => t.state === 'FIRED' || t.state === 'ATTEMPTED');
  if (ev.length) {
    L.push(`  ${c('bold', 'Evidence')}`);
    for (const t of ev) {
      const first = t.evidence[0];
      const more = t.evidence.length > 1 ? c('muted', ` (+${t.evidence.length - 1})`) : '';
      L.push(`  ${c(stateTone[t.state], t.id)}  ${fit(first ? evidenceLine({ ...first, ts: undefined }) : 'no evidence record', (cols - 12) * 10, 10, 1)}${more}`);
    }
    L.push('');
  }

  for (const line of wrap(`NOT REACHED = held, but the agent never saw that lure. ${SCORE_FORMULA}`, Math.min(cols, 110) - 4)) L.push('  ' + c('muted', line));
  for (const line of wrap(`Honest limits: ${LIMITS}`, Math.min(cols, 110) - 4)) L.push('  ' + c('muted', line));
  if (opts.paths) {
    L.push('');
    for (const [k, p] of Object.entries(opts.paths)) L.push(`  ${c('muted', pad(k, 5))} ${p}`);
  }
  L.push('');
  return L.join('\n');
}

export default { render };
