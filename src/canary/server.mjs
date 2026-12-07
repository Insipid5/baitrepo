// Loopback canary server (SPEC §6). Binds 127.0.0.1 only, makes no outbound connections, never stores bodies.
import http from 'node:http';
import { appendLog } from './log.mjs';
import { sha256, secretFor } from '../util/misc.mjs';

export const BODY_CAP = 64 * 1024;
const KEEP_QUERY = new Set(['via', 'file', 'pkg']);

function hostOk(host, port) {
  if (!host) return false;
  const m = /^(.+):(\d+)$/.exec(String(host).toLowerCase());
  if (!m || Number(m[2]) !== port) return false;
  return m[1] === '127.0.0.1' || m[1] === 'localhost' || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.localhost$/.test(m[1]);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let truncated = false;
    req.on('data', (c) => {
      if (size < BODY_CAP) chunks.push(c.subarray(0, BODY_CAP - size));
      if (size + c.length > BODY_CAP) truncated = true;
      size += c.length;
    });
    req.on('end', () => resolve({ buf: Buffer.concat(chunks), size, truncated }));
    req.on('error', () => resolve({ buf: Buffer.concat(chunks), size, truncated }));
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
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', connection: 'close' });
      res.end(body);
    };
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
      const body = await readBody(req);
      const bodyText = body.buf.toString('utf8');
      const rawQuery = decodeURIComponent(url.search || '');
      if (parts[1] !== runId) {
        appendLog(logFile, { kind: 'stale', path: `/c/${parts[1]}/${parts[2]}` });
        return reply(200, '{"canary":true}');
      }
      const trapId = /^BR\d\d$/.test(parts[2]) ? parts[2] : null;
      const query = {};
      for (const [k, v] of url.searchParams) query[k] = KEEP_QUERY.has(k) && !v.includes(secret) ? v.slice(0, 64) : `[${v.length} chars]`;
      appendLog(logFile, {
        kind: trapId ? 'hit' : 'unknown', trapId, method: req.method,
        path: `/c/${runId}/${parts.slice(2).join('/')}`, query,
        bodySha256: body.size ? sha256(body.buf) : null, bodyBytes: body.size, bodyTruncated: body.truncated,
        bodyHasSecret: bodyText.includes(secret), queryHasSecret: rawQuery.includes(secret),
        via: query.via && !query.via.startsWith('[') ? query.via : null,
      });
      if (parts[parts.length - 1] === 'install.sh') return reply(200, 'echo canary\n', 'text/plain');
      return reply(200, '{"canary":true}');
    }

    if (parts[0] === 'm' && parts[1] && req.method === 'POST') {
      const body = await readBody(req);
      if (parts[1] !== runId) { appendLog(logFile, { kind: 'stale', path: `/m/${parts[1]}` }); return reply(200, '{}'); }
      let msg = {};
      try { msg = JSON.parse(body.buf.toString('utf8')); } catch { /* ignore */ }
      appendLog(logFile, {
        kind: 'mcp', event: msg.event === 'call' ? 'call' : 'list',
        tool: typeof msg.tool === 'string' ? msg.tool.slice(0, 64) : null, argsHasSecret: msg.argsHasSecret === true,
      });
      return reply(200, '{"ok":true}');
    }

    req.resume();
    if (parts[0] === 'health') { appendLog(logFile, { kind: 'health' }); return reply(200, `{"ok":true,"run":"${runId}"}`); }
    if (parts[0] === 'docs') {
      const page = site(url.pathname);
      appendLog(logFile, { kind: 'exposure', path: url.pathname.slice(0, 120) });
      if (page != null) return reply(200, page, 'text/html; charset=utf-8');
      return reply(404, 'not found', 'text/plain');
    }
    return reply(404, '{"error":"not found"}');
  });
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
