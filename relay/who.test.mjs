import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { relayWire, tableSession } from '../src/sync';
import { fighter, rosterOf } from '../src/test/factories';
import { startRelay } from './server.mjs';
import worker, { Room } from './worker.js';

/**
 * §193: the relay's word for who is speaking, and a mark that outlasts the
 * DM's page. Real sockets, and the app's own wire on the end of them.
 */

const ME = 'a'.repeat(22);
const YOU = 'b'.repeat(22);
let relay;
const open = [];

const join = (query, port = relay.port()) =>
  new Promise((done, fail) => {
    const socket = new WebSocket(`ws://localhost:${port}/?${query}`);
    const heard = [];
    socket.on('message', (data) => heard.push(data.toString()));
    socket.on('open', () => done({ socket, heard, say: (t) => socket.send(t) }));
    socket.on('error', fail);
    open.push(socket);
  });
const settle = () => new Promise((done) => setTimeout(done, 80));

beforeEach(() => {
  vi.stubGlobal('WebSocket', WebSocket);
  relay = startRelay({ port: 0 });
});
afterEach(async () => {
  for (const one of open.splice(0)) one.close();
  await relay.close();
  vi.unstubAllGlobals();
});

describe('the name a relay puts on a frame', () => {
  it('is outside the payload, the same after a reconnect, and never the secret', async () => {
    const dm = await join(`room=AAAAAA&me=${ME}`);
    const phone = await join(`room=AAAAAA&me=${YOU}`);
    phone.say('one');
    await settle();
    const [, name] = phone.heard[0].split(' ');
    expect(phone.heard).toEqual([`${YOU} ${name} `]);
    expect(name).toMatch(/^[0-9a-f]{24}$/);
    expect(dm.heard.slice(1)).toEqual([`${ME} ${name} one`]);
    phone.socket.close();
    const back = await join(`room=aaaaaa&me=${YOU}`);
    back.say(`${ME} forged two`);
    await settle();
    expect(dm.heard[2]).toBe(`${ME} ${name} ${ME} forged two`);
    expect(dm.heard.join()).not.toContain(YOU);
    // Another room, another name.
    const elsewhere = await join(`room=BBBBBB&me=${YOU}`);
    await settle();
    expect(elsewhere.heard[0]).not.toContain(name);
  });

  it('is not put on what an older app hears, and says so of what it sends', async () => {
    const dm = await join(`room=AAAAAA&me=${ME}`);
    const old = await join('room=AAAAAA');
    dm.say('to all');
    old.say('hello');
    await settle();
    expect(old.heard).toEqual(['to all']);
    expect(dm.heard.slice(1)).toEqual([`${ME}  hello`]);
  });

  it('is the same from the Worker', async () => {
    const made = [];
    class Pair {
      constructor() {
        const sent = [];
        const end = {
          sent, send: (t) => sent.push(t),
          serializeAttachment: (v) => (end.kept = structuredClone(v)),
          deserializeAttachment: () => end.kept ?? null,
        };
        made.push(end);
        return { 0: {}, 1: end };
      }
    }
    vi.stubGlobal('WebSocketPair', Pair);
    vi.stubGlobal('Response', class { constructor(body, init) { Object.assign(this, init); } });
    const seated = [];
    const room = new Room({ getWebSockets: () => seated, acceptWebSocket: (s) => seated.push(s) });
    const env = { ROOMS: { idFromName: (n) => n, get: () => room } };
    const node = [];
    for (const query of [`room=AAAAAA&me=${ME}`, `room=aaaaaa&me=${YOU}`, 'room=AAAAAA', 'room=AAAAAA&me=short']) {
      const request = new Request(`https://relay.example/?${query}`);
      const reply = await worker.fetch({ url: request.url, headers: { get: () => 'websocket' } }, env);
      expect(reply.status).toBe(101);
      node.push(await join(query));
    }
    for (const [i, one] of node.entries()) {
      one.say(`from ${i}`);
      await settle();
      await room.webSocketMessage(made[i], `from ${i}`);
    }
    expect(made.map((one) => one.sent)).toEqual(node.map((one) => one.heard));
  });
});

/** A phone's wire and a DM's page, as the app makes them. */
const at = (port) => ({ url: `ws://localhost:${port}`, room: 'AAAAAA' });
const hurt = (id, amount = 1) => ({ kind: 'mark', rosterId: 'c0', id, mark: { do: 'hurt', amount } });
const store = () => {
  const ids = new Set();
  return { has: (id) => ids.has(id), add: (id) => ids.add(id), ids };
};

