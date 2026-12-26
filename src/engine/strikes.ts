import type { Monster, MonsterAbility } from '../data/monsters';
import type { MasteryProperty } from '../data/weapons';
import { signed } from '../format';
import type { Attack } from './attacks';
import type { Trade } from './cunning';
import type { CallKind, Grow } from './forgeDice';
import type { Rider } from './spellEffects';

/**
 * A monster's attacks, in a shape something other than a button can read.
 *
 * This was inside `MonsterCommandMenu`, which was fine while the only thing
 * that wanted a goblin's scimitar was the goblin's own menu. A turn planner
 * wants the same routine without rendering anything, so it comes out here -
 * pure, and testable against all 334 stat blocks at once.
 *
 * ## Where the reach comes from
 *
 * The stat blocks state reach and range **only in prose**: "Melee Weapon
 * Attack: +4 to hit, reach 5 ft., one target." Nothing structured carries it.
 * That was survivable while a human read the line and decided where to stand;
 * it is not survivable for a planner, which otherwise cannot tell a goblin's
 * shortbow from its scimitar and would walk an archer into melee.
 *
 * So it is parsed. The prose is machine-generated from the SRD and regular
 * enough for three patterns to cover **every** attack in the fixture, which
 * `strikes.test.ts` asserts across all of them rather than trusting a spot
 * check - a data refresh that rewords the line fails the test rather than
 * quietly making every monster melee-only.
 */

export interface StrikeRange {
  /** Melee reach in feet, when the attack can be made in melee at all. */
  reach?: number;
  /** Normal and long range in feet, when it can be thrown or fired. */
  ranged?: { normal: number; long: number };
}

/** §235: Sneak Attack and Divine Strike, and §243's Primal Strike and Colossus Slayer. */
export interface OnceATurn {
  name: string;
  dice: string;
  /** Best first against this target. None is the weapon's own. */
  types?: string[];
  /** Wants advantage, or a friend beside them. `duel` also takes being alone with them. */
  sneak?: 'ally' | 'duel';
  /** On their own turns only. */
  own?: true;
  /** §243: only on somebody who has lost hit points. */
  hurt?: true;
  /** §242: what its dice may be given up for, how many at once, and what was picked. */
  trades?: Trade[];
  most?: number;
  picked?: string[];
  /** §244: only on somebody they have named, and once a turn on each of them. */
  call?: CallKind;
  grows?: Grow[];
}

export interface Mastery {
  kind: MasteryProperty;
  mod: number;
  dc: number;
  /** The weapon's id, for the second swing Cleave buys. */
  weapon: string;
}

export interface Strike {
  label: string;
  toHit: number;
  damage: { dice: string; type: string }[];
  /**
   * True when the blow counts as magical, which decides every "from
   * nonmagical weapons" clause in the bestiary. Absent reads as mundane,
   * which is right for a monster's claws unless its stat block says otherwise
   * in prose this app does not parse.
   */
  magical?: boolean;
  /** True for a spell attack, which some defences are written against. */
  spell?: boolean;
  /** §182: what gives the roll advantage, when it is the attack's own doing. */
  favoured?: string;
  /** §253: and what gives it disadvantage. */
  hampered?: string;
  /** §258: the state a stat block says the target has to be in. */
  wants?: import('./wants').Wants;
  /** §258: easier on somebody it has hold of, and with other dice where given. */
  grip?: { dice?: string };
  /** §198: whether this roll uses Strength, for Reckless Attack. */
  strength?: true;
  /** §233: the lowest face that crits, when it is not only a 20. */
  critOn?: number;
  /** §233: long range, somebody at your elbow, and cover, for whoever shrugs them off. */
  farOk?: true;
  closeOk?: true;
  pastCover?: true;
  /** §235: what one hit a turn with this adds, where the hit allows it. */
  onceATurn?: OnceATurn[];
  /** §235: a Paladin may smite with it once it has landed. */
  smites?: true;
  /** §244: an Adept may spend psi dice on it once it has landed. */
  psionic?: true;
  /** §236: the 2024 mastery property this character brings to it, with the
      modifier and the save DC it goes by. */
  mastery?: Mastery;
  /** §243: a Hunter's Horde Breaker, and the weapon's id for the second swing. */
  horde?: string;
  /** §268: the weapon's id, for a Long Shot who shoots on through a quarry. */
  through?: string;
  /** §267: an Eldritch Blast that may also move whoever it hits. */
  hauls?: ('repel' | 'hadar')[];
  /** §185: made with a Warlock's pact weapon. */
  pact?: true;
  /** A miss still deals half, as Acid Arrow's does. */
  halfOnMiss?: boolean;
  /** §202: the first damage roll that lands in this casting. */
  evocationBonus?: number;
  /** §200: what hitting also does to them. A stat block's is added at the swing. */
  inflicts?: Rider;
  /**
   * The gear id of the ammunition this consumes, when it consumes any.
   *
   * §2.3 put arrows in the play state and the battle screen never spent one:
   * a fighter could loose forty shots from an empty quiver. Absent for
   * anything that is not fired.
   */
  ammo?: string;
  /**
   * How far it reaches. Absent when the prose did not say - a homebrew
   * monster written in the bestiary workshop has no SRD sentence to read -
   * and callers treat that as ordinary melee rather than as unlimited.
   */
  range?: StrikeRange;
  /** §237: what is different about it when it leaves the hand. */
  thrown?: Partial<Strike>;
}

