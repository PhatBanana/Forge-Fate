import type { Ability } from '../types';
import type { Spell, SpellDamage } from '../data/spells';
import { averageDice, cantripMultiplier, parseDice } from './dpr';
import type { Harm, Inflicts, OnHit, Within } from '../data/spellConditions';
import type { Strike, StrikeRange } from './strikes';
import type { Web } from './webs';

/**
 * What a spell's dice come to, for one particular casting. §165, §166.
 *
 * The table records a spell at its base level and says how it grows. Turning
 * that into dice was done inside the damage forecast and nowhere else, so the
 * sheet, the picker and the fight had no way to ask. This is that arithmetic
 * on its own: the forecast averages it, the cards print it, the fight rolls it.
 */

/** One roll of damage: `{ dice: '10d6+40', type: 'force' }`. */
export interface SpellRoll {
  dice: string;
  type: string;
}

export interface CastAt {
  /** The slot spent. Absent means the spell's own level. */
  slotLevel?: number;
  /** Cantrips grow with the character, not with a slot. */
  characterLevel: number;
  /** The casting ability's modifier, for the few spells that add it. */
  castingMod: number;
  /** Added to every ray, which is what Agonizing Blast does, and Potent Spellcasting. */
  perRay?: number;
}

const above = (spell: Spell, at: CastAt) =>
  Math.max(0, (at.slotLevel ?? spell.level) - spell.level);

/** `2d8` and three levels of `1d8` -> `5d8`. Different dice are written side by side. */
function grow(dice: string, extra: string | undefined, times: number): string {
  if (!extra || !times) return dice;
  const from = parseDice(dice);
  const by = parseDice(extra);
  return from.die === by.die
    ? `${from.count + by.count * times}d${from.die}`
    : `${dice}+${by.count * times}d${by.die}`;
}

const plus = (dice: string, flat: number) =>
  flat > 0 ? `${dice}+${flat}` : flat < 0 ? `${dice}${flat}` : dice;

/** How this spell's damage arrives. An attack roll unless it says otherwise. */
export const landsAs = (damage: SpellDamage): 'attack' | 'save' | 'auto' | 'later' | 'table' =>
  damage.lands ?? (damage.save ? 'save' : 'attack');

/** How many rays, beams or darts a roll of this many dice is made of. */
const raysIn = (dice: string, ray: string | undefined): number =>
  ray ? parseDice(dice).count / parseDice(ray).count : 1;

/** Everything one casting rolls against one target, one entry per damage type. */
export function damageRolls(spell: Spell, at: CastAt): SpellRoll[] {
  const damage = spell.damage;
  if (!damage) return [];
  const levels = above(spell, at);

  let dice = damage.dice;
  if (damage.scaling === 'cantrip') {
    const { count, die } = parseDice(dice);
    dice = `${count * cantripMultiplier(at.characterLevel)}d${die}`;
  } else if (damage.scaling === 'slot') {
    dice = grow(dice, damage.perSlot, levels);
  }
  const flat =
    (damage.flat ?? 0) +
    (damage.flatPerSlot ?? 0) * levels +
    (damage.addsModifier ? at.castingMod : 0) +
    (at.perRay ?? 0) * raysIn(dice, damage.ray);

  return [
    { dice: plus(dice, flat), type: damage.type },
    ...(damage.more ?? []).map((part) => ({
      dice: grow(part.dice, part.perSlot, levels),
      type: part.type,
    })),
  ];
}

/** Everything a caster brings to a casting that has to be resolved. */
export interface Cast extends CastAt {
  /** The condition it brings, from `inflictsOf` in this caster's edition. */
  inflicts?: Inflicts;
  /** §200: and the one its hit brings, from `onHitOf`. */
  onHit?: OnHit;
  toHit: number | null;
  saveDc: number | null;
  /** Added to what each creature regains: a Life Cleric's Disciple of Life. */
  healBonus?: number;
}

/**
 * A condition as this casting puts it on somebody: the table's row, with the
 * slot worked in and the spell's own duration read.
 */
