import type { Ability, ClassId, Ruleset } from '../types';
import { FORGE_CLASS_RESOURCES } from './forge/classes';

/**
 * The things a class spends and gets back on a rest.
 *
 * Hit points, hit dice and spell slots were tracked first because they needed
 * no data - the engine already derived them. These need a table, and this is
 * it: how many you get, at what level, and which rest hands them back.
 *
 * **Both editions now.** This table was 2014-only for a long time, on the
 * belief that the 2024 sources described their changes qualitatively and never
 * printed the numbers. That was wrong: SRD 5.2 prints a column per resource and
 * `src/data/srd/srd-2024-classes.json` carries them, so the audit checks these
 * against the book rather than taking anyone's word.
 *
 * Being 2014-only was not a neutral fallback either. Every row was tagged
 * `['2014']`, so a 2024 character was shown *no class resources at all* - a
 * 2024 Fighter 9 had no Second Wind, no Action Surge and no Indomitable.
 *
 * Two rows stay 2014-only: the Artificer's, whose class is not in 2024 at all,
 * and Divine Sense, which says why on the row. Wild Shape was a third until
 * its column turned up in the source (§168). The rule is the one this file
 * always had: a number that cannot be sourced is not written down.
 */

/**
 * Which moment hands a resource back.
 *
 * `'short'` and `'long'` are the two the published classes use, and for a long
 * time they were the only two the engine could express. `'encounter'` is the
 * third, and it exists because of a real design problem rather than a missing
 * enum member.
 *
 * The Warlock's slots come back on a short rest, which sounds generous and is
 * not: the class's whole power level is a function of how many short rests the
 * table takes, a number the player does not control and the DM rarely thinks
 * about. Zero short rests a day and a Warlock casts like an Eldritch Knight;
 * two and they cast like a full caster. Nothing else in the game swings that
 * far on a scheduling decision.
 *
 * A per-encounter resource takes that variable out. You get it at the start of
 * every fight, so the class is the same class in a dungeon crawl and in a
 * single set-piece boss. `forge/classes.ts` builds four classes on it.
 *
 * ## What restores it
 *
 * The start of a fight, obviously. **Both rests as well** - anything you get
 * back every fight you certainly have on hand after an hour's rest, and a
 * character who short-rests between two fights should not end up with less
 * than one who walked straight into the second. Every place that asks "does a
 * short rest return this?" therefore asks `!== 'long'` rather than
 * `=== 'short'`.
 *
 * ## One back
 *
 * `'one-short'` is SRD 5.2's own shape: "You regain one expended use when you
 * finish a Short Rest, and you regain all expended uses when you finish a Long
 * Rest." Rage, Channel Divinity, Second Wind and Wild Shape all say it, and
 * the app gave back all of them or none of them until §168.
 */
export type Recharge = 'short' | 'one-short' | 'long' | 'encounter';

/**
 * How a maximum is worked out. Three shapes cover every class resource in the
 * 2014 rules, which is why this is a union rather than a function: data stays
 * inspectable, and a wrong number is a visible edit rather than buried logic.
 */
export type ResourceMax =
  /** A fixed progression, read like `masteries` and `asiLevels`. */
  | { kind: 'table'; byLevel: { level: number; count: number }[] }
  /** Equal to your level in the class, optionally multiplied. */
  | { kind: 'classLevel'; times?: number }
  /** An ability modifier, with an optional flat addition and floor. */
  | { kind: 'abilityMod'; ability: Ability; plus?: number; min?: number };

export interface ClassResource {
  /** Unique within its class. */
  id: string;
  name: string;
  max: ResourceMax;
  recharge: Recharge;
  /**
   * The recharge improves at a level, the way Font of Inspiration turns
   * Bardic Inspiration from once a day into once a short rest at 5th. A
   * field rather than an id check in `rechargeFor`, so the next resource
   * that does this writes a line of data instead of another engine branch.
   */
  rechargeFrom?: { level: number; recharge: Recharge };
  /**
   * A handful of uses reads as pips you click; a pool of dozens does not -
   * fifty pips for a Paladin's Lay on Hands would be unusable.
   */
  display: 'pips' | 'pool';
  /** The level the feature arrives. */
  minLevel: number;
  rulesets?: Ruleset[];
  /** §212: only the class's holders of this subclass get it. */
  subclass?: string;
  /**
   * What 2024 changed, in the same shape `weapons.ts` and `feats.ts` use. The
   * base row holds the 2014 values and this holds the revision, so a resource
   * that only had its numbers moved does not become two rows that can drift
   * apart.
   */
  in2024?: Partial<Pick<ClassResource, 'name' | 'max' | 'recharge' | 'minLevel' | 'note'>>;
  note?: string;
  /**
   * A number the resource is worth, where "how many uses" is not the number a
   * player needs mid-game.
   *
   * Arcane Recovery is the case that earned this. Its `max` is 1 - one use a
   * day, correctly - and the number a Wizard actually wants is *how many spell
   * levels they get back*, which is half their level rounded up. That lived in
   * a `note` that only rendered as a tooltip and only as prose, so a 13th
   * level Wizard was told "half your level rounded up" and left to do it.
   *
   * A function of the class level rather than a string, because it is a
   * progression, and progressions in this app are computed rather than typed
   * out twenty times.
   */
  detail?: (classLevel: number) => string;
}

