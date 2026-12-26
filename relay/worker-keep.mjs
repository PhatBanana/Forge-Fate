import {
  canonical, isRoomCode, KEEP_DAY, KEEP_HEADERS, KEEP_LIMITS, KEEP_MAX_CALLERS,
  KEEP_MAX_PENDING, KEEP_WINDOW,
} from './limits.mjs';

const CHUNK_BYTES = 4_000_000;
const BUFFER_BYTES = 2 * KEEP_LIMITS.tableLimit;
const ROOM_PREFIX = 'room:';
const uncached = { noCache: true };
const encoder = new TextEncoder();
const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {
  status, headers: KEEP_HEADERS,
});
const expires = (stored) => stored.writtenAt + KEEP_LIMITS.expiryDays * KEEP_DAY;
const chunkKeys = (room, name, count) =>
  Array.from({ length: count }, (_, part) => `payload:${room}:${name}:${part}`);

async function keyHash(key) {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(key));
  return new Uint8Array(hash);
}

class RequestError extends Error {
  constructor(status) {
    super();
    this.status = status;
  }
}

async function readBody(request, limit, reserve) {
  if (!/^application\/json\s*(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
    throw new RequestError(415);
  }
  if (Number(request.headers.get('Content-Length')) > limit) throw new RequestError(413);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const reader = request.body?.getReader();
  const parts = [];
  let size = 0;
  try {
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) throw new RequestError(413);
        reserve(value.byteLength);
        parts.push(decoder.decode(value, { stream: true }));
      }
    }
    parts.push(decoder.decode());
    const text = parts.join('');
    const body = JSON.parse(text);
    if (body && typeof body === 'object' && !Array.isArray(body)) return { text, body };
  } catch (error) {
    if (error instanceof RequestError) throw error;
  } finally {
    if (reader) void reader.cancel().catch(() => undefined);
  }
  throw new RequestError(400);
}

async function removePayload(txn, room, name, count) {
  if (count) await txn.delete(chunkKeys(room, name, count));
}

async function writePayload(txn, room, name, text, previous) {
  const bytes = encoder.encode(text);
  const keys = chunkKeys(room, name, Math.ceil(bytes.length / CHUNK_BYTES));
  const chunks = Object.fromEntries(keys.map((key, part) =>
    [key, bytes.slice(part * CHUNK_BYTES, (part + 1) * CHUNK_BYTES)],
  ));
  if (previous > keys.length) {
    await txn.delete(chunkKeys(room, name, previous).slice(keys.length));
  }
  await txn.put(chunks, uncached);
  return { chunks: keys.length, size: bytes.length };
}

async function readPayload(txn, room, name, count, savedAt) {
  const keys = chunkKeys(room, name, count);
  const chunks = await txn.get(keys, uncached);
  if (chunks.size !== keys.length) return reply(500);
  const parts = keys.map((key) => chunks.get(key));
  if (savedAt !== undefined) {
    parts.unshift(`{"savedAt":${savedAt},"value":`);
    parts.push('}');
  }
  return new Response(new Blob(parts), { headers: KEEP_HEADERS });
}

// §192: one shelf makes cross-room admission and the art budget atomic.
export class KeepShelf {
  constructor(state) {
    this.storage = state.storage;
    this.requests = new Map();
    this.windowEnds = 0;
    this.pending = 0;
    this.buffered = 0;
  }

  async dropArt(txn, room, stored) {
    if (Object.keys(stored.art).length === 0) return;
    let total = await txn.get('artBytes') ?? 0;
    for (const [id, art] of Object.entries(stored.art)) {
      await removePayload(txn, room, 'art:' + id, art.chunks);
      total -= art.size;
    }
    stored.art = {};
    await txn.put('artBytes', total);
  }

  async dropRoom(txn, room, stored) {
    await this.dropArt(txn, room, stored);
    await removePayload(txn, room, 'view', stored.view?.chunks);
    await removePayload(txn, room, 'table', stored.table?.chunks);
    await txn.delete(ROOM_PREFIX + room);
  }

  async sweep(txn, now) {
    const rooms = await txn.list({ prefix: ROOM_PREFIX });
    for (const [key, stored] of rooms) {
      if (expires(stored) <= now) {
        await this.dropRoom(txn, key.slice(ROOM_PREFIX.length), stored);
        rooms.delete(key);
      }
    }
    return rooms;
  }

  async alarm() {
    await this.storage.transaction(async (txn) => {
      const rooms = await this.sweep(txn, Date.now());
      if (rooms.size) await txn.setAlarm(Math.min(...Array.from(rooms.values(), expires)));
    });
  }

  async pictures(txn, method, room, id, stored, body) {
    if (!stored) return reply(404);
    if (!id) return reply(200, { ids: Object.keys(stored.art).sort() });
    const previous = Object.hasOwn(stored.art, id) ? stored.art[id] : undefined;
    if (method === 'GET') {
      return previous ? readPayload(txn, room, 'art:' + id, previous.chunks) : reply(404);
    }
    const total = await txn.get('artBytes') ?? 0;
    if (method === 'PUT') {
      if (!previous && Object.keys(stored.art).length >= KEEP_LIMITS.maxArt) return reply(507);
      if (total + body.src.length > KEEP_LIMITS.artTotal) return reply(507);
      const next = await writePayload(txn, room, 'art:' + id, JSON.stringify({ src: body.src }), previous?.chunks);
      stored.art[id] = next;
      await txn.put('artBytes', total - (previous?.size ?? 0) + next.size);
    } else if (previous) {
      await removePayload(txn, room, 'art:' + id, previous.chunks);
      delete stored.art[id];
      await txn.put('artBytes', total - previous.size);
    }
    await txn.put(ROOM_PREFIX + room, stored);
    return method === 'PUT' ? reply(200, {}) : reply(204);
  }