export interface SpellHold extends Inflicts {
  /** It ends when the caster stops concentrating. */
  concentration: boolean;
  /** Rounds it runs for, where the book counts it short enough to matter. */
  rounds?: number;
  // §200: what stat blocks say and no spell's row does.
  /** Its clock is the sufferer's next turn, not the caster's. */
  theirs?: true | 'start';
  /** A grapple's DC to get out of, and how many it can hold like this at once. */
  escape?: number;
  holds?: number;
  /** The largest size it takes. */
  upTo?: string;
  /** §209: what `tear` is rolled against, where nothing was saved against. */
  tearDc?: number;
  /** §209: what holds them can be destroyed, and this is what it takes. */
  web?: Web;
  /** §210: what it goes on doing at this edge of each of their turns. */
  harms?: Harm;
  /** §239: only on somebody this same monster has hold of already. */
  gripped?: true;
  /** §239: swallowed, and what brings them back up. */
  within?: Within;
  /** §210: no hit points come back while it lasts. */
  noHeal?: true;
  /** §210: on fire, and an action puts it out: anybody's in 2014, and in 2024
      their own, on the ground. */
  douse?: 'anyone' | 'prone';
  /** Once saved against, or once it is over, this one cannot do it to them again. */
  once?: 'saved' | 'over';
  /** What holds once it has worsened. */
  after?: { repeat?: 'end'; rounds?: number; onDamage?: 'ends' };
  /** §255: what failing badly brings as well. */
  badly?: Badly;
  /** §255: checks to break the grapple are at disadvantage. */
  sticky?: true;
  /** §255: only on somebody with this many hit points or fewer. Anybody with
      more takes the damage, and nobody has both. */
  frail?: number;
  /** §258: the blows of whoever did it do not ask for the save again. */
  notOwn?: true;
  /** §258: for a day, which is as long as it runs until somebody rests. */
  day?: true;
  /** §258: over once whoever did it is dead or gone, or cannot act either. */
  holder?: 'lives' | 'acts';
  /** §258: these only while they are `on`: paralyzed while frightened. */
  leans?: { on: string; ids: string[] };
  /** §262: the monster clings to them, with or without a condition to show for it. */
  attached?: true;
  /** §262: what it also does if the monster had advantage on the roll. */
  favoured?: { conditions: string[]; upTo?: string; also?: string };
  /** §262: done in place of the damage, and not as well as it. */
  instead?: true;
  /** §262: not used on anybody while it has hold of somebody. */
  alone?: true;
}

/**
 * §255: a save missed `by` this much, or that came to no more than `under`.
 * The conditions hang on the first ones, unless they stand `alone`. They run
 * as long as the first ones do, or both run for these `rounds` or `minutes`.
 */
export interface Badly {
  by?: number;
  under?: number;
  conditions: string[];
  alone?: true;
  onDamage?: 'ends';
  rounds?: number;
  minutes?: string;
}

/** §200: a condition that rides on a hit. No DC means nothing is rolled. */
export interface Rider {
  hold: SpellHold;
  dc?: number;
  /** §230: damage the save is for as well. `drops`: whoever it takes to 0 is
      stable, and poisoned and paralyzed for an hour. */
  bites?: { dice: string; type: string; half: boolean; drops?: true };
  drains?: Drain;
  /** §255: the same of the blow itself, and no save for it. */
  fells?: true;
  /** §265: how far it knocks them back, or hauls them in. The hold's `upTo` is
      for this too, and so is the save. */
  moves?: { feet: number; pull?: true };
}

/**
 * §238: a hit point maximum that falls by the damage taken. `type` where only
 * that part of it counts, `always` where the save makes no difference to it,
 * `feeds` where the biter gets as much back, `lasting` where a rest is no cure.
 */
export interface Drain {
  type?: string;
  always?: true;
  feeds?: true;
  lasting?: true;
}

/**
 * What a casting does at the moment it is cast, in terms the fight can roll.
 *
 * `many` is whether it can touch more than one creature. A spell that touches
 * one is finished by one click on them; the others need a list and a button.
 */
