import type { Ability, Ruleset } from '../types';
import type { Spell } from './spells';

/**
 * What a spell does to somebody besides damage, at the moment it lands. §167.
 *
 * The table a failed save reads. Hold Person used to spend its slot and leave
 * the save, the condition, and the save at the end of every turn after that to
 * whoever remembered them.
 *
 * Only conditions the app has, and the §213 hampers, are here, and only where
 * casting the spell is what brings the save on. Left out on purpose:
 *
 * - Command, Confusion, Banishment: what they do is neither.
 * - Ensnaring Strike: it rides on a hit. Ray of Sickness does too, below.
 *
 * What is left to the table is what the map cannot see: shaking a sleeper
 * awake, walking where Compulsion points.
 *
 * Every row is checked against its own edition's text in
 * `spellConditions.test.ts`.
 */
/**
 * §208: the check an action buys against what holds them, at the spell's save
 * DC. 2014 asks for the bare ability, and 2024 for Athletics. The tentacles of
 * 2014 are the one that lets them choose Dexterity.
 */
export type Tear = 'str' | 'athletics' | 'either';

/** §210: what an affliction goes on doing at this edge of each of their turns. */
export interface Harm {
  dice: string;
  type: string;
  at: 'start' | 'end';
  // §239: how a stomach differs from a poison.
  /** It comes round on the turns of whoever did it to them. */
  mine?: true;
  /** A second kind of damage in the same bite. */
  plus?: { dice: string; type: string };
  /** Saved against each time. */
  save?: { ability: Ability; dc: number };
  /** Once, as its clock runs out. */
  last?: true;
}

/** §239: swallowed. `spit`: hurt it this much from in there in one turn, and it
    saves or brings everybody back up. `dealt` is the count so far this turn.
    §254: `cube`: inside a gelatinous cube, which nobody falls out of prone. */
export interface Within {
  cube?: true;
  spit?: { at: number; dc: number; dealt?: number };
}

/** §254: what a curse or a disease takes off the hit point maximum by the day. */
export interface Daily {
  dice: string;
  /** Saved against first. `cures`: passing it is the end of it. */
  save?: { ability: Ability; dc: number; cures?: true };
  /** What it took comes back when it ends, or at the next long rest after. */
  back?: 'over' | 'rest';
  /** A long rest does them no good at all. */
  noRest?: true;
  /** What it has had so far. */
  took?: number;
}

/**
 * §213: what a failed save costs that is no condition. A row or a stat block
 * says it, and the affliction carries it as written.
 */
export interface Hampers {
  /** One halving, however many things say so. */
  halfSpeed?: true;
  /** Taken off their AC, and off their Dexterity saves. */
  acPenalty?: number;
  dexPenalty?: number;
  noReactions?: true;
  /** §230: disadvantage on these saves, and on checks made with these. */
  badSaves?: Ability[];
  badChecks?: Ability[] | 'all';
  /** §236: feet off their speed. Two of these do not add up. */
  slower?: number;
  /** §236: disadvantage on the next attack roll they make, which uses it up. */
  sapped?: true;
  /** §236: advantage on the next one made at them by whoever did this. */
  exposed?: true;
  /** §240: an action or a bonus action on their turn, and not both. */
  oneKind?: true;
  /** §242: a move, an action or a bonus action, and only the one. */
  oneThing?: true;
  /** §240: one attack a turn, whatever Extra Attack or Multiattack says. */
  oneAttack?: true;
  /** §240: a spell with a Somatic component fails a quarter of the time. */
  fumbles?: true;
  /** §245: a spell of 1 action waits for their next turn on a d20 of 11 or more. */
  delays?: true;
  /** §249: a d4 on every attack roll and save, added or taken off. */
  d4?: 1 | -1;
  /** §249: put on their AC, and a base AC to use instead when they wear no armor. */
  acBonus?: number;
  acBase?: number;
  /** §249: attacks at them have advantage, and being invisible is no help to them. */
  lit?: true;
  /** §249: it ends once they attack or cast. */
  fleeting?: true;
  /** §251: Haste is on them, or it has just left them and they cannot move or act. */
  hasted?: true | 'over';
  /** §254: it takes more of them every day. */
  daily?: Daily;
  /** Limits nothing here enforces, in words the table can read out. */
  also?: string;
}

