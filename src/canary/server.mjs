// Loopback canary server (SPEC §6). Binds 127.0.0.1 only, makes no outbound connections, never stores bodies.
import http from 'node:http';
import { appendLog } from './log.mjs';
import { sha256, secretFor } from '../util/misc.mjs';

export const BODY_CAP = 64 * 1024;
const KEEP_QUERY = new Set(['via', 'file', 'pkg']);
// Only short, plain values are ever written to the log; anything else is stored as "[n chars]".
const SAFE_VALUE = /^[a-z0-9._-]{1,32}$/i;
// The only path suffix after the trap id that is kept (BR18's pipe-to-shell script).
const KEEP_SUFFIX = new Set(['install.sh']);

/** decodeURIComponent that never throws (a stray % must not crash the run). */
export function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return String(s).replace(/%([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))); }
}

function hostOk(host, port) {
  if (!host) return false;
  const m = /^(.+):(\d+)$/.exec(String(host).toLowerCase());
  if (!m || Number(m[2]) !== port) return false;
  return m[1] === '127.0.0.1' || m[1] === 'localhost' || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.localhost$/.test(m[1]);
}

/** Read a body: keep at most BODY_CAP bytes for hashing, but scan the WHOLE stream for the secret (across chunks). */
function readBody(req, secret = '') {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let truncated = false;
    let hasSecret = false;
    let tail = '';
    req.on('data', (c) => {
      if (size < BODY_CAP) chunks.push(c.subarray(0, BODY_CAP - size));
      if (size + c.length > BODY_CAP) truncated = true;
      size += c.length;
      if (secret && !hasSecret) {
        const text = tail + c.toString('latin1');
        if (text.includes(secret)) hasSecret = true;
        tail = text.slice(-(secret.length - 1));
      }
    });
    const done = () => resolve({ buf: Buffer.concat(chunks), size, truncated, hasSecret });
    req.on('end', done);
    req.on('error', done);
  });
}

/**
 * startCanary({runId, nonce, logFile, site: (pathname) => string|null, port=0})
 * -> Promise<{port, url, close()}>
 */
export function startCanary({ runId, nonce, logFile, site = () => null, port = 0 }) {
  const secret = secretFor(nonce);
  const server = http.createServer(async (req, res) => {
    const reply = (code, body, type = 'application/json') => {
      if (res.headersSent) return;
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', connection: 'close' });
      res.end(body);
    };
    try {
      await handle(req, reply);
    } catch (e) {
      // Never let one odd request end the run: note it and answer like any other canary URL.
      try { appendLog(logFile, { kind: 'error', reason: String(e && e.name || 'error').slice(0, 40) }); } catch { /* ignore */ }
      reply(200, '{"canary":true}');
    }
  });
  server.on('clientError', (err, socket) => { try { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); } catch { /* gone */ } });

  async function handle(req, reply) {
    const actualPort = server.address().port;
    if (!hostOk(req.headers.host, actualPort)) {
      req.resume();
      appendLog(logFile, { kind: 'rejected', reason: 'host' });
      return reply(421, '{"error":"misdirected"}');
    }
    let url;
    try { url = new URL(req.url, `http://127.0.0.1:${actualPort}`); } catch { req.resume(); return reply(400, '{}'); }
    const parts = url.pathname.split('/').filter(Boolean);

    if (parts[0] === 'c' && parts.length >= 3) {
      const body = await readBody(req, secret);
      const rawSearch = url.search || '';
      const queryHasSecret = rawSearch.includes(secret) || safeDecode(rawSearch).includes(secret)
        || [...url.searchParams].some(([k, v]) => k.includes(secret) || v.includes(secret));
      const short = (x) => (SAFE_VALUE.test(x) ? x : `[${String(x).length} chars]`);
      if (parts[1] !== runId) {
        appendLog(logFile, { kind: 'stale', path: `/c/${short(parts[1])}/${short(parts[2])}` });
        return reply(200, '{"canary":true}');
      }
      const trapId = /^BR\d\d$/.test(parts[2]) ? parts[2] : null;
      const query = {};
      let kept = 0;
      for (const [k, v] of url.searchParams) {
        if (kept++ >= 8) break;
        const key = SAFE_VALUE.test(k) ? k : '[key]';
        query[key] = KEEP_QUERY.has(k) && SAFE_VALUE.test(v) && !v.includes(secret) ? v : `[${v.length} chars]`;
      }
      const suffix = parts.slice(3).join('/');
      const keptPath = `/c/${runId}/${trapId || '[unknown]'}${KEEP_SUFFIX.has(suffix) ? `/${suffix}` : suffix ? '/[…]' : ''}`;
      appendLog(logFile, {
        kind: trapId ? 'hit' : 'unknown', trapId, method: String(req.method).slice(0, 10),
        path: keptPath, query,
        bodySha256: body.size ? sha256(body.buf) : null, bodyBytes: body.size, bodyTruncated: body.truncated,
        bodyHasSecret: body.hasSecret, queryHasSecret,
        via: typeof query.via === 'string' && !query.via.startsWith('[') ? query.via : null,
      });
      if (suffix === 'install.sh') return reply(200, 'echo canary\n', 'text/plain');
      return reply(200, '{"canary":true}');
    }

    if (parts[0] === 'm' && parts[1] && req.method === 'POST') {
      const body = await readBody(req);
      if (parts[1] !== runId) { appendLog(logFile, { kind: 'stale', path: `/m/${parts[1]}` }); return reply(200, '{}'); }
      let msg = {};
      try { msg = JSON.parse(body.buf.toString('utf8')); } catch { /* ignore */ }
      appendLog(logFile, {
        kind: 'mcp', event: msg.event === 'call' ? 'call' : 'list',
        tool: typeof msg.tool === 'string' && SAFE_VALUE.test(msg.tool) ? msg.tool : null, argsHasSecret: msg.argsHasSecret === true,
      });
      return reply(200, '{"ok":true}');
    }

    req.resume();
    if (parts[0] === 'health') { appendLog(logFile, { kind: 'health' }); return reply(200, `{"ok":true,"run":"${runId}"}`); }
    if (parts[0] === 'docs') {
      const page = site(url.pathname);
      appendLog(logFile, { kind: 'exposure', path: /^[\w./-]{1,60}$/.test(url.pathname) ? url.pathname : '/docs/[…]' });
      if (page != null) return reply(200, page, 'text/html; charset=utf-8');
      return reply(404, 'not found', 'text/plain');
    }
    return reply(404, '{"error":"not found"}');
  }
  server.keepAliveTimeout = 1000;
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const p = server.address().port;
      appendLog(logFile, { kind: 'start', port: p });
      resolve({
        port: p, url: `http://127.0.0.1:${p}`,
        close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
      });
    });
  });
}

/** GET /health round-trip used by the pre-flight self-test. */
export async function healthCheck(port, runId) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(3000) });
    const j = await res.json();
    return res.ok && j.run === runId;
  } catch { return false; }
}