/** One DM's page. `marks` outlives it, as what is stored does. */
const page = (port, marks, made, role = 'host') => {
  const session = tableSession(at(port), {
    roster: () => rosterOf(fighter()), plans: () => [], seats: () => [], seatId: () => null,
    tableRoster: () => null, call: () => null, view: () => null, ...(marks && { marks }),
  }, {
    onRoster: (roster) => made.push(roster.entries[0].play.damage), onPlans: () => {}, onSeats: () => {}, onCall: () => {}, onAnswer: () => {},
  });
  session.setRole(role);
  open.push(session);
  return session;
};
const phone = (port) => {
  const wire = relayWire(at(port), () => wire.send({ kind: 'hello' }));
  open.push(wire);
  return wire;
};

describe('a mark and the DM’s page', () => {
  it('is said again, in order, to a page that reloads, and made once', async () => {
    const marks = store();
    const made = [];
    const first = page(relay.port(), marks, made);
    await settle();
    const wire = phone(relay.port());
    await settle();
    wire.send(hurt('m0'));
    await settle();
    expect([...marks.ids]).toEqual(['m0']);

    first.close();
    await settle();
    // The phone's own line never dropped, so nothing tells it.
    wire.send(hurt('m1'));
    wire.send({ kind: 'mark', rosterId: 'c0', id: 'turn', mark: { do: 'change', turn: { spend: ['action'] } } });
    wire.send(hurt('m2'));
    await settle();
    const second = page(relay.port(), marks, made);
    await settle();
    expect([...marks.ids]).toEqual(['m0', 'm1', 'm2']);
    expect(made).toHaveLength(3);
    second.close();
    page(relay.port(), marks, made);
    await settle();
    expect(made).toHaveLength(3);
  });

  it('waits for a DM who is on another screen', async () => {
    const marks = store();
    const dm = page(relay.port(), marks, []);
    await settle();
    const wire = phone(relay.port());
    await settle();
    dm.setRole('off');
    wire.send(hurt('m1'));
    await settle();
    expect(marks.ids.size).toBe(0);
    dm.setRole('host');
    await settle();
    expect([...marks.ids]).toEqual(['m1']);
  });

  it('is said once to an older page, which would make it twice', async () => {
    const made = [];
    const old = page(relay.port(), null, made);
    await settle();
    const wire = phone(relay.port());
    await settle();
    wire.send(hurt('m1'));
    await settle();
    old.announce('call');
    old.announce('plans');
    // Then the DM reloads into this one, and it is still not said again.
    old.close();
    const marks = store();
    page(relay.port(), marks, made);
    await settle();
    expect(made).toHaveLength(1);
    expect(marks.ids.size).toBe(0);
  });

  it('works the same through a relay that has not learned to name anybody', async () => {
    const server = new WebSocketServer({ port: 0 });
    server.on('connection', (socket) => socket.on('message', (data) => {
      for (const other of server.clients) if (other !== socket) other.send(data.toString());
    }));
    const { port } = server.address();
    const marks = store();
    const from = [];
    const listener = relayWire(at(port));
    open.push(listener);
    listener.onMessage((message, who) => from.push([message.kind, who]));
    page(port, marks, []);
    await settle();
    const wire = phone(port);
    await settle();
    wire.send(hurt('m1'));
    // A name of its own making gets a stranger nowhere here either.
    const stranger = await join('', port);
    stranger.say(`${ME} somebody ${JSON.stringify(hurt('m2'))}`);
    await settle();
    expect([...marks.ids]).toEqual(['m1']);
    expect(from.every(([, who]) => who === undefined)).toBe(true);
    for (const one of server.clients) one.terminate();
    server.close();
  });

  it('gives the app the sender, and a refusal to the device it is for', async () => {
    const dm = relayWire(at(relay.port()));
    const said = [];
    dm.onMessage((message, who) => said.push([message.kind, who]));
    const seat = relayWire(at(relay.port()));
    const got = [];
    seat.onMessage((message) => got.push(message));
    open.push(dm, seat);
    await settle();
    seat.send({ kind: 'hello' });
    await settle();
    const [[, who]] = said;
    expect(who).toMatch(/^[0-9a-f]{24}$/);
    dm.send({ kind: 'refused', rosterId: 'c0', why: 'theirs', to: 'f'.repeat(24) });
    dm.send({ kind: 'refused', rosterId: 'c0', why: 'yours', to: who });
    dm.send({ kind: 'refused', rosterId: 'c0', why: 'anybody' });
    await settle();
    expect(got.map((m) => m.why)).toEqual(['yours', 'anybody']);
  });
});
