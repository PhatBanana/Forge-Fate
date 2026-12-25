// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceSecret, dmAt } from './chairs';
import { resetForTests, webStorageAdapter } from './persist';
import { tableSession } from './sync';
import type { SessionEvents, SessionRole, TableMessage } from './sync';
import { fighter, rosterOf } from './test/factories';

/** §203: whose word a phone takes for the DM's. */

const room = { url: 'wss://relay.example', room: 'ABCDEF' };
const state = { kind: 'state', roster: rosterOf(fighter()) } satisfies TableMessage;
const key = (from: string | null) => ({ kind: 'talk', talk: { t: 'key', from, key: 'A'.repeat(87) + '=' } }) satisfies TableMessage;

class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket;
  readyState = 1;
  sent: TableMessage[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  constructor() {
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {}
}

beforeEach(() => {
  localStorage.clear();
  resetForTests(webStorageAdapter(localStorage));
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => vi.unstubAllGlobals());

function phone(role: SessionRole = 'seat') {
  const got: string[] = [];
  const others: string[] = [];
  const note = (what: string) => () => void got.push(what);
  const dm = dmAt(room);
  const session = tableSession(room, {
    roster: () => rosterOf(fighter()), plans: () => [], seats: () => [], seatId: () => 'c0',
    tableRoster: () => null, call: () => null, view: () => null, dm: () => dm,
  }, {
    onRoster: note('state'), onPlans: note('plans'), onSeats: note('seats'), onCall: note('call'), onAnswer: note('answer'),
    onArt: note('art'), onFace: note('face'), onRefused: note('refused'), onTalk: note('talk'), onJournal: note('journal'),
    onNamed: (name) => void got.push(`named ${name}`),
    onOtherDm: (name) => void others.push(name),
  } satisfies SessionEvents)!;
  session.setRole(role);
  const socket = FakeSocket.last;
  socket.onopen?.();
  return {
    dm, session, others,
    sent: () => socket.sent.splice(0),
    /** What gets through of what a device says. */
    hears: (from: string | undefined, message: TableMessage) => {
      got.length = 0;
      const text = JSON.stringify(message);
      socket.onmessage?.({ data: from === undefined ? text : `${deviceSecret()} ${from} ${text}` });
      return [...got];
    },
    greeted: (name: string) => {
      got.length = 0;
      socket.onmessage?.({ data: `${deviceSecret()} ${name} ` });
      return [...got];
    },
  };
}

describe('the DM a phone knows', () => {
  it('is the first it hears, and nobody else after that, a reload in between or not', () => {
    const one = phone();
    expect(one.hears('laptop', state)).toEqual(['state']);
    expect(one.hears('stranger', state)).toEqual([]);
    expect(one.others).toEqual(['stranger']);
    const again = phone();
    expect(again.hears('stranger', state)).toEqual([]);
    expect(again.hears('laptop', state)).toEqual(['state']);
    // Another room's is another DM.
    expect(dmAt({ ...room, room: 'GHJKMN' }).who()).toBeUndefined();
  });

  it('is the only one who can say anything a DM says', () => {
    const one = phone();
    one.dm.follow('laptop');
    const words: [TableMessage, string][] = [
      [state, 'state'],
      [{ kind: 'plans', plans: [] }, 'plans'],
      [{ kind: 'seats', seats: [] }, 'seats'],
      [{ kind: 'call', call: null }, 'call'],
      [{ kind: 'refused', rosterId: 'c0', why: 'no' }, 'refused'],
      [key(null), 'talk'],
      [{ kind: 'talk', talk: { t: 'table', mood: 'none', lines: [] } }, 'talk'],
      [{ kind: 'talk', talk: { t: 'no', to: 'c0', why: 'no' } }, 'talk'],
    ];
    for (const [word, what] of words) {
      expect(one.hears('stranger', word), what).toEqual([]);
      expect(one.hears('', word), what).toEqual([]);
      expect(one.hears('laptop', word), what).toEqual([what]);
    }
  });

  it('is not confused with another player, who is still heard', () => {
    const one = phone();
    one.dm.follow('laptop');
    expect(one.hears('tablet', key('c1'))).toEqual(['talk']);
    one.hears('tablet', { kind: 'hello' });
    one.hears('tablet', { kind: 'mark', rosterId: 'c1', mark: { do: 'hurt', amount: 1 } });
    expect(one.others).toEqual([]);
  });

  it('is the one whose "heard" lets a mark be forgotten', () => {
    const one = phone();
    one.dm.follow('laptop');
    one.hears('laptop', { kind: 'heard' });
    one.session.say({ kind: 'mark', id: 'm1', rosterId: 'c0', mark: { do: 'hurt', amount: 1 } });
    one.sent();
    one.hears('stranger', { kind: 'heard', id: 'm1' });
    one.hears('stranger', { kind: 'heard' });
    expect(one.sent()).toEqual([]);
    one.hears('laptop', { kind: 'heard' });
    expect(one.sent()).toMatchObject([{ kind: 'mark', id: 'm1' }]);
  });

  it('is somebody else once the player says so', () => {
    const one = phone();
    one.dm.follow('laptop');
    one.dm.follow('tablet');
    expect(one.hears('laptop', state)).toEqual([]);
    expect(one.hears('tablet', state)).toEqual(['state']);
    // One with no name can be chosen, and the last one does not take over.
    one.dm.follow('');
    expect(one.hears('laptop', state)).toEqual([]);
    expect(one.hears('', state)).toEqual(['state']);
  });

  it('gives way to one with a name, when it has none and nobody chose it', () => {
    const one = phone();
    expect(one.hears('', state)).toEqual(['state']);
    expect(one.dm.who()).toBeUndefined();
    expect(one.hears('laptop', state)).toEqual(['state']);
    expect(one.hears('', state)).toEqual([]);
  });

  it('is not learned away from the table, or on the DM’s own screen', () => {
    for (const role of ['off', 'host'] as const) {
      const one = phone(role);
      one.hears('stranger', state);
      expect(one.dm.who(), role).toBeUndefined();
      expect(one.others).toEqual([]);
    }
  });

  it('is anybody on a relay that gives no names', () => {
    const one = phone();
    one.dm.follow('laptop');
    expect(one.hears(undefined, state)).toEqual(['state']);
  });

  it('is told what the relay calls it', () => {
    const one = phone('host');
    expect(one.greeted('laptop')).toEqual(['named laptop']);
    // An empty frame from anybody reaches it looking the same.
    expect(one.greeted('stranger')).toEqual([]);
  });
});
