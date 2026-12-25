import { describe, expect, it, vi } from 'vitest';
import {
  CHAT_LIMIT,
  HISTORY_LIMIT,
  MAX_PARTS,
  MAX_THROWN,
  addLines,
  hostAnswer,
  isTalk,
  knownSquare,
  makeLimiter,
  makeRoll,
  openLines,
  openThrow,
  rollLine,
  showsLine,
  tidy,
  trimmed,
} from './tableTalk';
import type { ChatLine, HostWorld, Talk } from './tableTalk';
import { packSquares } from './squares';
import type { PlayersBoard } from './playersView';
import { hostApply, isTableMessage, pairedWires, seatApply, tableSession } from './sync';
import type { SessionEvents, SessionWorld } from './sync';
import type { Roster } from './storage';

/** §172. A small board with three squares found. */
const board = (over: Partial<PlayersBoard> = {}): PlayersBoard => ({
  size: 'small',
  layout: { rooms: [], corridors: [], doors: [], traps: [] },
  terrain: {},
  elevation: {},
  sprung: [],
  gloom: {},
  zones: [],
  tokens: [],
  fog: {
    visible: packSquares(['2,2'], { width: 36, height: 27 }),
    explored: packSquares(['2,2', '3,2', '4,2'], { width: 36, height: 27 }),
  },
  eyes: {},
  steps: null,
  moves: true,
  ...over,
});

const world = (over: Partial<HostWorld> = {}): HostWorld => {
  let n = 0;
  return {
    nameOf: (id) => ({ a: 'Wren', b: 'Odo' })[id as 'a' | 'b'] ?? null,
    board: () => board(),
    rng: () => 0.5,
    now: 1000,
    id: () => `id${++n}`,
    limiter: makeLimiter(),
    ...over,
  };
};

const line = (over: Partial<ChatLine> = {}): ChatLine => ({
  id: 'l1',
  at: 1,
  from: 'a',
  by: 'Wren',
  text: 'hello',
  ...over,
});

const emptyRoster = (): Roster => ({ entries: [], activeId: '' });

const aRoll = makeRoll({ from: null, by: 'DM' }, { count: 2, sides: 6, modifier: 3 }, () => 0.5, 'r');

describe('what a stranger could have sent', () => {
  it('admits the three questions and the five answers', () => {
    const good: Talk[] = [
      { t: 'ask-ping', from: 'a', at: { x: 1, y: 2 } },
      // §227: the top storey of eight.
      { t: 'ask-ping', from: 'a', at: { x: 7127, y: 95 } },
      { t: 'ask-chat', from: 'a', text: 'hi', whisper: true },
      { t: 'ask-roll', from: 'a', count: 2, sides: 6, modifier: -1 },
      { t: 'ping', id: 'p', from: null, by: 'DM', at: { x: 0, y: 0 } },
      { t: 'line', line: line() },
      { t: 'roll', roll: aRoll, at: 1 },
      { t: 'table', mood: 'rain', lines: [line()] },
      { t: 'no', to: 'a', why: 'Slow down a moment.' },
    ];
    for (const talk of good) expect(isTalk(talk), talk.t).toBe(true);
  });

  it('refuses forged and oversized ones', () => {
    const bad: unknown[] = [
      null,
      'ping',
      { t: 'nonsense' },
      { t: 'ask-ping', from: 'a', at: { x: -1, y: 0 } },
      { t: 'ask-ping', from: 'a', at: { x: 1.5, y: 0 } },
      { t: 'ask-ping', from: 'a', at: { x: 1e9, y: 0 } },
      { t: 'ask-ping', from: 'x'.repeat(81), at: { x: 1, y: 1 } },
      { t: 'ask-chat', from: 'a', text: 'x'.repeat(CHAT_LIMIT + 1) },
      { t: 'ask-chat', from: 'a', text: '' },
      { t: 'ask-chat', from: 'a', text: { toString: 'x' } },
      { t: 'ask-chat', text: 'who am I' },
      { t: 'ask-roll', from: 'a', count: 0, sides: 6, modifier: 0 },
      { t: 'ask-roll', from: 'a', count: 1000, sides: 6, modifier: 0 },
      { t: 'ask-roll', from: 'a', count: 1, sides: 7, modifier: 0 },
      { t: 'ask-roll', from: 'a', count: 1, sides: 6, modifier: 1e6 },
      { t: 'roll', roll: { ...aRoll, total: 99 }, at: 1 },
      { t: 'roll', roll: { ...aRoll, values: [7], total: 10 }, at: 1 },
      { t: 'roll', roll: { ...aRoll, values: Array(21).fill(1), total: 24 }, at: 1 },
      { t: 'line', line: line({ by: 'x'.repeat(41) }) },
      { t: 'line', line: { ...line(), at: 'now' } },
      { t: 'table', mood: 'screaming', lines: [] },
      { t: 'table', mood: 'none', lines: Array(HISTORY_LIMIT + 1).fill(line()) },
      { t: 'table', mood: 'none', lines: [line(), null] },
    ];
    for (const talk of bad) {
      expect(isTalk(talk), JSON.stringify(talk)?.slice(0, 80)).toBe(false);
      expect(isTableMessage({ kind: 'talk', talk })).toBe(false);
    }
  });

  it('is one message kind that changes no store on either side', () => {
    const message = { kind: 'talk', talk: { t: 'ask-chat', from: 'a', text: 'hi' } } as const;
    expect(isTableMessage(message)).toBe(true);
    expect(hostApply(message, emptyRoster(), [])).toEqual({});
    expect(seatApply(message)).toEqual({});
  });
});