  async access(txn, { room, kind, id, method, publicRead, hash, input }) {
    const now = Date.now();
    const roomKey = ROOM_PREFIX + room;
    let stored = await txn.get(roomKey);
    if (stored && expires(stored) <= now) {
      await this.dropRoom(txn, room, stored);
      stored = undefined;
    }
    if (stored && !publicRead && !crypto.subtle.timingSafeEqual(stored.keyHash, hash)) {
      return reply(403);
    }
    if (kind === 'art') return this.pictures(txn, method, room, id, stored, input?.body);
    const previous = stored?.[kind];
    if (method === 'GET') {
      return previous ? readPayload(txn, room, kind, previous.chunks, previous.savedAt) : reply(404);
    }
    if (method === 'DELETE') {
      if (!previous) return reply(404);
      await removePayload(txn, room, kind, previous.chunks);
      delete stored[kind];
      if (kind === 'table') await this.dropArt(txn, room, stored);
      if (!stored.view && !stored.table) {
        await this.dropRoom(txn, room, stored);
        return reply(204);
      }
    } else {
      if (!stored && (await this.sweep(txn, now)).size >= KEEP_LIMITS.maxRooms) return reply(507);
      stored ??= { keyHash: hash, art: {} };
      const payload = await writePayload(txn, room, kind, input.text, previous?.chunks);
      stored[kind] = { chunks: payload.chunks, savedAt: now };
    }
    stored.writtenAt = now;
    await txn.put(roomKey, stored);
    const alarm = await txn.getAlarm();
    if (alarm === null || alarm > expires(stored)) await txn.setAlarm(expires(stored));
    return method === 'PUT' ? reply(200, { savedAt: now }) : reply(204);
  }

  async fetch(request) {
    const now = Date.now();
    if (now >= this.windowEnds) {
      this.requests.clear();
      this.windowEnds = now + KEEP_WINDOW;
    }
    const ip = request.headers.get('CF-Connecting-IP') ?? '';
    const count = this.requests.get(ip) ?? 0;
    if (count >= KEEP_LIMITS.requestsPerMinute ||
        (!count && this.requests.size >= KEEP_MAX_CALLERS) ||
        this.pending >= KEEP_MAX_PENDING) return reply(429);
    this.requests.set(ip, count + 1);

    const url = new URL(request.url);
    const path = url.href.slice(url.origin.length);
    const { method } = request;
    if (path === '/keep/health' && method === 'GET') return reply(200, { keep: true });

    const match = /^\/keep\/([^/?#]+)\/(view|table|art(?:\/([a-z0-9]{4,40}))?)$/.exec(path);
    if (!match) return reply(404);
    let room;
    try {
      room = canonical(decodeURIComponent(match[1]));
    } catch {
      return reply(404);
    }
    if (!isRoomCode(room)) return reply(404);
    const id = match[3];
    const kind = match[2].startsWith('art') ? 'art' : match[2];
    if (method === 'OPTIONS') return reply(204);
    if (method !== 'GET' && method !== 'PUT' && method !== 'DELETE') return reply(405);
    if (kind === 'art' && !id && method !== 'GET') return reply(405);
    const publicRead = method === 'GET' && kind === 'view';
    const key = /^Bearer ([a-f\d]{64})$/.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!publicRead && !key) return reply(401);

    let buffered = 0;
    this.pending++;
    try {
      const input = method === 'PUT' ? await readBody(request, KEEP_LIMITS[kind + 'Limit'], (bytes) => {
        // §192: several slow uploads share one isolate's memory.
        if (this.buffered + bytes > BUFFER_BYTES) throw new RequestError(429);
        this.buffered += bytes;
        buffered += bytes;
      }) : null;
      const body = input?.body;
      if (kind === 'art' && body &&
          !(typeof body.src === 'string' && /^data:(image\/jpeg|model\/x-forge-mini);base64,[A-Za-z0-9+/=]+$/.test(body.src))) {
        return reply(400);
      }
      if (kind === 'view' && body &&
          (body.kind !== 'state' || !Array.isArray(body.roster?.entries) || !body.board ||
           Object.keys(body).some((field) => !['kind', 'roster', 'board'].includes(field)))) {
        return reply(400);
      }

      const hash = publicRead ? null : await keyHash(key);
      return await this.storage.transaction((txn) =>
        this.access(txn, { room, kind, id, method, publicRead, hash, input }),
      );
    } catch (error) {
      if (error instanceof RequestError) return reply(error.status);
      if (error instanceof Error && error.message.includes('SQLITE_FULL')) return reply(507);
      return reply(500);
    } finally {
      this.pending--;
      this.buffered -= buffered;
    }
  }
}
