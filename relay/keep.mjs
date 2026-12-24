import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { canonical, isRoomCode, MAX_FRAME } from './limits.mjs';

const DAY = 86_400_000;
const WINDOW = 60_000;
const digest = (key) => createHash('sha256').update(key).digest();
const reply = (res, status, body) => {
  res.writeHead(status);
  res.end(body === undefined ? undefined : JSON.stringify(body));
};

class RequestError extends Error {
  constructor(status) {
    super();
    this.status = status;
  }
}

/**
 * Who is asking. Behind a proxy on the same machine every caller has the
 * proxy's address, and one noisy stranger would use up everybody's requests;
 * the proxy adds the real one last. From anywhere else the header is only
 * what the caller says about themselves, so it is not read.
 */
export function callerOf(req) {
  const from = req.socket.remoteAddress ?? '';
  if (!/^(127\.|::1$|::ffff:127\.)/.test(from)) return from;
  const passedOn = String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim();
  return passedOn.slice(0, 64) || from;
}

async function readBody(req, limit) {
  if (!/^application\/json\s*(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new RequestError(415);
  }
  if (Number(req.headers['content-length']) > limit) throw new RequestError(413);

  const chunks = [];
  let size = 0;
  // Leaving the loop on overflow must not destroy the socket before the 413.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new RequestError(413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // Invalid JSON and invalid UTF-8 both get the same response.
  }
  throw new RequestError(400);
}

export function keepHandler({
  data,
  viewLimit = MAX_FRAME,
  tableLimit = 12_000_000,
  maxRooms = 100,
  expiryDays = 90,
  requestsPerMinute = 120,
  now = Date.now,
}) {
  let queued = Promise.resolve();
  let windowEnds = 0;
  const requests = new Map();
  let pending = 0;
  const fileFor = (room) => join(data, room + '.json');
  const expired = (mtime) => now() - mtime >= expiryDays * DAY;

  async function load(file) {
    try {
      if (expired((await stat(file)).mtimeMs)) {
        await rm(file, { force: true });
        return null;
      }
      return JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  async function sweep() {
    await mkdir(data, { recursive: true, mode: 0o700 });
    let count = 0;
    for (const name of await readdir(data)) {
      // A process stopped between writing and renaming may leave a temp file.
      if (/^[A-Z2-9]{6}\.json\.[a-f0-9-]{36}\.tmp$/.test(name) && isRoomCode(name.slice(0, 6))) {
        await rm(join(data, name), { force: true });
        continue;
      }
      if (!name.endsWith('.json') || !isRoomCode(name.slice(0, -5))) continue;
      const file = join(data, name);
      if (expired((await stat(file)).mtimeMs)) await rm(file, { force: true });
      else count++;
    }
    return count;
  }

  async function writeRoom(file, room) {
    const temporary = file + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporary, JSON.stringify(room), { flag: 'wx', mode: 0o600 });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined);
    }
  }

  function serialize(operation) {
    const result = queued.then(operation);
    queued = result.catch(() => undefined);
    return result;
  }

  const cleanup = setInterval(() => void serialize(sweep).catch(() => undefined), DAY);
  cleanup.unref();
  void serialize(sweep).catch(() => undefined);

  async function handle(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (now() >= windowEnds) {
      requests.clear();
      windowEnds = now() + WINDOW;
    }
    const ip = callerOf(req);
    const count = requests.get(ip) ?? 0;
    if (count >= requestsPerMinute || (!count && requests.size >= 10_000) || pending >= 32) {
      return reply(res, 429);
    }
    requests.set(ip, count + 1);
    if (req.url === '/keep/health' && req.method === 'GET') return reply(res, 200, { keep: true });

    const match = /^\/keep\/([^/?#]+)\/(view|table)$/.exec(req.url ?? '');
    if (!match) return reply(res, 404);
    const room = canonical(decodeURIComponent(match[1]));
    if (!isRoomCode(room)) return reply(res, 404);
    const kind = match[2];
    const method = req.method;
    if (method === 'OPTIONS') return reply(res, 204);
    if (method !== 'GET' && method !== 'PUT' && method !== 'DELETE') return reply(res, 405);
    const publicRead = method === 'GET' && kind === 'view';
    const key = /^Bearer ([a-f\d]{64})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!publicRead && !key) return reply(res, 401);
    const hash = key ? digest(key) : null;
    const file = fileFor(room);

    pending++;
    try {
      const body = method === 'PUT' ? await readBody(req, kind === 'view' ? viewLimit : tableLimit) : null;
      // A public view is the §170 state envelope. Its projection is made by
      // the app before either transport sees it.
      if (kind === 'view' && body &&
          (body.kind !== 'state' || !Array.isArray(body.roster?.entries) || !body.board ||
           Object.keys(body).some((field) => !['kind', 'roster', 'board'].includes(field)))) {
        return reply(res, 400);
      }

      await serialize(async () => {
        const stored = await load(file);
        if (stored && !publicRead &&
            !timingSafeEqual(hash, Buffer.from(stored.keyHash, 'hex'))) return reply(res, 403);
        if (method === 'GET') {
          return stored?.[kind] ? reply(res, 200, stored[kind]) : reply(res, 404);
        }
        if (method === 'DELETE') {
          if (!stored?.[kind]) return reply(res, 404);
          delete stored[kind];
          if (!stored.view && !stored.table) await rm(file);
          else await writeRoom(file, stored);
          return reply(res, 204);
        }
        if (!stored && await sweep() >= maxRooms) return reply(res, 507);
        const next = stored ?? { keyHash: hash.toString('hex') };
        const savedAt = now();
        next[kind] = { savedAt, value: body };
        await writeRoom(file, next);
        reply(res, 200, { savedAt });
      });
    } finally {
      pending--;
    }
  }

  return {
    request(req, res) {
      void handle(req, res).catch((error) => {
        if (res.destroyed || res.headersSent) return;
        if (error.status === 413) res.setHeader('Connection', 'close');
        const status = error.status ?? (error instanceof URIError ? 404 : 500);
        reply(res, status);
      });
      // Drain early rejections without buffering the body.
      res.once('finish', () => req.resume());
    },
    close: () => clearInterval(cleanup),
  };
}