const IN_2014: Ruleset[] = ['2014'];
const IN_2024: Ruleset[] = ['2024'];

/** A progression written the way the SRD prints it: the levels it steps at. */
const steps = (...pairs: [number, number][]): ResourceMax => ({
  kind: 'table',
  byLevel: pairs.map(([level, count]) => ({ level, count })),
});

export const CLASS_RESOURCES: Partial<Record<ClassId, ClassResource[]>> = {
  // The app's own four, every one of them per-encounter - which is what §54
  // added `'encounter'` to the union for.
  ...FORGE_CLASS_RESOURCES,

  barbarian: [
    {
      id: 'rage',
      name: 'Rage',
      max: {
        kind: 'table',
        byLevel: [
          { level: 1, count: 2 },
          { level: 3, count: 3 },
          { level: 6, count: 4 },
          { level: 12, count: 5 },
          { level: 17, count: 6 },
        ],
      },
      // 2024 has six rages at 20th and no unlimited level, so no 2014 note.
      in2024: { recharge: 'one-short', note: undefined },
      recharge: 'long',
      display: 'pips',
      minLevel: 1,
      note: 'At 20th level rages are unlimited; the tracker stops counting at six rather than pretending there is a limit.',
    },
    {
      id: 'persistent-rage',
      name: "Persistent Rage",
      max: steps([15, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 15,
      rulesets: IN_2024,
      note: "Regain every use of Rage when you roll initiative.",
    },
  ],

  bard: [
    {
      id: 'bardic-inspiration',
      name: 'Bardic Inspiration',
      max: { kind: 'abilityMod', ability: 'cha', min: 1 },
      recharge: 'long',
      rechargeFrom: { level: 5, recharge: 'short' },
      display: 'pips',
      minLevel: 1,
      note: 'Comes back on a short rest from 5th level, when Font of Inspiration arrives. Until then it is once a day.',
    },
  ],

  cleric: [
    {
      id: 'channel-divinity',
      name: 'Channel Divinity',
      max: {
        kind: 'table',
        byLevel: [
          { level: 2, count: 1 },
          { level: 6, count: 2 },
          { level: 18, count: 3 },
        ],
      },
      // 2024 hands out one more at every step.
      in2024: { max: steps([2, 2], [6, 3], [18, 4]), recharge: 'one-short' },
      recharge: 'short',
      display: 'pips',
      minLevel: 2,
    },
    {
      id: 'divine-intervention',
      name: "Divine Intervention",
      max: steps([10, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 10,
      rulesets: IN_2024,
      note: "Any Cleric spell of 5th level or lower, no slot and no materials. Casting Wish with it at 20th costs 2d4 long rests.",
    },
  ],

  druid: [
    {
      id: 'wild-shape',
      name: 'Wild Shape',
      max: { kind: 'table', byLevel: [{ level: 2, count: 2 }] },
      in2024: { max: steps([2, 2], [6, 3], [17, 4]), recharge: 'one-short', note: undefined },
      recharge: 'short',
      display: 'pips',
      minLevel: 2,
      note: 'Two uses at every level; a Moon Druid simply gets far more out of each.',
    },
    {
      id: 'wild-resurgence',
      name: "Wild Resurgence slot",
      max: steps([5, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 5,
      rulesets: IN_2024,
      note: "Trade one use of Wild Shape for a 1st level spell slot.",
    },
    {
      id: 'archdruid',
      name: "Nature Magician",
      max: steps([20, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 20,
      rulesets: IN_2024,
      note: "Turn uses of Wild Shape into one spell slot, two levels for each use.",
    },
    /* §212: the slot half of Natural Recovery, tracked the way Arcane Recovery
       is. §247: 2024's free Circle casting is a separate use, below. */
    {
      id: 'natural-recovery',
      name: 'Natural Recovery',
      subclass: 'land',
      max: steps([2, 1]),
      in2024: { max: steps([6, 1]), minLevel: 6 },
      recharge: 'long',
      display: 'pips',
      minLevel: 2,
      detail: (level) => `${Math.ceil(level / 2)} levels of slots`,
      note: 'Once per long rest, on a short rest, recover slots totalling half your Druid level rounded up, none of 6th level or higher. Restore them in the slot tracker above.',
    },
    {
      id: 'natural-recovery-spell',
      name: 'Natural Recovery casting',
      subclass: 'land',
      max: steps([6, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 6,
      rulesets: IN_2024,
      note: 'Cast one of your Circle spells without a slot.',
    },
  ],

  fighter: [
    {
      id: 'second-wind',
      name: 'Second Wind',
      max: { kind: 'table', byLevel: [{ level: 1, count: 1 }] },
      // The change most likely to be missed: 2024 turns one use into two,
      // rising to four, which is a different feature to play around.
      in2024: { max: steps([1, 2], [4, 3], [10, 4]), recharge: 'one-short' },
      recharge: 'short',
      display: 'pips',
      minLevel: 1,
    },
    {
      id: 'action-surge',
      name: 'Action Surge',
      max: {
        kind: 'table',
        byLevel: [
          { level: 2, count: 1 },
          { level: 17, count: 2 },
        ],
      },
      recharge: 'short',
      display: 'pips',
      minLevel: 2,
    },
    {
      id: 'indomitable',
      name: 'Indomitable',
      max: {
        kind: 'table',
        byLevel: [
          { level: 9, count: 1 },
          { level: 13, count: 2 },
          { level: 17, count: 3 },
        ],
      },
      recharge: 'long',
      display: 'pips',
      minLevel: 9,
    },
    {
      // §247: from memory, as neither SRD has the Battle Master.
      id: 'superiority-dice',
      name: 'Superiority dice',
      max: steps([3, 4], [7, 5], [15, 6]),
      recharge: 'short',
      display: 'pips',
      minLevel: 3,
      subclass: 'battle-master',
      detail: (level) => `d${level >= 18 ? 12 : level >= 10 ? 10 : 8}`,
    },
  ],

  monk: [
    {
      id: 'ki',
      name: 'Ki points',
      max: { kind: 'classLevel' },
      // Renamed in 2024. The count is unchanged - your Monk level - so this is
      // one row with a new label rather than two rows that can drift apart.
      in2024: { name: 'Focus Points' },
      recharge: 'short',
      display: 'pool',
      minLevel: 2,
    },
    {
      id: 'uncanny-metabolism',
      name: "Uncanny Metabolism",
      max: steps([2, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 2,
      rulesets: IN_2024,
      note: "On rolling initiative: all your Focus Points back, and hit points equal to your Martial Arts die plus your Monk level.",
    },
  ],

  paladin: [
    {
      id: 'lay-on-hands',
      name: 'Lay on Hands',
      max: { kind: 'classLevel', times: 5 },
      recharge: 'long',
      display: 'pool',
      minLevel: 1,
      note: 'A pool of hit points to spend, not a number of uses.',
    },
    {
      id: 'divine-sense',
      name: 'Divine Sense',
      max: { kind: 'abilityMod', ability: 'cha', plus: 1, min: 1 },
      recharge: 'long',
      display: 'pips',
      minLevel: 1,
      rulesets: IN_2014,
      note: '2014 only. In 2024 this stopped being its own resource: it is a Channel Divinity option, and is counted there.',
    },
    {
      id: 'channel-divinity-paladin',
      name: 'Channel Divinity',
      max: { kind: 'table', byLevel: [{ level: 3, count: 1 }] },
      in2024: { max: steps([3, 2], [11, 3]), recharge: 'one-short' },
      recharge: 'short',
      display: 'pips',
      minLevel: 3,
    },
    {
      id: 'paladins-smite',
      name: "Paladin's Smite",
      max: steps([2, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 2,
      rulesets: IN_2024,
      note: "Divine Smite without a slot.",
    },
    {
      id: 'faithful-steed',
      name: "Faithful Steed",
      max: steps([5, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 5,
      rulesets: IN_2024,
      note: "Find Steed without a slot.",
    },
  ],

  sorcerer: [
    {
      id: 'sorcery-points',
      name: 'Sorcery points',
      max: { kind: 'classLevel' },
      recharge: 'long',
      display: 'pool',
      minLevel: 2,
      note: 'Font of Magic: trade points for a spell slot, or a slot back for its level in points. The sheet does both beside the slots.',
    },
    {
      id: 'innate-sorcery',
      name: 'Innate Sorcery',
      max: steps([1, 2]),
      recharge: 'long',
      display: 'pips',
      minLevel: 1,
      rulesets: IN_2024,
      note: 'For a minute, +1 to your Sorcerer spell save DC and advantage on your Sorcerer spell attacks. Both are added in a fight while it is on.',
    },
    {
      id: 'sorcerous-restoration',
      name: "Sorcerous Restoration",
      max: steps([5, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 5,
      rulesets: IN_2024,
      note: "On a short rest, sorcery points back up to half your Sorcerer level.",
    },
  ],

  warlock: [
    {
      id: 'mystic-arcanum',
      name: 'Mystic Arcanum',
      max: {
        kind: 'table',
        byLevel: [
          { level: 11, count: 1 },
          { level: 13, count: 2 },
          { level: 15, count: 3 },
          { level: 17, count: 4 },
        ],
      },
      recharge: 'long',
      display: 'pips',
      minLevel: 11,
      note: 'One casting each of 6th, 7th, 8th and 9th level, separate from Pact Magic.',
    },
    {
      id: 'magical-cunning',
      name: "Magical Cunning",
      max: steps([2, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 2,
      rulesets: IN_2024,
      note: "A minute of ritual returns up to half your Pact Magic slots, rounded up; at 20th, all of them.",
    },
    {
      id: 'contact-patron',
      name: "Contact Patron",
      max: steps([9, 1]),
      recharge: 'long',
      display: 'pips',
      minLevel: 9,
      rulesets: IN_2024,
      note: "Contact Other Plane without a slot, and its save is passed for you.",
    },
  ],

  wizard: [
    {
      id: 'arcane-recovery',
      name: 'Arcane Recovery',
      max: { kind: 'table', byLevel: [{ level: 1, count: 1 }] },
      recharge: 'long',
      display: 'pips',
      minLevel: 1,
      // One use a day; the number that matters is how much it gives back.
      detail: (level) => `${Math.ceil(level / 2)} levels of slots`,
      note: 'Once a day, on a short rest, recover slots totalling half your level rounded up. Restore them in the slot tracker above.',
    },
    {
      id: 'signature-spells',
      name: 'Signature Spells',
      max: steps([20, 2]),
      recharge: 'short',
      display: 'pips',
      minLevel: 20,
      note: 'Each of your two signature spells once at 3rd level without a slot.',
    },
  ],

  artificer: [
    {
      id: 'flash-of-genius',
      name: 'Flash of Genius',
      max: { kind: 'abilityMod', ability: 'int', min: 1 },
      recharge: 'long',
      display: 'pips',
      minLevel: 7,
      rulesets: IN_2014,
    },
  ],

  ranger: [
    {
      // New in 2024, and the reason a 2024 Ranger plays differently: Favored
      // Enemy stopped being a list of creature types you were good against and
      // became free castings of Hunter's Mark. That is a resource you spend,
      // where the 2014 version was a static bonus with nothing to track.
      id: 'favored-enemy',
      name: "Favored Enemy (Hunter's Mark)",
      max: steps([1, 2], [5, 3], [9, 4], [13, 5], [17, 6]),
      recharge: 'long',
      display: 'pips',
      minLevel: 1,
      rulesets: IN_2024,
      note: "Free castings of Hunter's Mark, which need no spell slot and no concentration beyond the one the spell itself asks for.",
    },
    {
      id: 'tireless',
      name: "Tireless",
      max: { kind: 'abilityMod', ability: 'wis', min: 1 },
      recharge: 'long',
      display: 'pips',
      minLevel: 10,
      rulesets: IN_2024,
      note: "As an action, 1d8 plus your Wisdom modifier in temporary hit points. A short rest also takes off a level of exhaustion.",
    },
    {
      id: 'natures-veil',
      name: "Nature's Veil",
      max: { kind: 'abilityMod', ability: 'wis', min: 1 },
      recharge: 'long',
      display: 'pips',
      minLevel: 14,
      rulesets: IN_2024,
      note: "As a bonus action, invisible until the end of your next turn.",
    },
  ],

  // Sneak Attack costs nothing and is counted on the attack line, so a Rogue
  // has nothing to track before the capstone.
  rogue: [
    {
      id: 'stroke-of-luck',
      name: 'Stroke of Luck',
      max: steps([20, 1]),
      recharge: 'short',
      display: 'pips',
      minLevel: 20,
      note: 'Turn a failure into a success, once.',
    },
  ],
};

/**
 * What Font of Magic charges to conjure a spell slot out of sorcery points.
 *
 * The rate is not linear and is not derivable - a 3rd-level slot costs 5 and a
 * 4th costs 6 - so it is a table, checked against the SRD by the data audit.
 * Nothing above 5th can be created, which is why the table simply stops.
 *
 * Going the other way needs no table: expending a slot yields its own level in
 * points.
 */
export const SORCERY_POINT_SLOT_COSTS: Record<number, number> = {
  1: 2,
  2: 3,
  3: 5,
  4: 6,
  5: 7,
};

/** Every resource a class has in a given ruleset, with 2024's revisions applied. */
export function resourcesForClass(classId: ClassId, ruleset: Ruleset): ClassResource[] {
  return (CLASS_RESOURCES[classId] ?? [])
    .filter((resource) => (resource.rulesets ?? ['2014', '2024']).includes(ruleset))
    .map((resource) =>
      ruleset === '2024' && resource.in2024 ? { ...resource, ...resource.in2024 } : resource,
    );
}
