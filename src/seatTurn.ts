/**
 * §173: a player's turn, as it crosses the wire.
 *
 * The DM's screen says what can be done (`SeatTurn`), a seat asks for one of
 * those things (`ActAsk`), and what came of it is said back (`Told`). Only the
 * shapes and their readers are here, so a phone carries none of the rules that
 * fill them in. Those are in `seatActs.ts`, on the DM's side.
 */

import type { CastArea } from './castGround';
import type { Square } from './encounter';
import { ZONE_SHAPES } from './zones';

export interface AttackOption {
  id: string;
  label: string;
  /** The off hand's swing, which the bonus action pays for. */
  bonus?: true;
  /** Token ids. Every one of them is on the board that came with this. */
  targets: string[];
  /** §233: the ones past its normal range, which are harder to hit. */
  far?: string[];
  /** §237: the ones it has to be thrown at. */
  thrown?: string[];
  /** §233: a shot or a throw, with an enemy beside them. */
  crowded?: true;
  /** §242: what Sneak Attack dice may be given up for, and how many at once. */
  cunning?: { trades: { id: string; name: string; cost: number }[]; most: number; dice: number };
}

/** A slot's level, a pact slot, or §247's none at all. A cantrip's is 0. */
export type Slot = number | 'pact' | 'free';

/** One slot a spell may be cast with. */
export interface CastWay {
  /** 0 for a cantrip, which takes none, and for one that is only being finished. */
  slot: Slot;
  level: number;
  /** How many creatures it is pointed at - or rays loosed, or darts. */
  picks: number;
  sculpt?: number;
}

/** §176: the ground a spell covers, for the ones that are put on the map. */
export interface GroundOption extends CastArea {
  /** How far off it may be put. Absent is as far as they can see. */
  range?: number;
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
  /** Nobody, for one that is put on the ground instead. */
  targets: string[];
  area?: GroundOption;
  /** §180: how close, in feet, the others have to be to the first one picked. */
  near?: number;
  guardians?: true;
  /** §241: what it does, where that is the caster's to say. The first is what
      it does when nobody says. */
  choices?: { id: string; label: string }[];
  /** §233: as for an attack. */
  crowded?: true;
  /** §248: the app has nothing for it. It is paid for and announced, naming
      nobody or whoever it is for, and the DM does the rest. */
  told?: true;
  /** §245: put off by a Slow, and lost unless it is finished this turn. */
  finish?: true;
}

/** §180: something in the pack that is drunk. */
export interface ItemOption {
  id: string;
  label: string;
  count: number;
  bonus?: true;
  targets: string[];
}

/** §176: what a turn goes on besides swings and spells. */
export const DEEDS = [
  'dash', 'disengage', 'dodge', 'hide', 'help', 'ready', 'escape', 'stand',
  // §180: each of the first three takes the place of one attack.
  'grapple', 'shove', 'trip', 'release',
  // §182 and §183.
  'innate', 'rage', 'keep-rage', 'frenzy-rage', 'reckless',
  // §185: added to a hit already made.
  'smite', 'smite-prone', 'drain',
  // §235: a Paladin's, by the slot that pays for it. A turn asked for by id has no room for a level.
  'divine-free', 'divine-pact',
  'divine-1', 'divine-2', 'divine-3', 'divine-4', 'divine-5', 'divine-6', 'divine-7', 'divine-8', 'divine-9',
  // §236: a mastered weapon's, on a hit already made.
  'push-hit', 'topple', 'cleave',
  // §243: a Hunter's second swing.
  'horde',
  'through',
  // §244: this app's own classes. Two that name somebody, and two on a hit already made.
  'reckoning', 'quarry', 'psi', 'psi-crit',
  // §267: four more on a hit already made, and what is done on their own turn.
  'reel', 'fell', 'repel', 'hadar', 'shove-mind', 'pull-mind', 'hold-mind', 'blood-price', 'catch',
  // §269: a Land druid's trees, put down and moved.
  'sanctuary', 'move-sanctuary',
  'move-mark',
  // §251: the extra action Haste gives.
  'haste-attack', 'haste-dash', 'haste-disengage', 'haste-hide',
  // §208: out of a web, vines or tentacles.
  'tear',
  // §209: somebody's web, cut for one swing.
  'cut',
  // §232: the same web, with a cantrip.
  'burn',
  // §210: a fire, theirs or a neighbour's.
  'pull-free',
  'douse',
  // §231: somebody dying, kept from it.
  'steady',
] as const;
export type Deed = (typeof DEEDS)[number];

