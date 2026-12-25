import { rollNotation, TABLE_DICE } from './engine/dice';
import type { Rng } from './engine/dice';
import { MAP_SIZES } from './engine/dungeon';
import { onMap } from './engine/storeys';
import type { Square } from './encounter';
import { ownBoard } from './playersView';
import { unpackSquares } from './squares';
import type { PlayersBoard } from './playersView';
import { keyOf } from './terrain';
import { signed } from './format';
import { isMood } from './ambience';
import type { Mood } from './ambience';
import { isPublicKey, isSealed } from './whisper';
import type { Sealed } from './whisper';

/**
 * §172: what the table says to itself - a finger on a square, a line of chat,
 * a handful of dice, and the sound of the place.
 *
 * One wire message family, `talk`, and §92's rule inside it. A seat only ever
 * *asks* (`ask-ping`, `ask-chat`, `ask-roll`); the DM's device checks the
 * question and says what happened (`ping`, `line`, `roll`, `table`). The two
 * directions have different names on purpose, so no device can mistake
 * another player's question for the table's answer.
 *
 * The relay hands every frame to every device in the room. So a whisper goes
 * `sealed` (§181): the same question and the same answer, in a box one other
 * device can open, and never in the clear. A DM's secret roll is not sent.
 */

export const CHAT_LIMIT = 300;
export const HISTORY_LIMIT = 100;
export const PING_MS = 3000;
export const DICE = TABLE_DICE;
export const MAX_DICE = 20;
export const MAX_MODIFIER = 99;
/** A name as it is printed beside a ping or a line. */
export const NAME_LIMIT = 40;

/** A roll as everybody sees it: the faces decide, the total is their sum. */
export interface TableRoll {
  id: string;
  /** The roster entry who rolled; null is the DM. */
  from: string | null;
  by: string;
  sides: number;
  modifier: number;
  values: number[];
  total: number;
  /** The DM's own, never sent. */
  secret?: true;
}

/** §226: one die as it lies on the table. */
export interface ThrownDie {
  sides: number;
  value: number;
  /** The d20 that advantage or disadvantage dropped. */
  out?: true;
}

/** What one creature rolled for one thing. */
export interface ThrowPart {
  /** The roster entry whose it is; null is the DM. */
  from: string | null;
  by: string;
  /** `Longsword to hit`, `2d6+3`. Never whom it was aimed at or what it had to beat. */
  what: string;
  dice: ThrownDie[];
  total: number;
  /** The DM's own, never sent. */
  secret?: true;
}

/** Everything that hits the table at once. */
export interface Throw {
  id: string;
  parts: ThrowPart[];
  /** Said somewhere else already, so the card need not be read out. */
  quiet?: true;
}

/** What a seat says it rolled for itself. The DM's device adds the name. */
export type ShownRoll = Pick<ThrowPart, 'what' | 'dice' | 'total'>;

export const MAX_PARTS = 12;
export const MAX_THROWN = 60;
const WHAT_LIMIT = 80;

/** Cut to what the other end will take. */
export const trimmed = <T extends ShownRoll>(parts: T[]): T[] =>
  parts.slice(0, MAX_PARTS).map((p) => ({ ...p, what: p.what.slice(0, WHAT_LIMIT), dice: p.dice.slice(0, MAX_THROWN) }));

/** What the players may see of it, or null when that is nothing. */
export function openThrow(thrown: Throw): Throw | null {
  const parts = thrown.parts.filter((p) => !p.secret);
  return parts.length ? { id: thrown.id, parts } : null;
}

export interface ChatLine {
  id: string;
  /** When the DM's device took it. */
  at: number;
  /** The roster entry who said it; null is the DM. */
  from: string | null;
  by: string;
  text: string;
  /** A whisper: the roster entry it is for, or `dm`. */
  to?: string;
  toName?: string;
  /** Set on the line a roll leaves behind. */
  rolled?: true;
  secret?: true;
}

export type Talk =
  // Seat → host.
  | { t: 'ask-ping'; from: string; at: Square }
  | { t: 'ask-chat'; from: string; text: string; whisper?: boolean }
  | { t: 'ask-roll'; from: string; count: number; sides: number; modifier: number }
  | { t: 'ask-show'; from: string; id: string; parts: ShownRoll[] }
  // Host → seats.
  | { t: 'ping'; id: string; from: string | null; by: string; at: Square }
  | { t: 'line'; line: ChatLine }
  | { t: 'roll'; roll: TableRoll; at: number }
  | { t: 'throw'; throw: Throw }
  | { t: 'table'; mood: Mood; lines: ChatLine[] }
  | { t: 'no'; to: string; why: string }
  // §181, both ways: the public half of this page's key, and a whisper.
  | { t: 'key'; from: string | null; key: string }
  | Sealed;

export type TalkAsk = Extract<Talk, { t: 'ask-ping' | 'ask-chat' | 'ask-roll' | 'ask-show' }>;

export const isAsk = (talk: Talk): talk is TalkAsk => talk.t.startsWith('ask-');

// ----------------------------------------------------------- off the wire

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isText = (v: unknown, most: number): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= most;
const isInt = (v: unknown, least: number, most: number): v is number =>
  Number.isInteger(v) && (v as number) >= least && (v as number) <= most;
