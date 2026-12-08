import http from 'node:http';

const MAX_BODY = 4096;

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

function clientIp(req, trustProxy) {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    // The first entries are whatever the client sent; the proxy appends the
    // real address last, so only the last entry can be trusted.
    if (typeof xff === 'string' && xff) return xff.split(',').pop().trim() || 'unknown';
  }
  return req.socket.remoteAddress || 'unknown';
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        chunks.length = 0;
        reject(Object.assign(new Error('too_large'), { code: 'too_large' }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/*
 * routes: { '/v1/verify': async ({ text, ip, req }) => ({ status, body }) }
 * limiter: { allow(key) } applied per IP.
 * log(event, fields): injected by the caller. This module only passes short
 * event names, route and status; it NEVER passes tokens or request bodies,
 * and handlers must not log them either.
 */
export function createServer({ routes, limiter, log = () => {}, trustProxy = false }) {
  return http.createServer(async (req, res) => {
    try {
      const path = (req.url || '').split('?')[0];
      if (path === '/healthz' && req.method === 'GET') {
        const hip = clientIp(req, trustProxy);
        if (limiter && !limiter.allow(hip)) {
          req.resume();
          return send(res, 429, { error: 'rate_limited' });
        }
        req.resume();
        return send(res, 200, { ok: true });
      }
      if (!Object.prototype.hasOwnProperty.call(routes, path) || req.method !== 'POST') {
        req.resume();
        return send(res, 404, { error: 'not_found' });
      }
      const ip = clientIp(req, trustProxy);
      if (limiter && !limiter.allow(ip)) {
        req.resume();
        return send(res, 429, { error: 'rate_limited' });
      }
      const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (ct !== 'application/json') {
        req.resume();
        return send(res, 415, { error: 'unsupported_media_type' });
      }
      let text;
      try {
        text = await readBody(req);
      } catch (e) {
        if (e.code === 'too_large') {
          res.setHeader('connection', 'close');
          send(res, 413, { error: 'too_large' });
          req.destroy();
          return;
        }
        return send(res, 400, { error: 'bad_request' });
      }
      const out = await routes[path]({ text, ip, req });
      log('request', { route: path, status: out.status });
      send(res, out.status, out.body);
    } catch {
      log('error', { status: 500 });
      if (!res.headersSent) send(res, 500, { error: 'server_error' });
      else res.end();
    }
  });
}