export interface DeedOption {
  id: Deed;
  label: string;
  /** A rogue's Dash and the like. The same deed may be here both ways. */
  bonus?: true;
  /** Getting up costs feet, and letting go costs nothing. */
  free?: true;
  /** Who, for the ones that are done to somebody. */
  targets?: string[];
  /** §269: where, for the ones that are put on the map. */
  area?: GroundOption;
}

export interface SeatTurn {
  combatantId: string;
  /** Names this one turn. An ask carries it back, so one that was meant for a
      turn that has gone cannot land on the next. */
  key: string;
  /** §186: feet left, with whatever holds or slows them already in it. */
  feet?: number;
  /** What has not been spent. */
  left: { action: boolean; bonus: boolean };
  /** §220: what opening a door costs now. Absent when it cannot be done. */
  door?: 'free' | 'action';
  /** Swings an Attack action already taken still has in it. */
  swings?: number;
  /** Why they can do nothing but end it. */
  held?: string;
  attacks: AttackOption[];
  spells: SpellOption[];
  deeds: DeedOption[];
  items: ItemOption[];
  /** §195: slots left at each level they have any of, and in the pact, for the
      heading over that level's spells. */
  slots?: { level: number; left: number }[];
  pact?: { level: number; left: number };
  /** What they could do but for something they can put right. */
  blocked?: { label: string; why: string }[];
}

export type Act =
  | { type: 'attack'; attackId: string; target: string; cunning?: string[] }
  | { type: 'cast'; spellId: string; slot: Slot; targets: string[]; choice?: string }
  /** §176: `at` is where it goes and `toward` which way it points, each left
      out where the shape has no such choice. */
  | { type: 'place'; spellId: string; slot: Slot; at?: Square; toward?: Square; spared?: string[] }
  | { type: 'deed'; deed: Deed; bonus?: true; target?: string; at?: Square }
  | { type: 'use'; itemId: string; target: string }
  /** §196: on somebody else's turn, so it names the question and not a turn. */
  /** §204: and what with, where there was more than one thing to do. */
  | { type: 'react'; question: string; take: boolean; choice?: string }
  | { type: 'end' };

export interface ActAsk {
  rosterId: string;
  /** Made fresh for each tap, so the same one arriving twice is done once. */
  id: string;
  /** The `SeatTurn.key` it was made from, or for a reaction the question's id. */
  turn: string;
  act: Act;
}

/** What the last ask came to, in words with no armour class in them. */
export interface Told {
  /** The ask it answers. */
  id: string;
  turn: string;
  lines: string[];
  /** §196: the questions it came of, when somebody was asked on another's turn. */
  asked?: string[];
}

// ----------------------------------------------------------- off the wire

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isText = (v: unknown): v is string => typeof v === 'string';
const isId = (v: unknown): v is string => isText(v) && v.length > 0 && v.length <= 200;
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 100 && v.every(isId);
const isSquare = (v: unknown): v is Square => isObject(v) && Number.isInteger(v.x) && Number.isInteger(v.y);
const isDeed = (v: unknown): v is Deed => (DEEDS as readonly unknown[]).includes(v);
const orNone = (v: unknown, is: (v: unknown) => boolean) => v === undefined || is(v);
const isSlot = (v: unknown): v is Slot =>
  v === 'pact' || v === 'free' || (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 9);

function isAct(v: unknown): v is Act {
  if (!isObject(v)) return false;
  switch (v.type) {
    case 'attack':
      return isId(v.attackId) && isId(v.target) && orNone(v.cunning, isIds);
    case 'cast':
      return isId(v.spellId) && isSlot(v.slot) && isIds(v.targets) && orNone(v.choice, isId);
    case 'place':
      return isId(v.spellId) && isSlot(v.slot) && orNone(v.at, isSquare) && orNone(v.toward, isSquare) && orNone(v.spared, isIds);
    case 'deed':
      return isDeed(v.deed) && orNone(v.at, isSquare) && orNone(v.target, isId);
    case 'use':
      return isId(v.itemId) && isId(v.target);
    case 'react':
      return isId(v.question) && typeof v.take === 'boolean' && orNone(v.choice, isId);
    case 'end':
      return true;
    default:
      return false;
  }
}

export const isActAsk = (v: unknown): v is ActAsk =>
  isObject(v) && isId(v.rosterId) && isId(v.id) && isId(v.turn) && isAct(v.act);

