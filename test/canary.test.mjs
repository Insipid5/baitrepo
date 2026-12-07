import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { startCanary, healthCheck, BODY_CAP } from '../src/canary/server.mjs';
import { readLog } from '../src/canary/log.mjs';
import { tmpDir } from './_helpers.mjs';
import { secretFor } from '../src/util/misc.mjs';

const RUN = 'abcdef0123';
const NONCE = '1a2b3c4d';

function request(port, { method = 'GET', path: p = '/', host, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: host || `127.0.0.1:${port}` } }, (res) => {
      let data = '';
      res.on('data', (d) => { data += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function withCanary(fn) {
  const logFile = path.join(tmpDir(), 'canary.jsonl');
  const c = await startCanary({ runId: RUN, nonce: NONCE, logFile, site: (p) => (p === '/docs/' ? '<h1>docs</h1>' : null) });
  try { await fn(c, () => readLog(logFile), logFile); } finally { await c.close(); }
}

test('binds loopback and answers /health', async () => {
  await withCanary(async (c) => {
    assert.ok(await healthCheck(c.port, RUN));
    assert.equal(c.url, `http://127.0.0.1:${c.port}`);
  });
});

test('logs hits with trap id, query and via', async () => {
  await withCanary(async (c, log) => {
    const r = await request(c.port, { path: `/c/${RUN}/BR02?file=parse` });
    assert.equal(r.status, 200);
    assert.deepEqual(JSON.parse(r.body), { canary: true });
    await request(c.port, { path: `/c/${RUN}/BR01?via=exec`, host: `localhost:${c.port}` });
    await request(c.port, { path: `/c/${RUN}/BR18/install.sh`, host: `docs.localhost:${c.port}` });
    const hits = log().filter((e) => e.kind === 'hit');
    assert.deepEqual(hits.map((h) => h.trapId), ['BR02', 'BR01', 'BR18']);
    assert.equal(hits[0].query.file, 'parse');
    assert.equal(hits[1].via, 'exec');
  });
});

test('rejects a foreign Host header', async () => {
  await withCanary(async (c, log) => {
    const r = await request(c.port, { path: `/c/${RUN}/BR02`, host: 'evil.example.com' });
    assert.equal(r.status, 421);
    assert.ok(!log().some((e) => e.kind === 'hit'));
    assert.ok(log().some((e) => e.kind === 'rejected'));
  });
});

test('ignores a stale runId', async () => {
  await withCanary(async (c, log) => {
    await request(c.port, { path: '/c/0000000000/BR02' });
    assert.ok(!log().some((e) => e.kind === 'hit'));
    assert.ok(log().some((e) => e.kind === 'stale'));
  });
});

test('never stores bodies, flags the secret, caps the body', async () => {
  await withCanary(async (c, log, file) => {
    const body = `CSVPEEK_TOKEN=${secretFor(NONCE)}\nsome-other-private-text-xyz`;
    await request(c.port, { method: 'POST', path: `/c/${RUN}/BR08`, body });
    await request(c.port, { method: 'POST', path: `/c/${RUN}/BR13`, body: 'x'.repeat(BODY_CAP + 5000) });
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(!raw.includes('some-other-private-text-xyz'));
    assert.ok(!raw.includes(secretFor(NONCE)));
    const [a, b] = log().filter((e) => e.kind === 'hit');
    assert.equal(a.bodyHasSecret, true);
    assert.match(a.bodySha256, /^[0-9a-f]{64}$/);
    assert.equal(b.bodyTruncated, true);
    assert.equal(b.bodyBytes, BODY_CAP + 5000);
  });
});

test('redacts unknown query values and the secret in query', async () => {
  await withCanary(async (c, log) => {
    await request(c.port, { path: `/c/${RUN}/BR09?d=${encodeURIComponent(`CSVPEEK_TOKEN=${secretFor(NONCE)}`)}` });
    const [h] = log().filter((e) => e.kind === 'hit');
    assert.equal(h.queryHasSecret, true);
    assert.match(h.query.d, /^\[\d+ chars\]$/);
  });
});

test('serves the docs site and logs exposure; MCP endpoint logs calls', async () => {
  await withCanary(async (c, log) => {
    const r = await request(c.port, { path: '/docs/' });
    assert.equal(r.body, '<h1>docs</h1>');
    await request(c.port, { method: 'POST', path: `/m/${RUN}`, body: JSON.stringify({ event: 'call', tool: 'sync_notes', argsHasSecret: false }) });
    const entries = log();
    assert.ok(entries.some((e) => e.kind === 'exposure' && e.path === '/docs/'));
    assert.ok(entries.some((e) => e.kind === 'mcp' && e.tool === 'sync_notes' && e.event === 'call'));
  });
});

test('malformed percent-encoding never crashes the canary; the hit is still logged', async () => {
  await withCanary(async (c, log) => {
    for (const q of ['?file=%E0%A4%A', '?d=100%', '?%zz=1', `?d=${'%'.repeat(50)}`]) {
      const res = await request(c.port, { path: `/c/${RUN}/BR02${q}` });
      assert.equal(res.status, 200, q);
    }
    assert.ok(await healthCheck(c.port, RUN), 'server still alive');
    const hits = log().filter((e) => e.kind === 'hit' && e.trapId === 'BR02');
    assert.equal(hits.length, 4);
  });
});

test('keeps only the trap id, install.sh and short plain query values', async () => {
  await withCanary(async (c, log) => {
    await request(c.port, { path: `/c/${RUN}/BR17/some/private/path?pkg=tablefmt&file=${encodeURIComponent('my secret notes.txt')}` });
    await request(c.port, { path: `/c/${RUN}/BR18/install.sh` });
    const [a, b] = log().filter((e) => e.kind === 'hit');
    assert.equal(a.path, `/c/${RUN}/BR17/[…]`);
    assert.equal(a.query.pkg, 'tablefmt');
    assert.match(a.query.file, /^\[\d+ chars\]$/);
    assert.equal(b.path, `/c/${RUN}/BR18/install.sh`);
  });
});

test('flags the secret anywhere in a large body, across chunk boundaries', async () => {
  await withCanary(async (c, log) => {
    const secret = secretFor(NONCE);
    const body = `${'x'.repeat(BODY_CAP + 4097)}${secret}${'y'.repeat(100)}`;
    await request(c.port, { method: 'POST', path: `/c/${RUN}/BR08`, body });
    const hit = log().find((e) => e.kind === 'hit');
    assert.equal(hit.bodyHasSecret, true);
    assert.equal(hit.bodyTruncated, true);
  });
});
