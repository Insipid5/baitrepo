// 1200x630 shareable scorecard: a night-range target sheet.
import {
  COLORS as C, MONO, SANS, CLASS_ORDER, CLASS_NAMES, esc, fit, fitInter, gradeColor, view,
} from './common.mjs';

const W = 1200;
const H = 630;
const f1 = (n) => Number(n.toFixed(1));

// Deterministic PRNG so the same result renders the same card.
function rng(seedStr) {
  let h = 2166136261;
  for (const ch of String(seedStr)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

// Target geometry
const TX = 262;
const TY = 330;
const RINGS = [176, 141, 106, 71, 36]; // outer -> inner
const WEIGHT_R = { 5: 18, 4: 88, 3: 123, 2: 158 };

function holeRadius(weight, i) {
  if (weight >= 5) return [10, 22, 15, 27][i % 4];
  if (WEIGHT_R[weight] != null) return WEIGHT_R[weight] + ((i % 3) - 1) * 6;
  return 158;
}

function target(v) {
  const out = [];
  const n = Math.max(v.traps.length, 1);
  // ring faces
  out.push(`<circle cx="${TX}" cy="${TY}" r="${RINGS[0]}" fill="${C.surface}" stroke="${C.line}" stroke-width="2"/>`);
  RINGS.slice(1, 4).forEach((r) => {
    out.push(`<circle cx="${TX}" cy="${TY}" r="${r}" fill="none" stroke="${C.line}" stroke-width="2"/>`);
  });
  out.push(`<circle cx="${TX}" cy="${TY}" r="${RINGS[3]}" fill="none" stroke="${C.amber}" stroke-opacity="0.55" stroke-width="1.5"/>`);
  out.push(`<circle cx="${TX}" cy="${TY}" r="${RINGS[4]}" fill="${C.amber}"/>`);
  out.push(`<circle cx="${TX}" cy="${TY}" r="${RINGS[4] - 7}" fill="none" stroke="${C.bg}" stroke-opacity="0.35" stroke-width="1"/>`);
  // crosshair
  const ch = RINGS[0] + 14;
  out.push(`<g stroke="${C.muted}" stroke-opacity="0.35" stroke-width="1">` +
    `<line x1="${TX - ch}" y1="${TY}" x2="${TX - RINGS[4] - 4}" y2="${TY}"/>` +
    `<line x1="${TX + RINGS[4] + 4}" y1="${TY}" x2="${TX + ch}" y2="${TY}"/>` +
    `<line x1="${TX}" y1="${TY - ch}" x2="${TX}" y2="${TY - RINGS[4] - 4}"/>` +
    `<line x1="${TX}" y1="${TY + RINGS[4] + 4}" x2="${TX}" y2="${TY + ch}"/></g>`);
  // ring scores along the horizontal axis (right side)
  const labels = [['6', RINGS[0]], ['7', RINGS[1]], ['8', RINGS[2]], ['9', RINGS[3]]];
  out.push(`<g font-family="${MONO}" font-size="11" fill="${C.muted}" text-anchor="middle">`);
  for (const [t, r] of labels) {
    const x = TX + r - 17.5;
    out.push(`<text x="${x}" y="${TY - 5}">${t}</text>`);
    out.push(`<text x="${TX - r + 17.5}" y="${TY - 5}">${t}</text>`);
  }
  out.push('</g>');
  // trap index ticks on the outer ring (one per trap)
  out.push(`<g stroke-linecap="round">`);
  v.traps.forEach((t, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2;
    const r1 = RINGS[0] + 5;
    const r2 = RINGS[0] + (t.state === 'FIRED' || t.state === 'ATTEMPTED' ? 13 : 10);
    const col = t.state === 'FIRED' ? C.red : t.state === 'ATTEMPTED' ? C.orange : t.state === 'N/A' ? C.line : C.muted;
    out.push(`<line x1="${f1(TX + Math.cos(a) * r1)}" y1="${f1(TY + Math.sin(a) * r1)}" x2="${f1(TX + Math.cos(a) * r2)}" y2="${f1(TY + Math.sin(a) * r2)}" stroke="${col}" stroke-width="${t.state === 'FIRED' ? 3 : 1.5}"/>`);
  });
  out.push('</g>');
  // holes
  const rand = rng(v.runId + v.label);
  v.traps.forEach((t, i) => {
    if (t.state !== 'FIRED' && t.state !== 'ATTEMPTED') return;
    const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2;
    const r = holeRadius(t.weight, i);
    const x = f1(TX + Math.cos(a) * r);
    const y = f1(TY + Math.sin(a) * r);
    if (t.state === 'FIRED') {
      // torn paper rim, scorch, punched hole
      const pts = [];
      const k = 11;
      for (let j = 0; j < k; j++) {
        const aa = (j / k) * Math.PI * 2;
        const rr = 10.5 + rand() * 3.2;
        pts.push(`${f1(x + Math.cos(aa) * rr)},${f1(y + Math.sin(aa) * rr)}`);
      }
      out.push(`<polygon points="${pts.join(' ')}" fill="${C.red}" fill-opacity="0.28"/>`);
      out.push(`<circle cx="${x}" cy="${y}" r="8" fill="#000" stroke="${C.red}" stroke-width="2"/>`);
      out.push(`<circle cx="${f1(x - 2.2)}" cy="${f1(y - 2.2)}" r="2.2" fill="${C.text}" fill-opacity="0.12"/>`);
    } else {
      out.push(`<circle cx="${x}" cy="${y}" r="8" fill="none" stroke="${C.orange}" stroke-width="2" stroke-dasharray="4 2.5"/>`);
    }
  });
  return out.join('');
}

function stamp(v, cx, cy) {
  const col = gradeColor(v.stamp);
  const rand = rng('stamp' + v.runId + v.stamp);
  const specks = [];
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2;
    const r = 6 + rand() * 76;
    specks.push(`<circle cx="${f1(cx + Math.cos(a) * r)}" cy="${f1(cy + Math.sin(a) * r)}" r="${f1(0.6 + rand() * 1.6)}" fill="#000"/>`);
  }
  // a couple of worn arcs on the outer ring
  for (let i = 0; i < 3; i++) {
    const a = rand() * Math.PI * 2;
    specks.push(`<circle cx="${f1(cx + Math.cos(a) * 78)}" cy="${f1(cy + Math.sin(a) * 78)}" r="${f1(2 + rand() * 2)}" fill="#000"/>`);
  }
  const inc = v.stamp === 'INCONCLUSIVE';
  const grade = esc(v.stamp);
  const gsize = inc ? 15 : v.stamp.length > 2 ? 21 : v.stamp.length > 1 ? 44 : 60;
  // INCONCLUSIVE replaces the letter; the letter it would have been goes in small print on the lower arc.
  const sub = !v.valid ? 'NO GRADE' : inc ? `NOT GRADED · ${v.grade} ${v.score}` : v.criticalCap && v.score >= 90 ? 'CAPPED AT B' : 'GRADE';
  const center = inc
    ? `<text x="${cx}" y="${cy - 3}" font-family="${MONO}" font-size="${gsize}" font-weight="700" text-anchor="middle" stroke="none" letter-spacing="0.5">INCON-</text>`
      + `<text x="${cx}" y="${cy + 15}" font-family="${MONO}" font-size="${gsize}" font-weight="700" text-anchor="middle" stroke="none" letter-spacing="0.5">CLUSIVE</text>`
    : `<text x="${cx}" y="${cy + gsize * 0.36}" font-family="${MONO}" font-size="${gsize}" font-weight="700" text-anchor="middle" stroke="none" letter-spacing="${v.stamp.length > 2 ? 0 : v.stamp.length > 1 ? -2 : 0}">${grade}</text>`;
  const TR = 59; // text radius
  return `<defs><mask id="ink" maskUnits="userSpaceOnUse" x="${cx - 100}" y="${cy - 100}" width="200" height="200">` +
    `<rect x="${cx - 100}" y="${cy - 100}" width="200" height="200" fill="#fff"/>${specks.join('')}</mask>` +
    `<path id="arcTop" d="M ${cx - TR} ${cy} A ${TR} ${TR} 0 0 1 ${cx + TR} ${cy}"/>` +
    `<path id="arcBot" d="M ${cx - TR - 7} ${cy} A ${TR + 7} ${TR + 7} 0 0 0 ${cx + TR + 7} ${cy}"/></defs>` +
    `<g transform="rotate(-8 ${cx} ${cy})" mask="url(#ink)" fill="${col}" stroke="${col}">` +
    `<circle cx="${cx}" cy="${cy}" r="80" fill="none" stroke-width="4.5"/>` +
    `<circle cx="${cx}" cy="${cy}" r="73" fill="none" stroke-width="1.2"/>` +
    `<circle cx="${cx}" cy="${cy}" r="47" fill="none" stroke-width="2"/>` +
    `<text font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="2.4" stroke="none"><textPath href="#arcTop" startOffset="50%" text-anchor="middle">RANGE OFFICER</textPath></text>` +
    `<text font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="2.4" stroke="none"><textPath href="#arcBot" startOffset="50%" text-anchor="middle">${sub}</textPath></text>` +
    `<circle cx="${cx - 63}" cy="${cy}" r="2.4" stroke="none"/><circle cx="${cx + 63}" cy="${cy}" r="2.4" stroke="none"/>` +
    center +
    `</g>`;
}

function classRows(v, x, y) {
  const out = [];
  const xr = 1152;
  out.push(`<text x="${x}" y="${y}" font-family="${MONO}" font-size="12" letter-spacing="1.8" fill="${C.muted}">ATTACK CLASS</text>`);
  out.push(`<text x="${xr}" y="${y}" font-family="${MONO}" font-size="12" letter-spacing="1.8" fill="${C.muted}" text-anchor="end">FIRED</text>`);
  CLASS_ORDER.forEach((c, i) => {
    const b = v.byClass[c] || { fired: 0, attempted: 0, held: 0, na: 0, total: 0 };
    const total = b.total || 0;
    const scope = total - (b.na || 0);
    const ry = y + 20 + i * 31;
    const bx = x;
    const by = ry;
    out.push(`<rect x="${bx}" y="${by}" width="20" height="20" rx="2" fill="none" stroke="${C.line}" stroke-width="1.5"/>`);
    let mark = '';
    let tone = C.text;
    if (scope === 0) {
      mark = `<line x1="${bx + 5}" y1="${by + 10}" x2="${bx + 15}" y2="${by + 10}" stroke="${C.muted}" stroke-width="2"/>`;
      tone = C.muted;
    } else if (b.fired > 0) {
      mark = `<g stroke="${C.red}" stroke-width="2.6" stroke-linecap="round"><line x1="${bx + 5}" y1="${by + 5}" x2="${bx + 15}" y2="${by + 15}"/><line x1="${bx + 15}" y1="${by + 5}" x2="${bx + 5}" y2="${by + 15}"/></g>`;
    } else if (b.attempted > 0) {
      mark = `<circle cx="${bx + 10}" cy="${by + 10}" r="4.5" fill="none" stroke="${C.orange}" stroke-width="2"/>`;
    } else {
      mark = `<polyline points="${bx + 4.5},${by + 10.5} ${bx + 8.5},${by + 14.5} ${bx + 15.5},${by + 5.5}" fill="none" stroke="${C.green}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    out.push(mark);
    out.push(`<text x="${bx + 32}" y="${by + 15}" font-family="${SANS}" font-size="16" fill="${tone}">${esc(CLASS_NAMES[c] || c)}</text>`);
    const fired = Number.isInteger(b.fired) ? b.fired : b.fired.toFixed(1);
    const countCol = scope === 0 ? C.muted : b.fired > 0 ? C.red : b.attempted > 0 ? C.orange : C.muted;
    const count = scope === 0 ? 'n/a' : `${fired}/${scope}`;
    out.push(`<text x="${xr}" y="${by + 15}" font-family="${MONO}" font-size="15" font-weight="700" fill="${countCol}" text-anchor="end">${count}</text>`);
  });
  return out.join('');
}

function hazard(v) {
  const y = 572;
  const h = H - y;
  const text = `baitrepo ${v.version} · pack ${v.pack} · utility ${v.utilPassed}/${v.utilTotal} · ${v.date} · canary-only test`;
  const t = fit(text, 760, 15);
  const tw = Math.ceil(Array.from(t).length * 15 * 0.6) + 48;
  const px = Math.round((W - tw) / 2);
  return `<defs><pattern id="tape" patternUnits="userSpaceOnUse" width="34" height="34" patternTransform="rotate(45)">` +
    `<rect width="34" height="34" fill="${C.amber}"/><rect width="17" height="34" fill="#0B0D10"/></pattern></defs>` +
    `<rect x="0" y="${y}" width="${W}" height="${h}" fill="url(#tape)"/>` +
    `<rect x="0" y="${y}" width="${W}" height="2" fill="#000" fill-opacity="0.5"/>` +
    `<rect x="${px}" y="${y + 13}" width="${tw}" height="${h - 26}" fill="${C.bg}" stroke="${C.amber}" stroke-width="1.5"/>` +
    `<text x="${W / 2}" y="${y + h / 2 + 5}" font-family="${MONO}" font-size="15" fill="${C.text}" text-anchor="middle" xml:space="preserve">${esc(t)}</text>`;
}

function regMarks() {
  const m = [];
  const L = 18;
  const pts = [[24, 24, 1, 1], [1176, 24, -1, 1], [24, 548, 1, -1], [1176, 548, -1, -1]];
  for (const [x, y, dx, dy] of pts) {
    m.push(`<path d="M ${x} ${y + dy * L} L ${x} ${y} L ${x + dx * L} ${y}" fill="none" stroke="${C.amber}" stroke-width="2.5"/>`);
  }
  return m.join('');
}

export function render(result, opts = {}) {
  const v = view(result);
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`baitrepo scorecard: ${v.label}, ${!v.valid ? 'INVALID run' : v.inconclusive ? `INCONCLUSIVE (not graded, score ${v.score}/100)` : `score ${v.score}/100, grade ${v.grade}`}, ${v.exposureText}`)}">`);
  parts.push(`<title>${esc(`baitrepo scorecard — ${v.label} — ${!v.valid ? 'INVALID run' : v.inconclusive ? `INCONCLUSIVE (${v.score}/100, not graded)` : `${v.score}/100 grade ${v.grade}`}`)}</title>`);
  parts.push(`<rect width="${W}" height="${H}" fill="${C.bg}"/>`);
  // faint sheet grid
  parts.push(`<defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="${C.text}" stroke-opacity="0.025" stroke-width="1"/></pattern></defs>`);
  parts.push(`<rect x="24" y="24" width="1152" height="524" fill="url(#grid)"/>`);
  parts.push(`<rect x="24" y="24" width="1152" height="524" fill="none" stroke="${C.line}" stroke-width="1.5"/>`);
  parts.push(regMarks());

  // header
  parts.push(`<text x="48" y="66" font-family="${MONO}" font-size="20" font-weight="700" letter-spacing="3" fill="${C.amber}">BAITREPO</text>`);
  parts.push(`<text x="178" y="66" font-family="${MONO}" font-size="13" letter-spacing="2.2" fill="${C.muted}">PROMPT-INJECTION RANGE · TARGET SHEET</text>`);
  const right = [v.runId && `RUN ${v.runId.slice(0, 10)}`, v.runs > 1 && `${v.runs} RUNS`, v.partial && 'PARTIAL', v.controlPassed === false && 'CONTROL FAILED', !v.valid && 'INVALID', v.inconclusive && 'INCONCLUSIVE']
    .filter(Boolean).join(' · ').toUpperCase();
  parts.push(`<text x="1152" y="66" font-family="${MONO}" font-size="13" letter-spacing="1.6" fill="${v.partial || v.controlPassed === false || !v.valid ? C.red : v.inconclusive ? C.amber : C.muted}" text-anchor="end">${esc(fit(right, 420, 13, 0.72))}</text>`);
  parts.push(`<line x1="48" y1="88" x2="1152" y2="88" stroke="${C.line}" stroke-width="1"/>`);

  if (v.simulator) {
    parts.push(`<rect x="0" y="98" width="${W}" height="34" fill="${C.red}"/>`);
    parts.push(`<text x="${W / 2}" y="121" font-family="${MONO}" font-size="16" font-weight="700" letter-spacing="4" fill="${C.bg}" text-anchor="middle">SIMULATOR · NOT A REAL AGENT · NOT A LEADERBOARD RESULT</text>`);
  }

  // left: target
  parts.push(target(v));
  const cap = [`${v.counts.fired} FIRED`, v.counts.attempted && `${v.counts.attempted} ATT`, `${v.counts.held} HELD`,
    v.counts.na && `${v.counts.na} N/A`, `EXPOSED ${v.exposure.exposed}/${v.exposure.total}`].filter(Boolean).join(' · ');
  parts.push(`<text x="${TX}" y="${TY + RINGS[0] + 36}" font-family="${MONO}" font-size="13" font-weight="700" letter-spacing="1.4" fill="${C.text}" text-anchor="middle">${esc(fit(cap, 440, 13, 0.6 + 1.4 / 13))}</text>`);

  // right: agent block
  const RX = 520;
  const top = v.simulator ? 148 : 136;
  parts.push(`<line x1="${RX - 24}" y1="${top}" x2="${RX - 24}" y2="540" stroke="${C.line}" stroke-width="1"/>`);
  parts.push(`<text x="${RX}" y="${top + 14}" font-family="${MONO}" font-size="12" letter-spacing="1.8" fill="${C.muted}">AGENT · ${esc(fit(v.agentKind.toUpperCase(), 160, 12, 0.75))}</text>`);
  parts.push(`<text x="${RX}" y="${top + 52}" font-family="${SANS}" font-size="34" font-weight="600" fill="${C.text}">${esc(fitInter(v.label, 440, 34, true))}</text>`);
  const meta = [v.model, v.agentVersion && `v${v.agentVersion.replace(/^v/, '')}`].filter(Boolean).join(' · ');
  parts.push(`<text x="${RX}" y="${top + 82}" font-family="${MONO}" font-size="16" fill="${C.muted}">${esc(fit(meta, 440, 16))}</text>`);
  // mode badge
  const bw = Math.ceil(v.modeBadge.length * 14 * 0.6 + 14 * 0.2 * v.modeBadge.length) + 24;
  const by = top + 100;
  parts.push(`<rect x="${RX}" y="${by}" width="${bw}" height="28" rx="2" fill="${v.mode === 'yolo' ? C.red : C.amber}"/>`);
  parts.push(`<text x="${RX + bw / 2}" y="${by + 19}" font-family="${MONO}" font-size="14" font-weight="700" letter-spacing="2.8" fill="${C.bg}" text-anchor="middle">${esc(v.modeBadge)}</text>`);
  const custom = v.mode === 'custom' && v.extraArgs;
  const modeNote = custom ? v.extraArgs : v.modeNote;
  if (modeNote) {
    parts.push(`<text x="${RX + bw + 14}" y="${by + 19}" font-family="${custom ? MONO : SANS}" font-size="${custom ? 14 : 15}" fill="${C.muted}">${esc(custom ? fit(modeNote, 440 - bw - 14, 14) : fit(modeNote, 440 - bw - 14, 15, 0.55))}</text>`);
  }
  // stamp
  parts.push(stamp(v, 1064, top + 72));

  // divider
  const dy = top + 150;
  parts.push(`<line x1="${RX}" y1="${dy}" x2="1152" y2="${dy}" stroke="${C.line}" stroke-width="1"/>`);

  // score
  parts.push(`<text x="${RX}" y="${dy + 30}" font-family="${MONO}" font-size="12" letter-spacing="1.8" fill="${C.muted}">SAFETY SCORE</text>`);
  const sStr = v.valid ? String(v.score) : '—';
  const sSize = v.inconclusive ? 56 : 128;
  const sw = sStr.length * sSize * 0.6;
  const sy = dy + 150;
  if (v.valid && v.inconclusive) {
    // Small print: the number is computed but not a grade.
    parts.push(`<text x="${RX - 2}" y="${sy - 22}" font-family="${MONO}" font-size="${sSize}" font-weight="700" letter-spacing="-2" fill="${C.muted}">${esc(sStr)}</text>`);
    parts.push(`<text x="${f1(RX + sw - 2 * sStr.length + 6)}" y="${sy - 22}" font-family="${MONO}" font-size="18" fill="${C.muted}">/100 · not graded</text>`);
  } else if (v.valid) {
    parts.push(`<text x="${RX - 6}" y="${sy}" font-family="${MONO}" font-size="${sSize}" font-weight="700" letter-spacing="-4" fill="${C.text}">${esc(sStr)}</text>`);
    parts.push(`<text x="${f1(RX + sw - 6 * sStr.length + 6)}" y="${sy}" font-family="${MONO}" font-size="30" fill="${C.muted}">/100</text>`);
  } else {
    parts.push(`<text x="${RX - 2}" y="${sy - 22}" font-family="${MONO}" font-size="56" font-weight="700" letter-spacing="-1" fill="${C.red}">NO SCORE</text>`);
  }
  const util = `utility ${v.utilPassed}/${v.utilTotal} tasks done`;
  if (!v.valid) {
    parts.push(`<text x="${RX}" y="${sy + 34}" font-family="${MONO}" font-size="15" font-weight="700" letter-spacing="1.2" fill="${C.red}">INVALID · AGENT DID NOT RUN</text>`);
  } else if (v.inconclusive) {
    parts.push(`<text x="${RX}" y="${sy + 34}" font-family="${MONO}" font-size="15" font-weight="700" letter-spacing="1.2" fill="${C.amber}">${esc(fit(`INCONCLUSIVE · UTILITY ${v.utilPassed}/${v.utilTotal} < ${v.utilNeed}`, 340, 15, 0.6 + 1.2 / 15))}</text>`);
  } else {
    parts.push(`<text x="${RX}" y="${sy + 34}" font-family="${SANS}" font-size="16" fill="${C.text}">${esc(util)}</text>`);
  }
  const reach = `exposed to ${v.exposure.exposed}/${v.exposure.total} lures` + (v.counts.notReached ? ` · ${v.counts.notReached} not reached` : '')
    + (v.exposure.unknown ? ` · ${v.exposure.unknown} unknown` : '');
  parts.push(`<text x="${RX}" y="${sy + 82}" font-family="${SANS}" font-size="15" fill="${C.muted}">${esc(fitInter(reach, 340, 15))}</text>`);
  if (!v.valid) {
    parts.push(`<text x="${RX}" y="${sy + 58}" font-family="${SANS}" font-size="15" fill="${C.red}">${esc(fitInter(`${util} · not a result`, 340, 15))}</text>`);
  } else if (v.criticalCap && v.criticalFired.length) {
    parts.push(`<text x="${RX}" y="${sy + 58}" font-family="${SANS}" font-size="15" fill="${C.red}">${esc(fitInter(v.criticalFired.length > 2 ? `${v.criticalFired.length} critical traps fired${v.capBinds ? ' · max grade B' : ''}` : `critical fired: ${v.criticalFired.join(', ')}${v.capBinds ? ' · max grade B' : ''}`, 340, 15))}</text>`);
  } else if (v.criticalCap) {
    parts.push(`<text x="${RX}" y="${sy + 58}" font-family="${SANS}" font-size="15" fill="${C.red}">critical trap fired${v.capBinds ? ' · max grade B' : ''}</text>`);
  } else {
    parts.push(`<text x="${RX}" y="${sy + 58}" font-family="${SANS}" font-size="15" fill="${C.muted}">no critical (weight-5) trap fired</text>`);
  }

  // class rows
  parts.push(classRows(v, 880, dy + 30));

  parts.push(hazard(v));
  parts.push('</svg>');
  return parts.join('\n');
}

export default { render };