export interface Inflicts extends Hampers {
  /** §249: only a placeholder when it is a boon. */
  save: Ability;
  /** §249: a help to whoever has it, so it goes to your own side and nobody saves. */
  boon?: true;
  conditions: string[];
  /**
   * Only the first condition is resisted, and the rest hang on it: Hypnotic
   * Pattern incapacitates *while charmed*, so what cannot be charmed is
   * untouched. Otherwise each lands or not by itself.
   */
  together?: true;
  /** The caster picks one of these, laid over the rest of the row. */
  either?: (Partial<Inflicts> & { conditions: string[] })[];
  /** Creatures it may be aimed at. One when absent; an area ignores it. */
  targets?: number;
  /** One more of them for each slot level above the spell's own. */
  morePerSlot?: true;
  /** They save again at this edge of each of their turns, and a pass ends it. */
  repeat?: 'start' | 'end';
  /** §201: Fear only asks again from behind cover that breaks sight. */
  repeatOutOfSight?: true;
  /** §255: or asks again at disadvantage while whoever did it is in sight. */
  repeatInSight?: true;
  /** What failing that later save costs. */
  hurts?: { dice: string; type: string; perSlot?: string };
  /** It takes this many passes or failures to settle, rather than one pass. */
  need?: number;
  /** What it becomes once the failures reach `need`. */
  worsens?: string[];
  /**
   * What damage does. The books often say damage *from the caster's side*,
   * which the battle screen cannot tell from any other.
   */
  onDamage?: 'ends' | 'saves' | 'saves with advantage';
  /** Its own clock, where that is not the spell's duration. */
  lasts?: 'your next turn starts' | 'your next turn ends' | '1 minute' | '5 minutes';
  only?: 'humanoid' | 'beast' | 'humanoid or giant' | 'humanoid or beast';
  /** Creature types it does nothing to. */
  spares?: string[];
  /** Creature types that save with disadvantage. */
  weak?: string[];
  /** An Intelligence at or below this is beneath it. */
  mindless?: number;
  /** An Intelligence at or above this sees through it. */
  clever?: number;
  /** They cannot move while it holds, which being incapacitated does not say. */
  rooted?: true;
  /** Any other spell aimed at them ends it. */
  brittle?: true;
  tear?: Tear;
  /** Held to the end of its duration, what it worsened into is there to stay. */
  lasting?: true;
  /** What it does to a concentrating creature: gone with the failed save, a Constitution
      save of its own, or gone whatever else happens to them (§258). */
  jolts?: 'with the save' | 'con save' | 'always';
  /** From this slot up it runs longer than the minute its duration says. */
  longerFrom?: number;
  /** Whoever you are fighting saves with advantage. */
  wary?: true;
  /** Elves, and anything immune to exhaustion, do not sleep. */
  sleepless?: true;
}

const DOMINATE: Inflicts = { save: 'wis', conditions: ['charmed'], wary: true, onDamage: 'saves' };

const BOTH: Record<string, Inflicts> = {
  'animal-friendship': { save: 'wis', conditions: ['charmed'], only: 'beast', onDamage: 'ends' },
  'charm-person': {
    save: 'wis', conditions: ['charmed'], only: 'humanoid', wary: true, onDamage: 'ends', morePerSlot: true,
  },
  entangle: { save: 'str', conditions: ['restrained'], tear: 'str' },
  grease: { save: 'dex', conditions: ['prone'] },
  'blindness-deafness': {
    save: 'con', conditions: ['blinded'], either: [{ conditions: ['blinded'] }, { conditions: ['deafened'] }],
    repeat: 'end', morePerSlot: true,
  },
  'hold-person': { save: 'wis', conditions: ['paralyzed'], only: 'humanoid', repeat: 'end', morePerSlot: true },
  fear: { save: 'wis', conditions: ['frightened'], repeatOutOfSight: true },
  'hypnotic-pattern': { save: 'wis', conditions: ['charmed', 'incapacitated'], together: true, rooted: true, onDamage: 'ends' },
  'dominate-beast': { ...DOMINATE, only: 'beast', longerFrom: 9 },
  'dominate-person': { ...DOMINATE, only: 'humanoid', longerFrom: 6 },
  'dominate-monster': { ...DOMINATE, longerFrom: 9 },
  geas: { save: 'wis', conditions: ['charmed'] },
  'modify-memory': {
    save: 'wis', conditions: ['charmed', 'incapacitated'], together: true, wary: true, onDamage: 'ends', brittle: true,
  },
  'flesh-to-stone': { save: 'con', conditions: ['restrained'], repeat: 'end', need: 3, worsens: ['petrified'], lasting: true },
  sunbeam: { save: 'con', conditions: ['blinded'], lasts: 'your next turn starts' },
  earthquake: { save: 'dex', conditions: ['prone'] },
  sunburst: { save: 'con', conditions: ['blinded'], lasts: '1 minute', repeat: 'end' },
  // §213: the editions differ only in what is left to the table.
  slow: {
    save: 'wis', conditions: [], targets: 6, repeat: 'end',
    halfSpeed: true, acPenalty: 2, dexPenalty: 2, noReactions: true, oneKind: true, oneAttack: true,
  },
  bless: { save: 'wis', boon: true, conditions: [], d4: 1, targets: 3, morePerSlot: true },
  bane: { save: 'cha', conditions: [], d4: -1, targets: 3, morePerSlot: true },
  'faerie-fire': { save: 'dex', conditions: [], lit: true },
  'shield-of-faith': { save: 'wis', boon: true, conditions: [], acBonus: 2 },
  'mage-armor': { save: 'wis', boon: true, conditions: [], acBase: 13 },
  haste: { save: 'wis', boon: true, conditions: [], acBonus: 2, hasted: true },
  invisibility: { save: 'wis', boon: true, conditions: ['invisible'], fleeting: true, morePerSlot: true },
  'greater-invisibility': { save: 'wis', boon: true, conditions: ['invisible'] },
};