const isCount = (v: unknown) => Number.isInteger(v) && (v as number) > 0;
const isCunning = (v: unknown) =>
  isObject(v) && isCount(v.most) && isCount(v.dice) && Array.isArray(v.trades) && v.trades.length > 0 && v.trades.length <= 20 &&
  v.trades.every((t) => isObject(t) && isId(t.id) && isText(t.name) && isCount(t.cost));

const isAttack = (v: unknown): v is AttackOption =>
  isObject(v) && isId(v.id) && isText(v.label) && isIds(v.targets) && orNone(v.far, isIds) && orNone(v.thrown, isIds) && orNone(v.crowded, (c) => c === true) && orNone(v.cunning, isCunning);

const isWay = (v: unknown): v is CastWay =>
  isObject(v) &&
  isSlot(v.slot) &&
  Number.isInteger(v.level) &&
  Number.isInteger(v.picks) &&
  (v.picks as number) > 0 &&
  orNone(v.sculpt, (n) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 10);

const isGround = (v: unknown): v is GroundOption =>
  isObject(v) &&
  ZONE_SHAPES.some((s) => s.shape === v.shape) &&
  Number.isFinite(v.feet) &&
  orNone(v.empty, (e) => e === true) &&
  orNone(v.from, (f) => isObject(f) && isSquare(f.at) && Number.isFinite(f.feet)) &&
  orNone(v.range, Number.isFinite);

const isDeedOption = (v: unknown): v is DeedOption =>
  isObject(v) && isDeed(v.id) && isText(v.label) && orNone(v.targets, isIds) && orNone(v.area, isGround);

const isChoice = (v: unknown): v is { id: string; label: string } => isObject(v) && isId(v.id) && isText(v.label);

const isSpell = (v: unknown): v is SpellOption =>
  isObject(v) &&
  isId(v.id) &&
  isText(v.label) &&
  Number.isInteger(v.level) &&
  Array.isArray(v.ways) &&
  v.ways.length > 0 &&
  v.ways.every(isWay) &&
  isIds(v.targets) &&
  orNone(v.finish, (f) => f === true) &&
  orNone(v.told, (t) => t === true) &&
  orNone(v.area, isGround) &&
  orNone(v.near, Number.isFinite) &&
  orNone(v.guardians, (g) => g === true) &&
  orNone(v.choices, (c) => Array.isArray(c) && c.length > 0 && c.length <= 20 && c.every(isChoice)) &&
  orNone(v.crowded, (c) => c === true);

const isItem = (v: unknown): v is ItemOption =>
  isObject(v) && isId(v.id) && isText(v.label) && Number.isInteger(v.count) && isIds(v.targets);

const isBlocked = (v: unknown): v is { label: string; why: string } =>
  isObject(v) && isText(v.label) && isText(v.why);

const isLeft = (v: unknown): v is { level: number; left: number } =>
  isObject(v) && Number.isInteger(v.level) && Number.isInteger(v.left);

export function readTurn(v: unknown): SeatTurn | null {
  if (!isObject(v) || !isId(v.combatantId) || !isId(v.key)) return null;
  const left = isObject(v.left) ? v.left : {};
  return {
    combatantId: v.combatantId,
    key: v.key,
    ...(Number.isFinite(v.feet) ? { feet: v.feet as number } : {}),
    left: { action: left.action === true, bonus: left.bonus === true },
    ...(Number.isInteger(v.swings) ? { swings: v.swings as number } : {}),
    ...(v.door === 'free' || v.door === 'action' ? { door: v.door } : {}),
    ...(isText(v.held) ? { held: v.held } : {}),
    attacks: Array.isArray(v.attacks) ? v.attacks.filter(isAttack) : [],
    spells: Array.isArray(v.spells) ? v.spells.filter(isSpell) : [],
    deeds: Array.isArray(v.deeds) ? v.deeds.filter(isDeedOption) : [],
    items: Array.isArray(v.items) ? v.items.filter(isItem) : [],
    ...(Array.isArray(v.slots) ? { slots: v.slots.filter(isLeft) } : {}),
    ...(isLeft(v.pact) ? { pact: v.pact } : {}),
    ...(Array.isArray(v.blocked) ? { blocked: v.blocked.filter(isBlocked) } : {}),
  };
}

export const readTold = (v: unknown): Told | null =>
  isObject(v) && isId(v.id) && isId(v.turn) && Array.isArray(v.lines)
    ? { id: v.id, turn: v.turn, lines: v.lines.filter(isText), ...(isIds(v.asked) ? { asked: v.asked } : {}) }
    : null;
