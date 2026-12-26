import { timingSafeEqual } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEEP_DAY, KEEP_HEADERS, KEEP_LIMITS, KEEP_WINDOW } from './limits.mjs';
import { startRelay } from './server.mjs';
import worker, { KeepShelf } from './worker.js';

const key = 'a'.repeat(64);
const other = 'b'.repeat(64);
const view = { kind: 'state', roster: { entries: [] }, board: {} };
const table = { version: 1, secret: 'traps' };
const picture = { src: 'data:image/jpeg;base64,QUJD' };

// §192: keep metadata, payload and alarm changes together, including on retry.
function workerRelay() {
  let entries = new Map();
  let alarm = null;
  let queued = Promise.resolve();
  const storage = {
    transaction(operation) {
      const result = queued.then(async () => {
        const draft = new Map(entries);
        let nextAlarm = alarm;
        const txn = {
          async get(key) {
            if (!Array.isArray(key)) return structuredClone(draft.get(key));
            return new Map(key.filter((name) => draft.has(name)).map((name) =>
              [name, structuredClone(draft.get(name))],
            ));
          },
          async put(key, value) {
            const pairs = typeof key === 'string' ? [[key, value]] : Object.entries(key);
            for (const [name, item] of pairs) {
              if (item instanceof Uint8Array && item.byteLength + name.length >= 8_000_000) {
                throw new Error('value exceeds the SQLite entry limit');
              }
              draft.set(name, structuredClone(item));
            }
          },
          async delete(key) {
            for (const name of [key].flat()) draft.delete(name);
          },
          async list({ prefix }) {
            return new Map([...draft].filter(([name]) => name.startsWith(prefix)).map((entry) => structuredClone(entry)));
          },
          async getAlarm() { return nextAlarm; },
          async setAlarm(time) { nextAlarm = time; },
        };
        const response = await operation(txn);
        entries = draft;
        alarm = nextAlarm;
        return response;
      });
      queued = result.catch(() => undefined);
      return result;
    },
  };
  let shelf = new KeepShelf({ storage });
  const env = {
    KEEP_ENABLED: 'true',
    KEEP_SHELF: {
      idFromName: (name) => name,
      get: () => shelf,
    },
  };
  return {
    call: (path, init) => worker.fetch(new Request('https://relay.test/keep/' + path, init), env),
    disable: () => { env.KEEP_ENABLED = 'false'; },
    restart: () => { shelf = new KeepShelf({ storage }); },
    entries: () => entries,
    alarmTime: () => alarm,
    async alarm() {
      alarm = null;
      await shelf.alarm();
    },
  };
}

function oversize(platform, url, limit) {
  const headers = {
    Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Content-Length': String(limit + 1),
  };
  if (platform === 'Worker') {
    return workerRelay().call(url, { method: 'PUT', headers }).then((response) => response.status);
  }
  // Wait for the early 413 before sending any bytes, so a closed upload cannot race the response.
  return new Promise((resolve, reject) => {
    const req = httpRequest('http://127.0.0.1:4311/keep/' + url, { method: 'PUT', headers }, (response) => {
      response.resume();
      resolve(response.statusCode);
      req.end();
    });
    req.on('error', reject);
    req.flushHeaders();
  });
}