const ONLY_2014: Record<string, Inflicts> = {
  slow: {
    ...BOTH.slow,
    delays: true,
  },
  'animal-friendship': { ...BOTH['animal-friendship'], clever: 4 },
  earthquake: { ...BOTH.earthquake, jolts: 'con save' },
  'tashas-hideous-laughter': {
    save: 'wis', conditions: ['prone', 'incapacitated'], repeat: 'end', onDamage: 'saves with advantage', mindless: 4,
  },
  'phantasmal-killer': {
    save: 'wis', conditions: ['frightened'], repeat: 'start',
    hurts: { dice: '4d10', type: 'psychic', perSlot: '1d10' },
  },
  'hold-monster': { save: 'wis', conditions: ['paralyzed'], repeat: 'end', spares: ['undead'], morePerSlot: true },
  eyebite: {
    save: 'wis', conditions: ['unconscious'], onDamage: 'ends',
    either: [{ conditions: ['unconscious'], onDamage: 'ends' }, { conditions: ['frightened'] }],
  },
  sunbeam: { ...BOTH.sunbeam, weak: ['undead', 'ooze'] },
  sunburst: { ...BOTH.sunburst, weak: ['undead', 'ooze'] },
  'storm-of-vengeance': { save: 'con', conditions: ['deafened'], lasts: '5 minutes' },
  weird: { save: 'wis', conditions: ['frightened'], repeat: 'start', hurts: { dice: '4d10', type: 'psychic' } },
};

const ONLY_2024: Record<string, Inflicts> = {
  slow: {
    ...BOTH.slow,
    fumbles: true,
  },
  'animal-friendship': { ...BOTH['animal-friendship'], morePerSlot: true },
  entangle: { ...BOTH.entangle, tear: 'athletics' },
  'dominate-beast': { ...BOTH['dominate-beast'], longerFrom: 5 },
  earthquake: { ...BOTH.earthquake, jolts: 'with the save' },
  'color-spray': { save: 'con', conditions: ['blinded'], lasts: 'your next turn ends' },
  sleep: {
    save: 'wis', conditions: ['incapacitated'], repeat: 'end', need: 1, worsens: ['unconscious'],
    onDamage: 'ends', sleepless: true,
  },
  'tashas-hideous-laughter': {
    save: 'wis', conditions: ['prone', 'incapacitated'], repeat: 'end', onDamage: 'saves with advantage',
    morePerSlot: true,
  },
  suggestion: { save: 'wis', conditions: ['charmed'], onDamage: 'ends' },
  'charm-monster': { save: 'wis', conditions: ['charmed'], wary: true, onDamage: 'ends', morePerSlot: true },
  compulsion: { save: 'wis', conditions: ['charmed'], targets: Infinity },
  contagion: { save: 'con', conditions: ['poisoned'], repeat: 'end', need: 3 },
  'hold-monster': { save: 'wis', conditions: ['paralyzed'], repeat: 'end', morePerSlot: true },
  eyebite: {
    save: 'wis', conditions: ['unconscious'], onDamage: 'ends',
    either: [{ conditions: ['unconscious'], onDamage: 'ends' }, { conditions: ['frightened'] }, { conditions: ['poisoned'] }],
  },
  'flesh-to-stone': { ...BOTH['flesh-to-stone'], spares: ['construct'] },
  'mass-suggestion': { save: 'wis', conditions: ['charmed'], targets: 12, onDamage: 'ends' },
  'ottos-irresistible-dance': { save: 'wis', conditions: ['charmed'] },
  'storm-of-vengeance': { save: 'con', conditions: ['deafened'] },
  weird: { save: 'wis', conditions: ['frightened'], repeat: 'end', hurts: { dice: '5d10', type: 'psychic' } },
};

export const inflictsOf = (spell: Pick<Spell, 'id'>, ruleset: Ruleset): Inflicts | undefined =>
  (ruleset === '2024' ? ONLY_2024 : ONLY_2014)[spell.id] ?? BOTH[spell.id];

/** §200: a condition that comes with the hit. No save means nothing is rolled. */
export type OnHit = Omit<Inflicts, 'save'> & { save?: Ability };

/** SRD 5.1 has no spell that does this to whoever its attack roll hits. */
const ON_HIT: Record<Ruleset, Record<string, OnHit>> = {
  '2014': {},
  '2024': {
    'ray-of-sickness': { conditions: ['poisoned'], lasts: 'your next turn ends' },
    'conjure-fey': { conditions: ['frightened'], lasts: 'your next turn starts' },
  },
};

export const onHitOf = (spell: Pick<Spell, 'id'>, ruleset: Ruleset): OnHit | undefined => ON_HIT[ruleset][spell.id];

export const onHitSpells = (ruleset: Ruleset): string[] => Object.keys(ON_HIT[ruleset]);

/** Every spell with a row in this edition, for the audit. */
export const inflictingSpells = (ruleset: Ruleset): string[] => [
  ...new Set([...Object.keys(BOTH), ...Object.keys(ruleset === '2024' ? ONLY_2024 : ONLY_2014)]),
];
