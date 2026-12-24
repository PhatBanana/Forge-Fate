// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chairsAt, deviceSecret, dmAt } from './chairs';
import type { ChairAsk } from './chairs';
import { heardMarks } from './heardMarks';
import { hpNow } from './play';
import { deriveBuild } from './engine/character';
import { exportAll, resetForTests, webStorageAdapter } from './persist';
import { pairedWires, tableSession } from './sync';
import type { SessionEvents, SessionWorld, TableMessage, TableWire } from './sync';
import type { Roster } from './storage';
import { fighter, rosterOf, wizard } from './test/factories';

/** §193: who may speak for a character, and a mark said twice. */

const room = { url: 'wss://relay.example', room: 'ABCDEF' };
const hurt = (amount: number, id?: string) =>
  ({ kind: 'mark', rosterId: 'c0', mark: { do: 'hurt', amount }, ...(id && { id }) }) satisfies TableMessage;
const chair = (rosterId = 'c0', playerName = 'Alex') => ({ id: 's1', rosterId, playerName, claimedAt: 1 });

beforeEach(() => {
  localStorage.clear();
  resetForTests(webStorageAdapter(localStorage));
});

/** A DM's screen on one end, and on the other whoever the relay says it is. */
function dm(over: Partial<SessionWorld> = {}, start: Roster = rosterOf(fighter(), wizard())) {
  const [plain, other] = pairedWires();
  let from: string | undefined;
  const wire: TableWire = { ...plain, onMessage: (handler) => plain.onMessage((m) => handler(m, from)) };
  const heard: TableMessage[] = [];
  other.onMessage((m) => heard.push(m));
  let roster = start;
  let seats: unknown[] = [];
  const asks: ChairAsk[] = [];
  const events = {
    onRoster: (next: Roster) => (roster = next),
    onPlans: vi.fn(),
    onSeats: (next: unknown[]) => (seats = next),
    onCall: vi.fn(),
    onAnswer: vi.fn(),
    onStep: vi.fn(),
    onAct: vi.fn(),
    onTalk: vi.fn(),
    onChairAsk: (ask: ChairAsk) => asks.push(ask),
  } satisfies SessionEvents;
  const chairs = chairsAt(room);
  const session = tableSession(room, {
    roster: () => roster, plans: () => [], seats: () => [], seatId: () => null, tableRoster: () => null,
    call: () => null, view: () => null, chairs: () => chairs, marks: heardMarks(), ...over,
  }, events, wire)!;
  session.setRole('host');
  heard.length = 0;
  return {
    heard, asks, events, chairs,
    roster: () => roster,
    seats: () => seats,
    lost: () => {
      const { build, play } = roster.entries[0];
      const max = deriveBuild(build).hp.total;
      return max - hpNow(play, max);
    },
    says: (device: string | undefined, message: TableMessage) => {
      from = device;
      heard.length = 0;
      other.send(message);
      return heard.map((m) => m.kind);
    },
  };
}

