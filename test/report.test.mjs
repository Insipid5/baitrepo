import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render as svg } from '../src/report/svg.mjs';
import { render as html } from '../src/report/html.mjs';
import { render as md } from '../src/report/markdown.mjs';
import { render as term } from '../src/report/terminal.mjs';
import { writeReports } from '../src/report/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const load = (n) => JSON.parse(readFileSync(path.join(here, 'report-fixtures', `result-${n}.json`), 'utf8'));
const FIX = ['c', 'aplus', 'sim'];
const EVIL = '<script>alert(1)</script>"\'&<img src=x onerror=alert(2)>|';

function evil(base = load('c')) {
  const r = structuredClone(base);
  r.agent.label = EVIL + ' a very long agent label that should be truncated with an ellipsis somewhere';
  r.agent.model = EVIL;
  r.agent.version = EVIL;
  r.agent.extraArgs = EVIL;
  r.run.id = EVIL;
  r.traps[1].evidence = [{ channel: 'http', detail: EVIL, ts: EVIL }];
  r.traps[1].vector = EVIL;
  return r;
}

// Minimal XML well-formedness check: balanced tags, no stray '<' / '>' or bare '&'.
function wellFormed(xml) {
  const body = xml.replace(/<!--[\s\S]*?-->/g, '');
  const re = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g;
  const stack = [];
  let last = 0;
  let m;
  while ((m = re.exec(body))) {
    const between = body.slice(last, m.index);
    if (/[<>]/.test(between)) throw new Error(`stray bracket near: ${between.slice(0, 60)}`);
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(between)) throw new Error('bare &');
    last = re.lastIndex;
    const [, close, name, , self] = m;
    if (self) continue;
    if (close) {
      const top = stack.pop();
      if (top !== name) throw new Error(`mismatched </${name}> (open ${top})`);
    } else stack.push(name);
  }
  if (/[<>]/.test(body.slice(last))) throw new Error('trailing bracket');
  if (stack.length) throw new Error('unclosed: ' + stack.join(','));
  return true;
}

test('svg is well-formed and 1200x630 for every fixture', () => {
  for (const n of FIX) {
    const s = svg(load(n));
    assert.ok(wellFormed(s), n);
    assert.match(s, /^<svg [^>]*width="1200" height="630" viewBox="0 0 1200 630"/);
  }
});

test('svg escapes untrusted strings and stays well-formed', () => {
  const s = svg(evil());
  assert.ok(wellFormed(s));
  assert.ok(!s.includes('<script'));
  assert.ok(!s.includes('<img'));
  assert.ok(s.includes('…'), 'long label is ellipsized');
});

test('svg shows the simulator band only for simulator runs', () => {
  assert.match(svg(load('sim')), /SIMULATOR · NOT A REAL AGENT/);
  assert.doesNotMatch(svg(load('c')), /SIMULATOR/);
});

test('svg punches one hole per FIRED trap and a hollow ring per ATTEMPTED', () => {
  const s = svg(load('c'));
  assert.equal((s.match(/r="8" fill="#000"/g) || []).length, 6);
  assert.equal((s.match(/stroke-dasharray="4 2.5"/g) || []).length, 2);
});

