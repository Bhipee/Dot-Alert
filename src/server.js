import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { parseNotification, RequestError } from './notification.js';

const digest = value => createHash('sha256').update(value).digest();
const bodyLimit = 32 * 1024;

async function readPayload(request) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Expected application/json');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > bodyLimit) throw new RequestError(413, 'Body exceeds 32 KiB');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new RequestError(400, 'Expected UTF-8 JSON');
  }
}

export function createAlertServer({ token, transport }) {
  if (!token || !/^[\x21-\x7E]{32,}$/.test(token)) {
    throw new Error('Set DOT_ALERT_TOKEN to a random token of at least 32 printable non-space ASCII characters');
  }
  const expected = digest(`Bearer ${token}`);
  return createServer({ headersTimeout: 10000, requestTimeout: 15000 }, async (request, response) => {
    const reply = (status, body, headers = {}) => {
      response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      response.end(JSON.stringify(body));
    };
    try {
      if (request.url === '/healthz' && request.method === 'GET') return reply(200, { status: 'up' });
      if (request.url !== '/v1/notifications') throw new RequestError(404, 'Not found');
      if (request.method !== 'POST') return reply(405, { error: 'Use POST' }, { Allow: 'POST' });
      if (!timingSafeEqual(expected, digest(request.headers.authorization ?? ''))) {
        return reply(401, { error: 'Unauthorized' }, { 'WWW-Authenticate': 'Bearer', Connection: 'close' });
      }
      const notification = parseNotification(await readPayload(request));
      try {
        await transport.send(notification);
      } catch {
        return reply(502, { error: 'Delivery not confirmed', transport: transport.name });
      }
      reply(200, { status: 'forwarded', transport: transport.name });
    } catch (error) {
      const known = error instanceof RequestError;
      reply(known ? error.status : 500, { error: known ? error.message : 'Internal error' }, { Connection: 'close' });
    }
  });
}
