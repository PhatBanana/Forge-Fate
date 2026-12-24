/**
 * §173: a player's turn, as it crosses the wire.
 *
 * The DM's screen says what can be done (`SeatTurn`), a seat asks for one of
 * those things (`ActAsk`), and what came of it is said back (`Told`). Only the
 * shapes and their readers are here, so a phone carries none of the rules that
 * fill them in. Those are in `seatActs.ts`, on the DM's side.
 */

export interface AttackOption {
  id: string;
  label: string;
  /** The off hand's swing, which the bonus action pays for. */
  bonus?: true;
  /** Token ids. Every one of them is on the board that came with this. */
  targets: string[];
}

/** One slot a spell may be cast with. */
export interface CastWay {
  /** 0 for a cantrip, which takes none. */
  slot: number | 'pact';
  level: number;
  /** How many creatures it is pointed at - or rays loosed, or darts. */
  picks: number;
}

export interface SpellOption {
  id: string;
  label: string;
  level: number;
  bonus?: true;
  /** Healing, so its targets are friends. */
  mends?: true;
  /** Rays and darts: all of them are aimed, and two may go the same way. */
  each?: true;
  ways: CastWay[];
  targets: string[];
}

export interface SeatTurn {
  combatantId: string;
  /** Names this one turn. An ask carries it back, so one that was meant for a
      turn that has gone cannot land on the next. */
  key: string;
  /** What has not been spent. */
  left: { action: boolean; bonus: boolean };
  /** Why they can do nothing but end it. */
  held?: string;
  attacks: AttackOption[];
  spells: SpellOption[];
  /** Spells they could cast but for something they can put right. */
  blocked?: { label: string; why: string }[];
}

export type Act =
  | { type: 'attack'; attackId: string; target: string }
  | { type: 'cast'; spellId: string; slot: number | 'pact'; targets: string[] }
  | { type: 'end' };

export interface ActAsk {
  rosterId: string;
  /** Made fresh for each tap, so the same one arriving twice is done once. */
  id: string;
  /** The `SeatTurn.key` it was made from. */
  turn: string;
  act: Act;
}

/** What the last ask came to, in words with no armour class in them. */
export interface Told {
  /** The ask it answers. */
  id: string;
  turn: string;
  lines: string[];
}

// ----------------------------------------------------------- off the wire

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isText = (v: unknown): v is string => typeof v === 'string';
const isId = (v: unknown): v is string => isText(v) && v.length > 0 && v.length <= 200;
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 100 && v.every(isId);
const isSlot = (v: unknown): v is number | 'pact' =>
  v === 'pact' || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 9);

function isAct(v: unknown): v is Act {
  if (!isObject(v)) return false;
  switch (v.type) {
    case 'attack':
      return isId(v.attackId) && isId(v.target);
    case 'cast':
      return isId(v.spellId) && isSlot(v.slot) && isIds(v.targets) && v.targets.length > 0;
    case 'end':
      return true;
    default:
      return false;
  }
}

export const isActAsk = (v: unknown): v is ActAsk =>
  isObject(v) && isId(v.rosterId) && isId(v.id) && isId(v.turn) && isAct(v.act);

const isAttack = (v: unknown): v is AttackOption =>
  isObject(v) && isId(v.id) && isText(v.label) && isIds(v.targets);

const isWay = (v: unknown): v is CastWay =>
  isObject(v) &&
  isSlot(v.slot) &&
  Number.isInteger(v.level) &&
  Number.isInteger(v.picks) &&
  (v.picks as number) > 0;

const isSpell = (v: unknown): v is SpellOption =>
  isObject(v) &&
  isId(v.id) &&
  isText(v.label) &&
  Number.isInteger(v.level) &&
  Array.isArray(v.ways) &&
  v.ways.length > 0 &&
  v.ways.every(isWay) &&
  isIds(v.targets);

const isBlocked = (v: unknown): v is { label: string; why: string } =>
  isObject(v) && isText(v.label) && isText(v.why);

export function readTurn(v: unknown): SeatTurn | null {
  if (!isObject(v) || !isId(v.combatantId) || !isId(v.key)) return null;
  const left = isObject(v.left) ? v.left : {};
  return {
    combatantId: v.combatantId,
    key: v.key,
    left: { action: left.action === true, bonus: left.bonus === true },
    ...(isText(v.held) ? { held: v.held } : {}),
    attacks: Array.isArray(v.attacks) ? v.attacks.filter(isAttack) : [],
    spells: Array.isArray(v.spells) ? v.spells.filter(isSpell) : [],
    ...(Array.isArray(v.blocked) ? { blocked: v.blocked.filter(isBlocked) } : {}),
  };
}

export const readTold = (v: unknown): Told | null =>
  isObject(v) && isId(v.id) && isId(v.turn) && Array.isArray(v.lines)
    ? { id: v.id, turn: v.turn, lines: v.lines.filter(isText) }
    : null;
