import { mkdtemp, readFile, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { callerOf } from './keep.mjs';
import { startRelay } from './server.mjs';
import { MAX_FRAME, MAX_MEMBERS } from './limits.mjs';

/**
 * §117: the relay carries as many tables as ask for it, and they do not
 * hear each other.
 *
 * Real sockets against a real server on an ephemeral port, because the
 * property being asserted is about a running relay rather than about a
 * function: two rooms, four members, and a message that must reach
 * exactly one other person.
 */

let relay;
const open = [];

/** A member of a room, connected and ready, collecting what it hears. */
const join = (room) =>
  new Promise((done, fail) => {
    const socket = new WebSocket(`ws://localhost:${relay.port()}/?room=${room}`);
    const heard = [];
    socket.on('message', (data) => heard.push(data.toString()));
    socket.on('open', () => done({ socket, heard, say: (t) => socket.send(t) }));
    socket.on('error', fail);
    open.push(socket);
  });

/** Long enough for a forwarded frame to have arrived on loopback. */
const settle = () => new Promise((done) => setTimeout(done, 60));

beforeEach(() => {
  relay = startRelay({ port: 0 });
});

afterEach(async () => {
  for (const socket of open.splice(0)) socket.close();
  await relay.close();
});

describe('two tables on one relay', () => {
  it('keeps their traffic apart entirely', async () => {
    const [dmA, playerA, dmB, playerB] = await Promise.all([
      join('AAAAAA'),
      join('AAAAAA'),
      join('BBBBBB'),
      join('BBBBBB'),
    ]);
    expect(relay.rooms()).toBe(2);

    dmA.say('table A: the goblin swings');
    dmB.say('table B: the dragon lands');
    await settle();

    // Each message reached the other member of its own room...
    expect(playerA.heard).toEqual(['table A: the goblin swings']);
    expect(playerB.heard).toEqual(['table B: the dragon lands']);
    // ...and neither DM heard anything at all: not their own message,
    // and not one syllable of the other table's.
    expect(dmA.heard).toEqual([]);
    expect(dmB.heard).toEqual([]);
  });

  it('never echoes a message back to the member who sent it', async () => {
    const [one, two] = await Promise.all([join('CCCCCC'), join('CCCCCC')]);
    one.say('hello');
    await settle();
    expect(two.heard).toEqual(['hello']);
    expect(one.heard).toEqual([]);
  });

  it('scales to many rooms without leaking between any of them', async () => {
    const codes = ['RM2AAA', 'RM3AAA', 'RM4AAA', 'RM5AAA', 'RM6AAA'];
    const pairs = await Promise.all(
      codes.map(async (code) => ({ code, a: await join(code), b: await join(code) })),
    );
    expect(relay.rooms()).toBe(codes.length);

    for (const { code, a } of pairs) a.say(`from ${code}`);
    await settle();

    for (const { code, a, b } of pairs) {
      expect(b.heard).toEqual([`from ${code}`]);
      expect(a.heard).toEqual([]);
    }
  });
});

describe('the room code is the whole partition', () => {
  it('treats one code in any case as one table', async () => {
    // A link whose case got touched on the way must not open a second,
    // silent room: the phone that joins it has to land at the table.
    const [dm, player] = await Promise.all([join('KWXR7N'), join('kwxr7n')]);
    expect(relay.rooms()).toBe(1);

    dm.say('are you there?');
    await settle();
    expect(player.heard).toEqual(['are you there?']);
  });

  it('refuses a socket that names no room at all', async () => {
    const closed = await new Promise((done) => {
      const socket = new WebSocket(`ws://localhost:${relay.port()}/`);
      socket.on('close', (code) => done(code));
      socket.on('error', () => {});
      open.push(socket);
    });
    expect(closed).toBe(4000);
    expect(relay.rooms()).toBe(0);
  });
});

describe('forwarding and forgetting', () => {
  it('drops a room the moment its last member leaves', async () => {
    const one = await join('EMPTY2');
    expect(relay.rooms()).toBe(1);
    one.socket.close();
    await settle();
    expect(relay.rooms()).toBe(0);
  });

  it('ignores a binary frame - the protocol is text', async () => {
    const [sender, other] = await Promise.all([join('BYNARY'), join('BYNARY')]);
    sender.socket.send(Buffer.from([1, 2, 3]));
    sender.say('but text still travels');
    await settle();
    expect(other.heard).toEqual(['but text still travels']);
  });
});

/**
 * §135: what the relay refuses.
 *
 * Every one of these is traffic no table in a game ever produces, which is
 * the test for whether a limit is safe to add: a rule a real DM can trip is
 * a bug wearing a hardening's clothes.
 */
describe('what it turns away', () => {
  /**
   * Connect, and report whether the socket is still up a moment later.
   *
   * Not a race between `open` and `close`: the relay refuses by *closing*
   * an accepted socket, so a rejected join fires `open` first and a test
   * that resolved on it would report every refusal as a success.
   */
  const tryJoin = async (query) => {
    const socket = new WebSocket(`ws://localhost:${relay.port()}/${query}`);
    open.push(socket);
    let code = 0;
    socket.on('close', (why) => (code = why));
    socket.on('error', () => undefined);
    await settle();
    return { opened: socket.readyState === socket.OPEN, code, socket };
  };

  it('refuses anything that is not shaped like a room code', async () => {
    // Too short, too long, and characters the alphabet deliberately omits -
    // 0/O and 1/I/L, so nobody has to squint at a code over a table.
    for (const bad of ['ABC', 'ABCDEFG', 'ABCDE0', 'ABCDE1', 'ABCDEO', '../../etc']) {
      const out = await tryJoin(`?room=${encodeURIComponent(bad)}`);
      expect(out.opened, `${bad} should have been refused`).toBe(false);
    }
    expect(relay.rooms()).toBe(0);
  });

  it('still admits a real code, in any case it arrives in', async () => {
    const out = await tryJoin('?room=kwxr7n');
    expect(out.opened).toBe(true);
    expect(relay.rooms()).toBe(1);
  });

  it('never names a room for a probe, so scanning costs it nothing', async () => {
    await tryJoin('?room=SELECT*');
    await tryJoin('');
    expect(relay.rooms()).toBe(0);
  });

  it('fills a room and turns the next one away', async () => {
    const members = [];
    for (let i = 0; i < MAX_MEMBERS; i++) members.push(await tryJoin('?room=CRAMED'));
    expect(members.every((m) => m.opened)).toBe(true);

    const extra = await tryJoin('?room=CRAMED');
    expect(extra.opened).toBe(false);
    // And the table already seated is untouched by the refusal.
    expect(relay.rooms()).toBe(1);
  });

  it('drops a frame past the cap without dropping the connection', async () => {
    const [sender, other] = await Promise.all([join('BYGFRM'), join('BYGFRM')]);
    sender.say('x'.repeat(MAX_FRAME + 1));
    await settle();
    expect(other.heard).toEqual([]);

    // The socket is still up: an oversized broadcast costs the broadcast,
    // not the table.
    sender.say('and the table plays on');
    await settle();
    expect(other.heard).toEqual(['and the table plays on']);
  });
});

describe('a server left running (§170)', () => {
  it('lets go of a member that has gone silent, and keeps the ones that answer', async () => {
    const brisk = startRelay({ port: 0, heartbeat: 40 });
    const at = `ws://localhost:${brisk.port()}/?room=`;
    const gone = new WebSocket(`${at}GNEGNE`, { autoPong: false });
    const here = new WebSocket(`${at}HEREHE`);
    let dropped = false;
    gone.on('close', () => (dropped = true));
    await new Promise((done) => setTimeout(done, 400));
    expect(dropped).toBe(true);
    expect(here.readyState).toBe(WebSocket.OPEN);
    expect(brisk.rooms()).toBe(1);
    here.terminate();
    await brisk.close();
  });
});

describe('a relay that keeps tables', () => {
  let kept;
  let data;
  const key = 'a'.repeat(64);
  const other = 'b'.repeat(64);
  const view = { kind: 'state', roster: { entries: [] }, board: {} };
  const table = { version: 1, roster: { encounter: { secret: 'traps' } } };
  const call = (path, options) => fetch(`http://localhost:${kept.port()}/keep/${path}`, options);
  const get = (path, secret = key) => call(path, { headers: { Authorization: 'Bearer ' + secret } });
  const put = (path, body, secret = key) => call(path, {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const drop = (path, secret = key) => call(path, {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + secret },
  });

  beforeEach(async () => {
    data = await mkdtemp(pathJoin(tmpdir(), 'forge-keep-'));
    kept = startRelay({ port: 0, data, viewLimit: 256, tableLimit: 512, maxRooms: 1 });
  });

  afterEach(async () => {
    await kept.close();
    await rm(data, { recursive: true, force: true });
  });

  it('claims once, survives restart and keeps the private copy behind the key', async () => {
    expect((await put('aaaaaa/view', view)).status).toBe(200);
    expect((await put('AAAAAA/table', table, other)).status).toBe(403);
    expect((await put('AAAAAA/table', table)).status).toBe(200);
    const disk = await readFile(pathJoin(data, 'AAAAAA.json'), 'utf8');
    expect(disk).not.toContain(key);

    await kept.close();
    kept = startRelay({ port: 0, data });
    expect((await (await call('AAAAAA/view')).json()).value).toEqual(view);
    expect((await call('AAAAAA/table')).status).toBe(401);
    expect((await get('AAAAAA/table', other)).status).toBe(403);
    expect((await (await get('AAAAAA/table')).json()).value).toEqual(table);
    expect((await drop('AAAAAA/view', other)).status).toBe(403);
    expect((await drop('AAAAAA/view')).status).toBe(204);
    expect((await call('AAAAAA/view')).status).toBe(404);
    expect((await drop('AAAAAA/table')).status).toBe(204);
    expect((await put('AAAAAA/table', table, other)).status).toBe(200);
  });

  it('enforces expiry and the room limit', async () => {
    expect((await put('AAAAAA/view', view)).status).toBe(200);
    expect((await put('BBBBBB/view', view)).status).toBe(507);
    const stale = new Date(Date.now() - 91 * 86400000);
    await utimes(pathJoin(data, 'AAAAAA.json'), stale, stale);
    expect((await put('BBBBBB/view', view)).status).toBe(200);
    expect((await call('AAAAAA/view')).status).toBe(404);
  });

  it('refuses traversal, malformed JSON and bodies past either limit', async () => {
    for (const path of ['..%2fAAAAAA/view', '%2e%2e%5cAAAAAA/view', 'AAAAA0/view', '%FF/view']) {
      expect((await put(path, view)).status).toBe(404);
    }
    expect((await put('AAAAAA/view', { ...view, board: { tooBig: 'x'.repeat(256) } })).status).toBe(413);
    expect((await put('AAAAAA/table', { tooBig: 'x'.repeat(512) })).status).toBe(413);
    expect((await call('AAAAAA/view', { method: 'PUT', body: '{}' })).status).toBe(401);
    expect((await call('AAAAAA/view', {
      method: 'PUT', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: '{',
    })).status).toBe(400);
    expect((await put('AAAAAA/view', table)).status).toBe(400);
    expect((await put('AAAAAA/view', view, other)).status).toBe(200);
  });

  /** §177. */
  const jpeg = (body) => ({ src: 'data:image/jpeg;base64,' + body });
  it('keeps pictures behind the key, across a restart, and only for a room that is kept', async () => {
    expect((await put('AAAAAA/art/aaaa1111', jpeg('QUJD'))).status).toBe(404);
    expect((await put('AAAAAA/table', table)).status).toBe(200);
    expect((await put('AAAAAA/art/aaaa1111', jpeg('QUJD'))).status).toBe(200);
    expect((await put('AAAAAA/art/aaaa1111', jpeg('QUJD'), other)).status).toBe(403);
    expect((await call('AAAAAA/art')).status).toBe(401);
    expect((await call('AAAAAA/art/aaaa1111')).status).toBe(401);
    expect((await get('AAAAAA/art/aaaa1111', other)).status).toBe(403);
    await kept.close();
    kept = startRelay({ port: 0, data });
    expect(await (await get('AAAAAA/art')).json()).toEqual({ ids: ['aaaa1111'] });
    expect(await (await get('AAAAAA/art/aaaa1111')).json()).toEqual(jpeg('QUJD'));
    expect((await drop('AAAAAA/art/aaaa1111')).status).toBe(204);
    expect((await get('AAAAAA/art/aaaa1111')).status).toBe(404);
    // §274: a miniature is kept where the pictures are.
    const mini = { src: 'data:model/x-forge-mini;base64,QUJD' };
    expect((await put('AAAAAA/art/aaaa1111', mini)).status).toBe(200);
    expect(await (await get('AAAAAA/art/aaaa1111')).json()).toEqual(mini);
  });

  it('takes only pictures, only so many and only so large', async () => {
    await kept.close();
    kept = startRelay({ port: 0, data, artLimit: 200, maxArt: 2, artTotal: 260 });
    await put('AAAAAA/table', table);
    for (const src of ['data:text/html;base64,QUJD', 'https://example.com/x.jpg', 'data:image/jpeg;base64,<b>', 7]) {
      expect((await put('AAAAAA/art/aaaa1111', { src })).status).toBe(400);
    }
    expect((await put('AAAAAA/art/..%2fBBBB', jpeg('QUJD'))).status).toBe(404);
    expect((await put('AAAAAA/art/aaaa1111', jpeg('Q'.repeat(400)))).status).toBe(413);
    expect((await put('AAAAAA/art/aaaa1111', jpeg('QUJD'))).status).toBe(200);
    expect((await put('AAAAAA/art/aaaa2222', jpeg('Q'.repeat(100)))).status).toBe(200);
    expect((await put('AAAAAA/art/aaaa3333', jpeg('QUJD'))).status).toBe(507); // a third
    expect((await put('AAAAAA/art/aaaa1111', jpeg('Q'.repeat(150)))).status).toBe(507); // all told
  });

  it('never hands one table’s pictures to the next to claim its code', async () => {
    await put('AAAAAA/table', table);
    await put('AAAAAA/art/aaaa1111', jpeg('QUJD'));
    const stale = new Date(Date.now() - 91 * 86400000);
    await utimes(pathJoin(data, 'AAAAAA.json'), stale, stale);
    expect((await put('AAAAAA/table', table, other)).status).toBe(200);
    expect(await (await get('AAAAAA/art', other)).json()).toEqual({ ids: [] });
    // And they go with the private copy they belong to.
    await put('AAAAAA/art/aaaa1111', jpeg('QUJD'), other);
    await put('AAAAAA/view', view, other);
    await drop('AAAAAA/table', other);
    expect(await (await get('AAAAAA/art', other)).json()).toEqual({ ids: [] });
  });

  it('serializes simultaneous claims and limits requests per peer', async () => {
    const claims = await Promise.all([put('AAAAAA/view', view), put('AAAAAA/table', table, other)]);
    expect(claims.map((response) => response.status).sort()).toEqual([200, 403]);
    await kept.close();
    kept = startRelay({ port: 0, data, requestsPerMinute: 1 });
    expect((await call('health')).status).toBe(200);
    expect((await call('health')).status).toBe(429);
  });

  it('advertises CORS and no-store, and reports disabled mode', async () => {
    const preflight = await call('AAAAAA/table', {
      method: 'OPTIONS', headers: {
        Origin: 'https://app.example',
        'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'Authorization, Content-Type',
      },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
    expect(preflight.headers.get('Cache-Control')).toBe('no-store');
    expect((await (await call('health')).json()).keep).toBe(true);
    const disabled = await fetch(`http://localhost:${relay.port()}/keep/health`);
    expect(await disabled.json()).toEqual({ keep: false });
    expect(disabled.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('who the rate limit counts', () => {
  const asked = (remoteAddress, forwarded) =>
    callerOf({ socket: { remoteAddress }, headers: forwarded ? { 'x-forwarded-for': forwarded } : {} });
  it('is the caller a proxy on this machine names, and only then', () => {
    expect(asked('127.0.0.1', '1.1.1.1, 9.9.9.9')).toBe('9.9.9.9');
    expect(asked('::ffff:127.0.0.1', '9.9.9.9')).toBe('9.9.9.9');
    expect(asked('127.0.0.1')).toBe('127.0.0.1');
    expect(asked('8.8.8.8', '9.9.9.9')).toBe('8.8.8.8');
  });

  it('is the one the proxy names wherever the proxy is, when told there is one', () => {
    const req = { socket: { remoteAddress: '172.18.0.3' }, headers: { 'x-forwarded-for': '9.9.9.9' } };
    expect(callerOf(req)).toBe('172.18.0.3');
    expect(callerOf(req, true)).toBe('9.9.9.9');
  });
});