export type SpellEffect =
  | { kind: 'strikes'; strikes: Strike[] }
  | { kind: 'mark'; mark: import('../fightMarks').MarkSpell; move?: true;
      /** §241: Hex's, whose checks the target makes at disadvantage. */
      ability?: Ability }
  | { kind: 'save'; ability: Ability; dc: number; half: boolean; rolls: SpellRoll[]; many: boolean; ignoresCover?: boolean;
      rollOnly?: true;
      /** §239: nothing is saved against. It is done to whoever it is pointed at. */
      noSave?: true;
      /** What failing does besides the damage, which may be none at all. */
      inflicts?: SpellHold;
      drains?: Drain;
      /** §258: the state they have to be in for it to be used on them at all. */
      wants?: import('./wants').Wants;
      /** §258: whoever fails with this many hit points or fewer drops to 0. */
      downs?: number;
      /** §258: what the monster gets back: the harm it did, or these dice. */
      feeds?: true | string;
      /** §258: feet it hauls them in. */
      pull?: number;
      /** §264: feet it knocks back whoever fails. */
      push?: number;
      /** §265: toward whoever did it instead. */
      toward?: true;
      /** §258: another save they may roll in its place. */
      or?: Ability;
      /** §258: only on those who can hear it. */
      heard?: true;
      /** The most creatures it may be pointed at, where the book counts. */
      limit?: number }
  /** It simply lands, `times` times, each at a creature of the caster's choice. */
  | { kind: 'sure'; rolls: SpellRoll[]; times: number; laterRolls?: SpellRoll[] }
  | { kind: 'heal'; dice: string; targets: number };

/** "120 feet" and "Touch", as the reach an attack has. */
export function reachOf(range: string): StrikeRange | undefined {
  // Produce Flame: "Self (30-foot throw)".
  const feet = Number(/^(\d+) feet/.exec(range)?.[1] ?? /\((\d+)-foot throw\)/.exec(range)?.[1]);
  if (feet) return { ranged: { normal: feet, long: feet } };
  return /^(Touch|Self)/.test(range) ? { reach: 5 } : undefined;
}

/** §241: Eyebite's range is "Self", for the eyes, and its text says how far they see. */
const SAID_IN_TEXT: Record<string, string> = { eyebite: '60 feet' };
export const spellReach = ({ id, range }: Pick<Spell, 'id' | 'range'>) => reachOf(SAID_IN_TEXT[id] ?? range);

/** §264: "is pushed 10 feet away from you", which is no condition. */
const PUSHES: Record<string, number> = { thunderwave: 10 };

const LASTS = { '1 minute': 10, '5 minutes': 50 } as const;

function holdOf(spell: Spell, cast: Cast, row: Inflicts): SpellHold {
  const { lasts, hurts } = row;
  const own = lasts === '1 minute' || lasts === '5 minutes' ? LASTS[lasts] : undefined;
  const rounds = own ?? (!lasts && /\b1 minute\b/.test(spell.duration) && (cast.slotLevel ?? 0) < (row.longerFrom ?? 10) ? 10 : undefined);
  return {
    ...row,
    // A blindness with its own clock outlives the beam that caused it.
    concentration: spell.concentration && !lasts,
    ...(rounds ? { rounds } : {}),
    ...(hurts ? { hurts: { ...hurts, dice: grow(hurts.dice, hurts.perSlot, above(spell, cast)) } } : {}),
  };
}

/**
 * The casting as something to resolve, or null when there is nothing to: the
 * spell does no damage, or does it later, or needs a table this app has not
 * got. Null is an ordinary answer and most of the list gives it.
 */