describe('a chair and the device in it', () => {
  it('takes what its device says, and turns another away with the reason', () => {
    const table = dm();
    table.says('phone', { kind: 'sit', seat: chair() });
    table.says('phone', hurt(3));
    expect(table.lost()).toBe(3);
    expect(table.says('stranger', hurt(5))).toEqual(['refused']);
    expect(table.lost()).toBe(3);
    expect(table.heard[0]).toMatchObject({ kind: 'refused', rosterId: 'c0', to: 'stranger' });
  });

  it('turns away every way of speaking for somebody', () => {
    const table = dm();
    table.says('phone', { kind: 'sit', seat: chair() });
    const others: TableMessage[] = [
      { kind: 'step', rosterId: 'c0', to: { x: 1, y: 1 } },
      { kind: 'act', rosterId: 'c0', id: 'a', turn: 't', act: { type: 'end' } },
      { kind: 'answer', rosterId: 'c0', total: 20 },
      { kind: 'roll', roll: { rosterId: 'c0', label: 'x', total: 1, detail: 'x' } },
      { kind: 'talk', talk: { t: 'ask-chat', from: 'c0', text: 'I am Alex' } },
      { kind: 'journal', news: { t: 'write', id: 'n', rosterId: 'c0', text: 'I am Alex' } },
    ];
    const before = table.roster();
    for (const one of others) expect(table.says('stranger', one), one.kind).toEqual(['refused']);
    // Its key, and its leaving, are passed over in silence.
    expect(table.says('stranger', { kind: 'talk', talk: { t: 'key', from: 'c0', key: 'k' } })).toEqual([]);
    expect(table.says('stranger', { kind: 'leave', rosterId: 'c0' })).toEqual([]);
    expect(table.chairs.holder('c0')).toBe('phone');
    expect(table.roster()).toBe(before);
    for (const said of [table.events.onStep, table.events.onAct, table.events.onAnswer, table.events.onTalk]) {
      expect(said).not.toHaveBeenCalled();
    }
    // The same things from the one who sits there are taken.
    for (const one of others) table.says('phone', one);
    expect(table.events.onStep).toHaveBeenCalledOnce();
    expect(table.events.onAct).toHaveBeenCalledOnce();
  });

  it('a plan is for the character it moves, whatever id it goes by', () => {
    const roster = rosterOf(fighter());
    roster.encounter = {
      ...dm().roster().encounter!,
      combatants: [{ kind: 'character', id: 'cbt1', rosterId: 'c0' }],
    } as unknown as Roster['encounter'];
    const table = dm({}, roster);
    table.says('phone', { kind: 'sit', seat: chair() });
    table.says('stranger', { kind: 'intent', op: 'withdraw', combatantId: 'cbt1' });
    expect(table.events.onPlans).not.toHaveBeenCalled();
    table.says('phone', { kind: 'intent', op: 'withdraw', combatantId: 'cbt1' });
    expect(table.events.onPlans).toHaveBeenCalledOnce();
  });

  it('asks the DM about a second device, which has the chair once they say so', () => {
    const table = dm();
    table.says('phone', { kind: 'sit', seat: chair() });
    expect(table.says('tablet', { kind: 'sit', seat: chair() })).toEqual(['seats', 'refused']);
    expect(table.asks).toEqual([{ seat: chair(), device: 'tablet' }]);
    table.chairs.give('c0', 'tablet');
    table.says('tablet', hurt(2));
    expect(table.says('phone', hurt(2))).toEqual(['refused']);
    expect(table.lost()).toBe(2);
  });

  it('is open again when its device leaves, and is kept through a reload when it does not', () => {
    dm().says('phone', { kind: 'sit', seat: chair() });
    const reloaded = dm();
    expect(reloaded.says('quick', { kind: 'sit', seat: chair() })).toContain('refused');
    reloaded.says('phone', { kind: 'leave', rosterId: 'c0' });
    expect(reloaded.says('quick', { kind: 'sit', seat: chair() })).toEqual([]);
    expect(reloaded.chairs.holder('c0')).toBe('quick');
    // Another room knows nobody.
    expect(chairsAt({ ...room, room: 'GHJKMN' }).holder('c0')).toBeUndefined();
  });

  it('turns nobody away where the relay says nothing, even from a chair that is held', () => {
    const table = dm();
    table.says('phone', { kind: 'sit', seat: chair() });
    table.says(undefined, hurt(3));
    expect(table.lost()).toBe(3);
    table.says(undefined, { kind: 'sit', seat: chair('c1') });
    expect(table.chairs.holder('c1')).toBeUndefined();
  });

  it('lets an app that gives no name play from an open chair, and not from a held one', () => {
    const table = dm();
    table.says('', { kind: 'sit', seat: chair() });
    table.says('', hurt(3));
    expect(table.lost()).toBe(3);
    expect(table.chairs.holder('c0')).toBeUndefined();
    table.says('phone', { kind: 'sit', seat: chair() });
    expect(table.says('', hurt(3))).toEqual(['refused']);
  });
});

describe('a mark said twice', () => {
  it('is made once and answered both times, a reload in between or not', () => {
    const table = dm();
    expect(table.says('phone', hurt(3, 'm1'))).toEqual(['heard']);
    expect(table.says('phone', hurt(3, 'm1'))).toEqual(['heard']);
    expect(table.lost()).toBe(3);
    const reloaded = dm({}, table.roster());
    expect(reloaded.says('phone', hurt(3, 'm1'))).toEqual(['heard']);
    expect(reloaded.says('phone', hurt(3, 'm2'))).toEqual(['heard']);
    expect(reloaded.lost()).toBe(6);
  });

  it('is answered when it is refused too, or it would be said for ever', () => {
    const table = dm();
    const cast = { kind: 'mark', rosterId: 'c0', id: 'm1', mark: { do: 'change', slots: { 1: 1 } } } satisfies TableMessage;
    expect(table.says('phone', cast)).toEqual(['heard', 'refused']);
    table.says('phone', { kind: 'sit', seat: chair() });
    expect(table.says('stranger', hurt(1, 'm2'))).toEqual(['heard', 'refused']);
  });
});

describe('what a device is known by', () => {
  it('is the same each time, and stays out of a backup', async () => {
    const mine = deviceSecret();
    expect(mine).toMatch(/^[\w-]{22}$/);
    expect(deviceSecret()).toBe(mine);
    chairsAt(room).give('c0', 'phone');
    heardMarks().add('m1');
    dmAt(room).follow('laptop');
    expect(JSON.stringify(await exportAll())).not.toMatch(/device|chairs|laptop|heard-marks/);
  });
});