/** Storeys are a thousand apart (§178), and this let only the first by until
    §227. The host checks the real board. */
const isSquare = (v: unknown): v is Square =>
  isObject(v) && isInt(v.x, 0, 7999) && isInt(v.y, 0, 199);
const isFrom = (v: unknown): v is string | null => v === null || isText(v, 80);
const isDie = (v: unknown): v is number => (DICE as readonly number[]).includes(v as number);

const isRoll = (v: unknown): v is TableRoll =>
  isObject(v) &&
  isText(v.id, 64) &&
  isFrom(v.from) &&
  isText(v.by, NAME_LIMIT) &&
  isDie(v.sides) &&
  isInt(v.modifier, -MAX_MODIFIER, MAX_MODIFIER) &&
  Array.isArray(v.values) &&
  v.values.length >= 1 &&
  v.values.length <= MAX_DICE &&
  v.values.every((face) => isInt(face, 1, v.sides as number)) &&
  // The total is worked out again rather than believed.
  v.total === (v.values as number[]).reduce((sum, face) => sum + face, v.modifier as number);

const isThrown = (v: unknown): v is ThrownDie =>
  isObject(v) && isDie(v.sides) && isInt(v.value, 1, v.sides) && (v.out === undefined || v.out === true);

const isShown = (v: unknown): v is ShownRoll =>
  isObject(v) &&
  isText(v.what, WHAT_LIMIT) &&
  Number.isInteger(v.total) &&
  Array.isArray(v.dice) &&
  v.dice.length >= 1 &&
  v.dice.length <= MAX_THROWN &&
  v.dice.every(isThrown);

const areParts = (v: unknown, each: (part: unknown) => boolean): v is unknown[] =>
  Array.isArray(v) && v.length >= 1 && v.length <= MAX_PARTS && v.every(each);

const isThrow = (v: unknown): v is Throw =>
  isObject(v) &&
  isText(v.id, 64) &&
  areParts(v.parts, (p) => isShown(p) && isFrom((p as ThrowPart).from) && isText((p as ThrowPart).by, NAME_LIMIT));

const isLine = (v: unknown): v is ChatLine =>
  isObject(v) &&
  isText(v.id, 64) &&
  Number.isFinite(v.at) &&
  isFrom(v.from) &&
  isText(v.by, NAME_LIMIT) &&
  isText(v.text, CHAT_LIMIT) &&
  (v.to === undefined || isText(v.to, 80)) &&
  (v.toName === undefined || isText(v.toName, NAME_LIMIT));

export function isTalk(v: unknown): v is Talk {
  if (!isObject(v)) return false;
  switch (v.t) {
    case 'ask-ping':
      return isText(v.from, 80) && isSquare(v.at);
    case 'ask-chat':
      return isText(v.from, 80) && isText(v.text, CHAT_LIMIT);
    case 'ask-roll':
      return (
        isText(v.from, 80) &&
        isInt(v.count, 1, MAX_DICE) &&
        isDie(v.sides) &&
        isInt(v.modifier, -MAX_MODIFIER, MAX_MODIFIER)
      );
    case 'ask-show':
      return isText(v.from, 80) && isText(v.id, 64) && areParts(v.parts, isShown);
    case 'throw':
      return isThrow(v.throw);
    case 'ping':
      return isText(v.id, 64) && isFrom(v.from) && isText(v.by, NAME_LIMIT) && isSquare(v.at);
    case 'line':
      return isLine(v.line);
    case 'roll':
      return isRoll(v.roll) && Number.isFinite(v.at);
    case 'table':
      return (
        isMood(v.mood) &&
        Array.isArray(v.lines) &&
        v.lines.length <= HISTORY_LIMIT &&
        v.lines.every(isLine)
      );
    case 'no':
      return isText(v.to, 80) && isText(v.why, 120);
    case 'key':
      return isFrom(v.from) && isPublicKey(v.key);
    case 'sealed':
      return isSealed(v);
    default:
      return false;
  }
}

// ------------------------------------------------------------ the DM's rules

/** Control characters and the ones that turn text around, out; ends trimmed. */
export const tidy = (text: string): string =>
  text
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .trim()
    .slice(0, CHAT_LIMIT);

/** Whether the party's own map has this square: on the board, and found. */
export function knownSquare(board: PlayersBoard, at: Square): boolean {
  const size = { ...MAP_SIZES[board.size], storeys: board.layout.storeys };
  if (!onMap(size, at)) return false;
  return !board.fog || unpackSquares(board.fog.explored, size).has(keyOf(at));
}

/**
 * A sliding window per key. Returns `ok` to let it through, `slow` the first
 * time one is turned away, and `drop` after that - so a flood is not answered
 * frame for frame.
 */
export function makeLimiter(span = 10_000) {
  const seen = new Map<string, number[]>();
  const warned = new Set<string>();
  return (key: string, now: number, most: number): 'ok' | 'slow' | 'drop' => {
    const recent = (seen.get(key) ?? []).filter((t) => now - t < span);
    seen.set(key, recent);
    if (recent.length < most) {
      recent.push(now);
      warned.delete(key);
      return 'ok';
    }
    if (warned.has(key)) return 'drop';
    warned.add(key);
    return 'slow';
  };
}
export type Limiter = ReturnType<typeof makeLimiter>;