export function effectOf(spell: Spell, cast: Cast): Exclude<SpellEffect, { kind: 'mark' }> | null {
  const { healing, damage } = spell;
  if (healing) {
    const levels = above(spell, cast);
    const flat =
      (healing.flat ?? 0) +
      (healing.perSlotFlat ?? 0) * levels +
      (healing.addsModifier ? cast.castingMod : 0) +
      (cast.healBonus ?? 0);
    return {
      kind: 'heal',
      dice: healing.dice ? plus(grow(healing.dice, healing.perSlot, levels), flat) : `${flat}`,
      targets: healing.targets ?? 1,
    };
  }
  const lands = damage ? landsAs(damage) : null;
  if (!damage || lands === 'later' || lands === 'table') {
    // Nothing to roll yet, but there may be something to resist.
    if (!cast.inflicts || (cast.saveDc === null && !cast.inflicts.boon)) return null;
    const { save, targets = 1, morePerSlot, boon } = cast.inflicts;
    const limit = targets + (morePerSlot ? above(spell, cast) : 0);
    return {
      kind: 'save', ability: save, dc: cast.saveDc ?? 0, half: false, rolls: [], many: limit > 1,
      ...(boon ? { noSave: true as const } : {}),
      ...(Number.isFinite(limit) ? { limit } : {}),
      inflicts: holdOf(spell, cast, cast.inflicts),
    };
  }

  const rolls = damageRolls(spell, cast);

  if (lands === 'save') {
    if (cast.saveDc === null) return null;
    return {
      kind: 'save',
      ability: damage.save!,
      dc: cast.saveDc,
      half: damage.halfOnSave ?? false,
      rolls,
      many: (damage.targets ?? 1) > 1,
      ...(PUSHES[spell.id] ? { push: PUSHES[spell.id] } : {}),
      ...(damage.ignoresCover ? { ignoresCover: true } : {}),
      ...(cast.inflicts ? { inflicts: holdOf(spell, cast, cast.inflicts) } : {}),
    };
  }

  /*
    One ray's share. The dice divide evenly because they were multiplied up
    from one ray to begin with, and so does the flat part.
  */
  const [whole, flat = '0'] = rolls[0].dice.split(/(?=[+-])/);
  const times = raysIn(whole, damage.ray);
  const each: SpellRoll[] = damage.ray
    ? [{ dice: plus(damage.ray, Number(flat) / times), type: rolls[0].type }]
    : rolls;
  if (lands === 'auto') return { kind: 'sure', rolls: each, times };

  if (cast.toHit === null) return null;
  const range = spellReach(spell);
  const { onHit } = cast;
  const rider: Rider | undefined =
    onHit && (!onHit.save || cast.saveDc !== null)
      ? {
          hold: holdOf(spell, cast, { ...onHit, save: onHit.save ?? 'con' }),
          ...(onHit.save ? { dc: cast.saveDc! } : {}),
        }
      : undefined;
  const strike: Strike = {
    ...(rider ? { inflicts: rider } : {}),
    label: spell.name,
    toHit: cast.toHit,
    damage: each,
    magical: true,
    spell: true,
    ...(damage.halfOnMiss ? { halfOnMiss: true } : {}),
    ...(range ? { range } : {}),
  };
  return { kind: 'strikes', strikes: Array.from({ length: times }, () => strike) };
}

/** The average of a roll written the way this module writes them. */
export function averageRoll(dice: string): number {
  return dice
    .replace(/-/g, '+-')
    .split('+')
    .reduce((sum, term) => {
      if (!term.includes('d')) return sum + Number(term);
      const { count, die } = parseDice(term);
      return sum + averageDice(count, die);
    }, 0);
}

/**
 * `5d6 fire + 5d6 radiant`, for a card. The caster's modifier is named rather
 * than filled in, because a card in the picker is about the spell.
 */
export function describeDamage(spell: Spell): string {
  const damage = spell.damage;
  if (!damage) return '';
  const type = (t: string) => (t === 'varies' ? 'of a type that varies' : t);
  const main = `${plus(damage.dice, damage.flat ?? 0)}${damage.addsModifier ? ' + modifier' : ''}`;
  return [
    `${main} ${type(damage.type)}`,
    ...(damage.more ?? []).map((part) => `${part.dice} ${type(part.type)}`),
  ].join(' + ');
}

/** `2d8 + modifier`, and how many it reaches. */
export function describeHealing(spell: Spell): string {
  const healing = spell.healing;
  if (!healing) return '';
  const amount = [healing.dice, healing.flat, healing.addsModifier ? 'modifier' : undefined]
    .filter(Boolean)
    .join(' + ');
  return (healing.targets ?? 1) > 1 ? `${amount}, up to ${healing.targets} creatures` : amount;
}