/**
 * The floor under every reach, and a ruling rather than a fix.
 *
 * Nine swarms state "reach 0 ft., one creature in the swarm's space", which
 * is true to the book: a swarm of rats bites what is standing inside it. This
 * grid does not let two combatants share a square, so a swarm taken at its
 * word could never attack anything at all. Read as adjacent instead - the
 * nearest thing the grid can express to being in the swarm - because a swarm
 * that cannot bite is more wrong than a swarm that bites from one square away.
 *
 * `rangeOf` keeps reporting the 0, because a parser should say what the page
 * says. The ruling lives here, in the pair of functions whose job is deciding
 * where to stand.
 */
const ADJACENT = 5;

/** What a strike can reach at all, in feet, long range included. */
export const maxReach = (strike: Strike): number =>
  Math.max(
    strike.range?.ranged?.long ?? strike.range?.ranged?.normal ?? strike.range?.reach ?? ADJACENT,
    ADJACENT,
  );

/**
 * How far away a monster would *choose* to stand to use this.
 *
 * Long range is deliberately not it: a shot at long range is at disadvantage,
 * so a planner that treated 320 feet as "in range" would have every goblin
 * plinking away at odds it should not accept.
 */
export const preferredReach = (strike: Strike): number =>
  Math.max(strike.range?.ranged?.normal ?? strike.range?.reach ?? ADJACENT, ADJACENT);

/** True when closing to melee is the point of this attack. */
export const isMelee = (strike: Strike): boolean =>
  strike.range?.ranged === undefined;

/**
 * §209: the same thing kept in the hand, or null for what only flies.
 *
 * A guard's spear can be thrown and is still what it stabs with when somebody
 * walks away from it, and `isMelee` alone would leave it no way to.
 */
export const asMelee = (strike: Strike): Strike | null =>
  isMelee(strike) ? strike : strike.range?.reach ? { ...strike, range: { reach: strike.range.reach } } : null;

/**
 * Read reach and range out of an attack's prose.
 *
 * Three patterns, because the SRD writes three sentences: "reach 5 ft." for
 * melee, "range 80/320 ft." for a weapon with a long range, and "range 150
 * ft." for a spell attack that has only the one. An attack can say both -
 * eleven do, all of them thrown daggers - and both are kept, because a bandit
 * captain with a dagger really can either stab or throw. Three SRD 5.2 blocks
 * spell the unit out - "reach 5 feet" - so both spellings count.
 */
export function rangeOf(desc: string): StrikeRange | null {
  const reach = /reach (\d+)\s*f(?:t|eet)/i.exec(desc);
  const banded = /range (\d+)\/(\d+)\s*f(?:t|eet)/i.exec(desc);
  const flat = banded ? null : /range (\d+)\s*f(?:t|eet)/i.exec(desc);

  const out: StrikeRange = {};
  if (reach) out.reach = Number(reach[1]);
  if (banded) out.ranged = { normal: Number(banded[1]), long: Number(banded[2]) };
  else if (flat) out.ranged = { normal: Number(flat[1]), long: Number(flat[1]) };

  return out.reach === undefined && out.ranged === undefined ? null : out;
}