/** How many of each one sender may send in ten seconds, and the whole room. */
const PER_SENDER = { 'ask-ping': 6, 'ask-chat': 8, 'ask-roll': 6, 'ask-show': 10 } as const;
const PER_ROOM = 40;

export interface HostWorld {
  /** The character's name on the DM's own roster, or null for a stranger. */
  nameOf(rosterId: string): string | null;
  /** The party's map as last worked out, or null when there is none. */
  board(): PlayersBoard | null;
  rng: Rng;
  now: number;
  id(): string;
  limiter: Limiter;
}

export function makeRoll(
  who: { from: string | null; by: string },
  { count, sides, modifier }: { count: number; sides: number; modifier: number },
  rng: Rng,
  id: string,
): TableRoll {
  const rolled = rollNotation({ terms: [{ count, die: sides }], modifier }, rng);
  return { id, ...who, sides, modifier, values: rolled.groups[0].values, total: rolled.total };
}

/** `2d6+3` */
export const rollName = (roll: TableRoll): string =>
  `${roll.values.length}d${roll.sides}${roll.modifier ? signed(roll.modifier) : ''}`;

export const asThrow = (roll: TableRoll): Throw => ({
  id: roll.id,
  parts: [
    {
      from: roll.from,
      by: roll.by,
      what: rollName(roll),
      dice: roll.values.map((value) => ({ sides: roll.sides, value })),
      total: roll.total,
      ...(roll.secret ? { secret: true as const } : {}),
    },
  ],
});

/** The line a roll leaves in the chat. */
export function rollLine(roll: TableRoll, at: number): ChatLine {
  const faces = roll.values.join(' ');
  const mod = roll.modifier ? ` ${signed(roll.modifier)}` : '';
  return {
    id: roll.id,
    at,
    from: roll.from,
    by: roll.by,
    text: `rolls ${rollName(roll)}: ${faces}${mod} = ${roll.total}`,
    rolled: true,
    ...(roll.secret ? { secret: true as const } : {}),
  };
}

/** What the DM's device says to a seat's question. Null is silence. */
export function hostAnswer(ask: TalkAsk, world: HostWorld): Talk | null {
  const name = world.nameOf(ask.from);
  if (name === null) return null; // Nobody at this table.
  const by = name.slice(0, NAME_LIMIT) || 'Unnamed';

  let allowed = world.limiter(`${ask.t}:${ask.from}`, world.now, PER_SENDER[ask.t]);
  // Asked second, so one flooder cannot spend everybody's share.
  if (allowed === 'ok') allowed = world.limiter('*', world.now, PER_ROOM);
  if (allowed !== 'ok') {
    return allowed === 'slow' ? { t: 'no', to: ask.from, why: 'Slow down a moment.' } : null;
  }

  switch (ask.t) {
    case 'ask-ping': {
      const board = world.board();
      if (!board || !knownSquare(ownBoard(board, ask.from), ask.at)) return null;
      return { t: 'ping', id: world.id(), from: ask.from, by, at: { x: ask.at.x, y: ask.at.y } };
    }
    case 'ask-chat': {
      const text = tidy(ask.text);
      if (!text) return null;
      return {
        t: 'line',
        line: {
          id: world.id(),
          at: world.now,
          from: ask.from,
          by,
          text,
          ...(ask.whisper === true ? { to: 'dm', toName: 'the DM' } : {}),
        },
      };
    }
    case 'ask-roll':
      return {
        t: 'roll',
        roll: makeRoll({ from: ask.from, by }, ask, world.rng, world.id()),
        at: world.now,
      };
    case 'ask-show':
      // Theirs to roll, as it is over `applySeatRoll`'s wire. The name is ours.
      return {
        t: 'throw',
        throw: {
          id: ask.id,
          parts: ask.parts.map(({ what, dice, total }) => ({ from: ask.from, by, what: tidy(what) || 'dice', dice, total })),
        },
      };
  }
}

// ----------------------------------------------------------- what is shown

/** Add lines, newest last, once each, and no more than the table keeps. */
export function addLines(lines: ChatLine[], more: ChatLine[]): ChatLine[] {
  const have = new Set(lines.map((l) => l.id));
  const fresh = more.filter((l) => !have.has(l.id));
  if (!fresh.length) return lines;
  return [...lines, ...fresh].sort((a, b) => a.at - b.at).slice(-HISTORY_LIMIT);
}

/** What a newcomer is told of the evening so far: no whispers, no secrets. */
export const openLines = (lines: ChatLine[]): ChatLine[] => lines.filter((l) => !l.to && !l.secret);

/** Whether this screen shows that line. `me` is null on the DM's. */
export function showsLine(line: ChatLine, side: 'dm' | 'seat', me: string | null): boolean {
  if (side === 'dm') return true;
  if (line.secret) return false;
  return !line.to || (me !== null && (line.to === me || line.from === me));
}