describe('the DM’s rules', () => {
  it('says nothing to somebody who is not at this table', () => {
    expect(hostAnswer({ t: 'ask-chat', from: 'zz', text: 'hi' }, world())).toBeNull();
  });

  it('names the sender from its own roster and tidies the words', () => {
    expect(hostAnswer({ t: 'ask-chat', from: 'a', text: '  hi\u202e there\n ' }, world())).toEqual({
      t: 'line',
      line: { id: 'id1', at: 1000, from: 'a', by: 'Wren', text: 'hi  there' },
    });
    expect(hostAnswer({ t: 'ask-chat', from: 'a', text: ' \n ' }, world())).toBeNull();
    expect(tidy('x'.repeat(400))).toHaveLength(CHAT_LIMIT);
  });

  it('marks a whisper as one, for the DM only', () => {
    const answer = hostAnswer({ t: 'ask-chat', from: 'a', text: 'psst', whisper: true }, world());
    expect(answer).toMatchObject({ t: 'line', line: { to: 'dm' } });
  });

  it('rolls the dice itself', () => {
    const answer = hostAnswer({ t: 'ask-roll', from: 'a', count: 3, sides: 8, modifier: 2 }, world());
    expect(answer).toMatchObject({
      t: 'roll',
      roll: { from: 'a', by: 'Wren', values: [5, 5, 5], total: 17 },
    });
    expect(isTalk(answer)).toBe(true);
  });

  it('takes a ping only on ground the party has found', () => {
    const at = { x: 3, y: 2 };
    expect(hostAnswer({ t: 'ask-ping', from: 'a', at }, world())).toMatchObject({ t: 'ping', by: 'Wren', at });
    expect(hostAnswer({ t: 'ask-ping', from: 'a', at: { x: 20, y: 20 } }, world())).toBeNull();
    expect(hostAnswer({ t: 'ask-ping', from: 'a', at }, world({ board: () => null }))).toBeNull();
    // §218: found by a friend is not found, when each has their own map.
    const apart = board({ own: { a: packSquares(['2,2'], { width: 36, height: 27 }) } });
    expect(hostAnswer({ t: 'ask-ping', from: 'a', at }, world({ board: () => apart }))).toBeNull();
    expect(hostAnswer({ t: 'ask-ping', from: 'a', at: { x: 2, y: 2 } }, world({ board: () => apart }))).not.toBeNull();
    // With the fog off it is only a question of being on the board.
    expect(knownSquare(board({ fog: null }), { x: 35, y: 26 })).toBe(true);
    expect(knownSquare(board({ fog: null }), { x: 36, y: 0 })).toBe(false);
  });

  it('turns a flood away, says so once, and lets it back later', () => {
    const limiter = makeLimiter();
    const ask = { t: 'ask-chat', from: 'a', text: 'spam' } as const;
    const answers = Array.from({ length: 12 }, () => hostAnswer(ask, world({ limiter }))?.t ?? null);
    expect(answers.filter((t) => t === 'line')).toHaveLength(8);
    expect(answers.slice(8)).toEqual(['no', null, null, null]);
    // Somebody else is not caught by it.
    expect(hostAnswer({ ...ask, from: 'b' }, world({ limiter }))?.t).toBe('line');
    expect(hostAnswer(ask, world({ limiter, now: 12_000 }))?.t).toBe('line');
  });

  it('caps the whole room as well as each chair', () => {
    const everyone = world({ nameOf: (id) => id });
    let said = 0;
    for (let i = 0; i < 100; i++) {
      if (hostAnswer({ t: 'ask-chat', from: `p${i}`, text: 'hi' }, everyone)?.t === 'line') said += 1;
    }
    expect(said).toBe(40);
  });
});