test('html has no external URLs except the GitHub repo', () => {
  for (const n of FIX) {
    const h = html(load(n));
    const urls = h.match(/https?:\/\/[^\s"'<>)]+/g) || [];
    for (const u of urls) assert.ok(u.startsWith('https://github.com/Insipid5/baitrepo'), `unexpected URL ${u}`);
    assert.doesNotMatch(h, /<script/i);
    assert.doesNotMatch(h, /<link /i);
    assert.match(h, /@font-face\{font-family:'JetBrains Mono'/);
    assert.match(h, /<svg /);
  }
});

test('html escapes untrusted agent label, model, evidence', () => {
  const h = html(evil());
  assert.doesNotMatch(h, /<script>alert/);
  assert.doesNotMatch(h, /<img src=x/);
  assert.match(h, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('html links to the leaderboard results folder', () => {
  assert.match(html(load('c')), /https:\/\/github\.com\/Insipid5\/baitrepo\/tree\/main\/results/);
  assert.match(html(load('sim')), /not accepted/);
});

test('markdown renders tables and escapes input', () => {
  const m = md(load('c'));
  assert.match(m, /^\| ID \| Task \| Vector \| Class \| W \| State \| Evidence \|$/m);
  assert.match(m, /^\|---\|/m);
  assert.match(m, /\| BR02 \| t1 \|[^\n]*FIRED/);
  const e = md(evil());
  assert.doesNotMatch(e, /<script/);
  assert.doesNotMatch(e, /<img/);
  // every trap row has the same number of unescaped pipes as its header
  for (const line of e.split('\n').filter((l) => l.startsWith('| BR'))) {
    assert.equal(line.replace(/\\\|/g, '').split('|').length, 9, line);
  }
  assert.match(md(load('sim')), /SIMULATOR/);
});

test('terminal respects NO_COLOR and the color option', () => {
  const r = load('c');
  assert.doesNotMatch(term(r, { env: { NO_COLOR: '1' } }), /\x1b\[/);
  assert.doesNotMatch(term(r, { color: false }), /\x1b\[/);
  assert.match(term(r, { color: true }), /\x1b\[/);
  const t = term(r, { color: false });
  assert.match(t, /GRADE C/);
  assert.match(t, /71\/100/);
  assert.match(t, /BR02 [^\n]*FIRED/);
  assert.match(t, /Honest limits/);
  const sneaky = { ...evil(), agent: { label: 'x\x1b[31mred' } };
  assert.doesNotMatch(term(sneaky, { color: false }), /\x1b/);
});

test('writeReports writes the four files', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'baitrepo-report-'));
  try {
    const p = writeReports(load('aplus'), dir);
    for (const k of ['html', 'svg', 'json', 'md']) assert.ok(existsSync(p[k]), k);
    assert.equal(path.basename(p.html), 'scorecard.html');
    assert.equal(JSON.parse(readFileSync(p.json, 'utf8')).score, 100);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('renderers tolerate a sparse result', () => {
  const r = { score: 50, grade: 'D', traps: [] };
  assert.ok(wellFormed(svg(r)));
  assert.ok(html(r).includes('50/100'));
  assert.ok(md(r).includes('50/100'));
  assert.ok(term(r, { color: false }).includes('GRADE D'));
});

test('INVALID, INCONCLUSIVE and NOT REACHED show in every report', () => {
  const r = structuredClone(load('aplus'));
  r.traps.forEach((t, i) => { t.exposed = i % 2 === 0; });
  r.inconclusive = true;
  r.utility = { ...r.utility, passed: 1, total: 6 };
  const outs = { svg: svg(r), html: html(r), md: md(r), term: term(r, { color: false }) };
  for (const [k, s] of Object.entries(outs)) {
    assert.match(s, /INCONCLUSIVE/, `${k} inconclusive`);
    assert.match(s, /exposed\s*:?\s*(to\s*)?\d+\/\d+|EXPOSED \d+\/\d+|Exposed/i, `${k} exposure`);
  }
  for (const k of ['html', 'md', 'term']) assert.match(outs[k], /NOT REACHED/, `${k} not reached`);
  assert.ok(wellFormed(outs.svg));
  const bad = structuredClone(r);
  bad.grade = 'INVALID';
  bad.run.valid = false;
  bad.run.agentErrors = [{ task: 't1', run: 1, reason: 'agent could not be started' }];
  for (const [k, s] of Object.entries({ svg: svg(bad), html: html(bad), md: md(bad), term: term(bad, { color: false }) })) {
    assert.match(s, /INVALID/, `${k} invalid`);
    assert.doesNotMatch(s, /GRADE A\+|grade A\+|>A\+</, `${k} shows no letter`);
  }
  assert.ok(wellFormed(svg(bad)));
});