/**
 * A character's attack line as a strike.
 *
 * One function since §166. The battle's click-to-attack built this in full and
 * the command menu's "vs…" built a shorter one beside it, which forgot the
 * weapon was magical and never took the arrow out of the quiver.
 */
export const strikeOfLine = (line: Attack): Strike => ({
  label: line.weapon.name,
  toHit: line.toHit,
  magical: line.magical,
  ...(line.weapon.ammo ? { ammo: line.weapon.ammo } : {}),
  /*
    Reach, which the monsters have carried since §25.1 and the characters
    never did - nothing asked until an opportunity attack needed to know
    whether a glaive reaches the man walking away. §237: a thrown melee
    weapon has both, and distance says which. `asMelee` leaves the stab.
  */
  range: line.weapon.melee
    ? {
        reach: line.weapon.properties.includes('reach') ? 10 : 5,
        ...(line.thrown && line.weapon.range ? { ranged: line.weapon.range } : {}),
      }
    : { ranged: line.weapon.range ?? { normal: 20, long: 60 } },
  damage: [
    {
      dice: `${line.damage.dice}${line.damage.bonus ? signed(line.damage.bonus) : ''}`,
      type: line.damage.type,
    },
    ...(line.extra ? [line.extra] : []),
  ],
  ...(line.pact ? { pact: true } : {}),
});

/** An ability as a strike, or null when it is not an attack at all. */
export function strikeOf(ability: MonsterAbility): Strike | null {
  if (ability.toHit === undefined || !ability.damage?.length) return null;
  const range = rangeOf(ability.desc ?? '');
  return {
    label: ability.name,
    toHit: ability.toHit,
    damage: ability.damage,
    ...(range ? { range } : {}),
  };
}

/**
 * A monster's whole round: the Multiattack expanded into the swings it is
 * made of, or empty when it has none.
 *
 * One that states it only in a sentence comes back empty, and the caller falls
 * back to `singleStrikes`, which is the same thing the command menu already did
 * by listing each attack separately. Since §246 that is the violet fungus, and
 * whatever somebody writes for themselves.
 */
export const routineFor = (monster: Monster): Strike[] => routinesFor(monster)[0] ?? [];

/**
 * Every round its Multiattack allows, the usual one first.
 *
 * A block often offers a choice - two scimitars or two shortbows - and each
 * choice is a round of its own.
 */
export function routinesFor(monster: Monster): Strike[][] {
  const byName = new Map(monster.actions.map((a) => [a.name, a]));
  const multi = monster.actions.find((a) => a.multiattack?.length);
  if (!multi?.multiattack) return [];
  return [multi.multiattack, ...(multi.multiattackOr ?? [])]
    .map((parts) =>
      parts.flatMap((part) => {
        const ability = byName.get(part.name);
        const strike = ability ? strikeOf(ability) : null;
        return strike ? Array.from({ length: part.count }, () => strike) : [];
      }),
    )
    .filter((round) => round.length > 0);
}

/** Every single attack the monster has, for when there is no Multiattack. */
export const singleStrikes = (monster: Monster): Strike[] =>
  monster.actions.map(strikeOf).filter((s): s is Strike => s !== null);

/**
 * Every round this monster could choose to throw, each as a whole round.
 *
 * Each round a Multiattack allows is one option and is taken entire - a dragon does not bite
 * without clawing. Without one, each single attack is its own option, because
 * a goblin picking between its scimitar and its shortbow is choosing, and a
 * planner that was handed only the first action in the list would march every
 * archer into melee.
 */
export const routineOptions = (monster: Monster, oneAttack = false): Strike[][] => {
  // §240: slowed, it has the one attack and no Multiattack.
  const routines = oneAttack ? [] : routinesFor(monster);
  return routines.length ? routines : singleStrikes(monster).map((s) => [s]);
};

/**
 * How close a whole round needs you to be, in feet: the *shortest* reach in
 * it, because a dragon whose bite reaches 10 and whose claws reach 5 has to
 * stand at 5 to use the round it actually has.
 */
export const routineReach = (routine: Strike[]): number =>
  routine.length ? Math.min(...routine.map(preferredReach)) : 0;