describe('what is kept and who sees it', () => {
  it('keeps a hundred lines, each once', () => {
    let lines: ChatLine[] = [];
    for (let i = 0; i < 150; i++) lines = addLines(lines, [line({ id: `${i}`, at: i })]);
    expect(lines).toHaveLength(HISTORY_LIMIT);
    expect(lines[0].id).toBe('50');
    expect(addLines(lines, [lines[3]])).toBe(lines);
  });

  it('tells a newcomer nothing whispered or secret', () => {
    const secret = rollLine({ ...aRoll, secret: true }, 2);
    expect(openLines([line(), line({ id: 'w', to: 'dm' }), secret])).toEqual([line()]);
  });

  it('shows a whisper to its two ends and a secret to the DM', () => {
    const mine = line({ to: 'dm' });
    const theirs = line({ id: 'x', from: null, by: 'DM', to: 'b' });
    expect(showsLine(mine, 'seat', 'a')).toBe(true);
    expect(showsLine(mine, 'seat', 'b')).toBe(false);
    expect(showsLine(theirs, 'seat', 'b')).toBe(true);
    expect(showsLine(theirs, 'seat', 'a')).toBe(false);
    expect(showsLine(theirs, 'seat', null)).toBe(false);
    expect(showsLine(mine, 'dm', null)).toBe(true);
    expect(showsLine(line({ from: null, secret: true }), 'seat', 'a')).toBe(false);
  });
});

describe('through the session', () => {
  const sessionWorld: SessionWorld = {
    roster: emptyRoster,
    plans: () => [],
    seats: () => [],
    seatId: () => null,
    tableRoster: () => null,
    call: () => null,
    view: () => null,
  };
  const events = (onTalk: (talk: Talk) => void): SessionEvents => ({
    onRoster: vi.fn(),
    onPlans: vi.fn(),
    onSeats: vi.fn(),
    onCall: vi.fn(),
    onAnswer: vi.fn(),
    onTalk,
  });

  it('hands talk to the table and the seat, and to no other screen', () => {
    const [a, b] = pairedWires();
    const atHost = vi.fn();
    const atSeat = vi.fn();
    const host = tableSession(null, sessionWorld, events(atHost), a)!;
    const seat = tableSession(null, sessionWorld, events(atSeat), b)!;
    const ask: Talk = { t: 'ask-chat', from: 'a', text: 'hi' };
    seat.say({ kind: 'talk', talk: ask });
    expect(atHost).not.toHaveBeenCalled();
    host.setRole('host');
    seat.setRole('seat');
    seat.say({ kind: 'talk', talk: ask });
    host.say({ kind: 'talk', talk: { t: 'no', to: 'a', why: 'no' } });
    expect(atHost).toHaveBeenCalledWith(ask);
    expect(atSeat).toHaveBeenCalledWith({ t: 'no', to: 'a', why: 'no' });
  });
});

describe('§226: dice from the fight', () => {
  const part = { what: 'Longsword to hit', dice: [{ sides: 20, value: 4, out: true as const }, { sides: 20, value: 17 }], total: 22 };
  const mine = { ...part, from: 'a', by: 'Wren' };

  it('takes a throw off the wire only when it is one', () => {
    const ask = (parts: unknown) => isTalk({ t: 'ask-show', from: 'a', id: 'x', parts });
    expect(ask([part])).toBe(true);
    expect(isTalk({ t: 'throw', throw: { id: 'x', parts: [mine, { ...mine, from: null }] } })).toBe(true);
    for (const bad of [
      [],
      Array(MAX_PARTS + 1).fill(part),
      [{ ...part, dice: [] }],
      [{ ...part, dice: Array(MAX_THROWN + 1).fill({ sides: 6, value: 1 }) }],
      [{ ...part, dice: [{ sides: 7, value: 1 }] }],
      [{ ...part, dice: [{ sides: 6, value: 7 }] }],
      [{ ...part, what: 'x'.repeat(81) }],
      [{ ...part, total: '22' }],
    ]) expect(ask(bad)).toBe(false);
    expect(isTalk({ t: 'throw', throw: { id: 'x', parts: [part] } })).toBe(false);
  });

  it('keeps the DM’s own parts back, and says nothing when that is all', () => {
    const secret = { ...mine, from: null, by: 'Ogre', secret: true as const };
    expect(openThrow({ id: 'x', parts: [secret, mine] })).toEqual({ id: 'x', parts: [mine] });
    expect(openThrow({ id: 'x', parts: [secret] })).toBeNull();
  });

  it('puts the name on a player’s roll itself', () => {
    const answer = hostAnswer({ t: 'ask-show', from: 'a', id: 'x', parts: [{ ...part, by: 'The DM' } as never] }, world());
    expect(answer).toEqual({ t: 'throw', throw: { id: 'x', parts: [mine] } });
  });

  it('cuts a long throw to what the other end takes', () => {
    const long = trimmed(Array(20).fill({ ...part, what: 'x'.repeat(200), dice: Array(90).fill({ sides: 6, value: 1 }) }));
    expect(isTalk({ t: 'ask-show', from: 'a', id: 'x', parts: long })).toBe(true);
  });
});