function client(call) {
  const auth = (secret) => ({ Authorization: 'Bearer ' + secret });
  return {
    call,
    get: (path, secret = key) => call(path, { headers: auth(secret) }),
    put: (path, body, secret = key) => call(path, {
      method: 'PUT', headers: { ...auth(secret), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    drop: (path, secret = key) => call(path, { method: 'DELETE', headers: auth(secret) }),
  };
}

beforeEach(() => {
  // Node exposes the same comparison as a node:crypto function.
  if (!crypto.subtle.timingSafeEqual) {
    const subtle = crypto.subtle;
    vi.stubGlobal('crypto', { subtle: { digest: subtle.digest.bind(subtle), timingSafeEqual } });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each(['Node', 'Worker'])('%s keep contract', (platform) => {
  let api;
  let relay;
  let data;

  beforeEach(async () => {
    if (platform === 'Worker') {
      api = client(workerRelay().call);
    } else {
      data = await mkdtemp(join(tmpdir(), 'forge-keep-contract-'));
      relay = startRelay({ port: 4311, host: '127.0.0.1', data });
      api = client((path, options) => fetch('http://127.0.0.1:4311/keep/' + path, options));
    }
  });

  afterEach(async () => {
    if (relay) await relay.close();
    if (data) await rm(data, { recursive: true, force: true });
  });

  it('advertises keeping, matches CORS and refuses bad requests', async () => {
    expect(await (await api.call('health')).json()).toEqual({ keep: true });
    const options = await api.call('AAAAAA/table', { method: 'OPTIONS' });
    expect(options.status).toBe(204);
    for (const [name, value] of Object.entries(KEEP_HEADERS)) {
      expect(options.headers.get(name)).toBe(value);
    }
    expect((await api.get('AAAAAA/table?x=1')).status).toBe(404);
    expect((await api.get('%FF/table')).status).toBe(404);
    expect((await api.call('AAAAAA/art', { method: 'POST' })).status).toBe(405);
    expect((await api.call('AAAAAA/table')).status).toBe(401);
    const putRaw = (contentType, body) => api.call('AAAAAA/table', {
      method: 'PUT', headers: { Authorization: 'Bearer ' + key, 'Content-Type': contentType }, body,
    });
    expect((await putRaw('text/plain', '{}')).status).toBe(415);
    expect((await putRaw('application/json', '{')).status).toBe(400);
    expect((await putRaw('application/json', new Uint8Array([0x7b, 0xff, 0x7d]))).status).toBe(400);
    expect((await api.put('AAAAAA/view', { ...view, secret: 'traps' })).status).toBe(400);
  });

  it('claims a canonical room once and applies the same read and deletion rules', async () => {
    const claims = await Promise.all([
      api.put('aaaaaa/view', view), api.put('AAAAAA/view', view, other),
    ]);
    expect(claims.map((res) => res.status).sort()).toEqual([200, 403]);
    const owner = claims[0].ok ? key : other;
    const stranger = owner === key ? other : key;
    const { savedAt } = await claims.find((res) => res.ok).json();
    expect(await (await api.call('AAAAAA/view')).json()).toEqual({ savedAt, value: view });
    expect((await api.put('AAAAAA/table', table)).status).toBe(owner === key ? 200 : 403);
    expect((await api.put('AAAAAA/table', table, owner)).status).toBe(200);
    expect((await api.get('AAAAAA/table', stranger)).status).toBe(403);
    expect((await api.get('BBBBBB/table', owner)).status).toBe(404);
    expect((await api.put('BBBBBB/art/aaaa', picture, owner)).status).toBe(404);
    expect((await api.put('AAAAAA/art/aaaa', { src: 'bad' }, owner)).status).toBe(400);
    for (const id of ['table', 'constructor']) {
      expect((await api.put('AAAAAA/art/' + id, picture, owner)).status).toBe(200);
    }
    expect((await api.get('AAAAAA/art/table', stranger)).status).toBe(403);
    expect((await (await api.get('AAAAAA/table', owner)).json()).value).toEqual(table);
    expect(await (await api.get('AAAAAA/art/table', owner)).json()).toEqual(picture);
    expect((await api.drop('AAAAAA/art/table', owner)).status).toBe(204);
    expect((await api.get('AAAAAA/art/table', owner)).status).toBe(404);
    expect((await api.drop('AAAAAA/table', owner)).status).toBe(204);
    expect(await (await api.get('AAAAAA/art', owner)).json()).toEqual({ ids: [] });
    expect((await api.drop('AAAAAA/view', owner)).status).toBe(204);
    expect((await api.put('AAAAAA/table', table, stranger)).status).toBe(200);
  });

  it('round trips tables and pictures above one storage entry and refuses larger bodies', async () => {
    const payload = { text: 'é'.repeat((KEEP_LIMITS.tableLimit - 100) / 2) };
    const art = { src: 'data:image/jpeg;base64,' + 'Q'.repeat(KEEP_LIMITS.artLimit - 100) };
    expect((await api.put('AAAAAA/table', payload)).status).toBe(200);
    expect((await api.put('AAAAAA/art/aaaa', art)).status).toBe(200);
    const saved = await (await api.get('AAAAAA/table')).json();
    expect(saved.value.text === payload.text).toBe(true);
    const savedArt = await (await api.get('AAAAAA/art/aaaa')).json();
    expect(savedArt.src === art.src).toBe(true);
    expect(await oversize(platform, 'AAAAAA/view', KEEP_LIMITS.viewLimit)).toBe(413);
    expect(await oversize(platform, 'AAAAAA/table', KEEP_LIMITS.tableLimit)).toBe(413);
    expect(await oversize(platform, 'AAAAAA/art/aaaa', KEEP_LIMITS.artLimit)).toBe(413);
    expect((await api.put('AAAAAA/table', table)).status).toBe(200);
    expect((await (await api.get('AAAAAA/table')).json()).value).toEqual(table);
  }, 30_000);
});

describe('Worker shelf', () => {
  it('only answers disabled health and leaves WebSocket room routing available', async () => {
    expect(await (await worker.fetch(new Request('https://relay.test/keep/health'), {})).json()).toEqual({ keep: false });
    const off = workerRelay();
    off.disable();
    const response = await off.call('AAAAAA/view');
    expect(response.status).toBe(404);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const env = { ROOMS: { idFromName: (room) => room, get: (room) => ({
      fetch: () => new Response(room),
    }) } };
    const socket = await worker.fetch(new Request('https://relay.test/?room=aaaaaa', {
      headers: { Upgrade: 'websocket' },
    }), env);
    expect(await socket.text()).toBe('AAAAAA');
  });

  it('limits a body even when the size is missing from the headers', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(KEEP_LIMITS.viewLimit));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });
    const response = await workerRelay().call('AAAAAA/view', {
      method: 'PUT', duplex: 'half', body,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    });
    expect(response.status).toBe(413);
  });

  it('survives object restart and removes expired pictures before a new claim', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const relay = workerRelay();
    const api = client(relay.call);
    expect((await api.put('AAAAAA/table', table)).status).toBe(200);
    expect((await api.put('AAAAAA/art/aaaa', picture)).status).toBe(200);
    expect(JSON.stringify([...relay.entries()])).not.toContain(key);
    relay.restart();
    expect(await (await api.get('AAAAAA/art/aaaa')).json()).toEqual(picture);
    // §274: and a miniature.
    const mini = { src: 'data:model/x-forge-mini;base64,QUJD' };
    expect((await api.put('AAAAAA/art/bbbb', mini)).status).toBe(200);
    expect(await (await api.get('AAAAAA/art/bbbb')).json()).toEqual(mini);
    const expiry = 1000 + KEEP_LIMITS.expiryDays * KEEP_DAY;
    expect(relay.alarmTime()).toBe(expiry);

    now.mockReturnValue(expiry - 1);
    expect((await api.put('AAAAAA/view', view)).status).toBe(200);
    now.mockReturnValue(expiry);
    await relay.alarm();
    expect((await api.get('AAAAAA/table')).status).toBe(200);
    expect(relay.alarmTime()).toBe(expiry - 1 + KEEP_LIMITS.expiryDays * KEEP_DAY);
    now.mockReturnValue(relay.alarmTime());
    await relay.alarm();
    expect(relay.alarmTime()).toBeNull();
    expect([...relay.entries().keys()]).toEqual(['artBytes']);
    expect((await api.put('AAAAAA/table', table, other)).status).toBe(200);
    expect(await (await api.get('AAAAAA/art', other)).json()).toEqual({ ids: [] });
  });

  it('caps rooms, pictures, bytes and requests across room codes', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const relay = workerRelay();
    const api = client(relay.call);
    for (let i = 0; i < KEEP_LIMITS.maxRooms; i++) {
      const code = 'AAAA' + 'ABCDEFGHJK'[Math.floor(i / 10)] + 'ABCDEFGHJK'[i % 10];
      expect((await api.put(code + '/table', table)).status).toBe(200);
    }
    expect((await api.put('BBBBBB/table', table)).status).toBe(507);
    for (let i = KEEP_LIMITS.maxRooms + 1; i < KEEP_LIMITS.requestsPerMinute; i++) {
      expect((await api.call('health')).status).toBe(200);
    }
    expect((await api.call('AAAAAA/view')).status).toBe(429);
    expect((await api.call('health', { headers: { 'CF-Connecting-IP': '192.0.2.1' } })).status).toBe(200);
    now.mockReturnValue(1000 + KEEP_WINDOW);
    for (let i = 0; i < KEEP_LIMITS.maxArt; i++) {
      expect((await api.put('AAAAAA/art/a' + String(i).padStart(3, '0'), picture)).status).toBe(200);
    }
    expect((await api.put('AAAAAA/art/extra', picture)).status).toBe(507);
    // Seed only the ledger to exercise the global bound without 2 GB of fixtures.
    relay.entries().set('artBytes', KEEP_LIMITS.artTotal);
    expect((await api.put('AAAAAB/art/a000', picture)).status).toBe(507);
  });
});
