import type { Ability, Ruleset } from '../types';
import type { Spell } from './spells';

/**
 * What a spell does to somebody besides damage, at the moment it lands. §167.
 *
 * The table a failed save reads. Hold Person used to spend its slot and leave
 * the save, the condition, and the save at the end of every turn after that to
 * whoever remembered them.
 *
 * Only conditions the app has are here, and only where casting the spell is
 * what brings the save on. Left out on purpose:
 *
 * - Web, Sleet Storm, Stinking Cloud: ground that asks when you walk into it.
 * - Command, Confusion, Slow, Banishment: what they do is not a condition.
 * - Power Word Stun, Divine Word, and 2014's Sleep and Color Spray: they go by
 *   hit points rather than, or as well as, by a save.
 * - Ensnaring Strike, Ray of Sickness: they ride on a hit.
 *
 * What is left to the table is what the map cannot see: shaking a sleeper
 * awake, tearing free of the vines, running out of sight of the thing you fear.
 *
 * Every row is checked against its own edition's text in
 * `spellConditions.test.ts`.
 */
export interface Inflicts {
  save: Ability;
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
  only?: 'humanoid' | 'beast';
  /** Creature types it does nothing to. */
  spares?: string[];
  /** Creature types that save with disadvantage. */
  weak?: string[];
  /** An Intelligence at or below this is beneath it. */
  mindless?: number;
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
  entangle: { save: 'str', conditions: ['restrained'] },
  grease: { save: 'dex', conditions: ['prone'] },
  'blindness-deafness': {
    save: 'con', conditions: ['blinded'], either: [{ conditions: ['blinded'] }, { conditions: ['deafened'] }],
    repeat: 'end', morePerSlot: true,
  },
  'hold-person': { save: 'wis', conditions: ['paralyzed'], only: 'humanoid', repeat: 'end', morePerSlot: true },
  fear: { save: 'wis', conditions: ['frightened'] },
  'hypnotic-pattern': { save: 'wis', conditions: ['charmed', 'incapacitated'], together: true, onDamage: 'ends' },
  'dominate-beast': { ...DOMINATE, only: 'beast' },
  'dominate-person': { ...DOMINATE, only: 'humanoid' },
  'dominate-monster': DOMINATE,
  geas: { save: 'wis', conditions: ['charmed'] },
  'modify-memory': {
    save: 'wis', conditions: ['charmed', 'incapacitated'], together: true, wary: true, onDamage: 'ends',
  },
  'flesh-to-stone': { save: 'con', conditions: ['restrained'], repeat: 'end', need: 3, worsens: ['petrified'] },
  sunbeam: { save: 'con', conditions: ['blinded'], lasts: 'your next turn starts' },
  earthquake: { save: 'dex', conditions: ['prone'] },
  sunburst: { save: 'con', conditions: ['blinded'], lasts: '1 minute', repeat: 'end' },
};

const ONLY_2014: Record<string, Inflicts> = {
  'tashas-hideous-laughter': {
    save: 'wis', conditions: ['prone', 'incapacitated'], repeat: 'end', onDamage: 'saves with advantage', mindless: 4,
  },
  'phantasmal-killer': {
    save: 'wis', conditions: ['frightened'], repeat: 'start',
    hurts: { dice: '4d10', type: 'psychic', perSlot: '1d10' },
  },
  'hold-monster': { save: 'wis', conditions: ['paralyzed'], repeat: 'end', spares: ['undead'], morePerSlot: true },
  eyebite: {
    save: 'wis', conditions: ['unconscious'],
    either: [{ conditions: ['unconscious'], onDamage: 'ends' }, { conditions: ['frightened'] }],
  },
  sunbeam: { ...BOTH.sunbeam, weak: ['undead', 'ooze'] },
  sunburst: { ...BOTH.sunburst, weak: ['undead', 'ooze'] },
  'storm-of-vengeance': { save: 'con', conditions: ['deafened'], lasts: '5 minutes' },
  weird: { save: 'wis', conditions: ['frightened'], repeat: 'start', hurts: { dice: '4d10', type: 'psychic' } },
};

const ONLY_2024: Record<string, Inflicts> = {
  'animal-friendship': { ...BOTH['animal-friendship'], morePerSlot: true },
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
  compulsion: { save: 'wis', conditions: ['charmed'], targets: Infinity, repeat: 'end' },
  'evards-black-tentacles': { save: 'str', conditions: ['restrained'] },
  contagion: { save: 'con', conditions: ['poisoned'], repeat: 'end', need: 3 },
  'hold-monster': { save: 'wis', conditions: ['paralyzed'], repeat: 'end', morePerSlot: true },
  eyebite: {
    save: 'wis', conditions: ['unconscious'],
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

/** Every spell with a row in this edition, for the audit. */
export const inflictingSpells = (ruleset: Ruleset): string[] => [
  ...new Set([...Object.keys(BOTH), ...Object.keys(ruleset === '2024' ? ONLY_2024 : ONLY_2014)]),
];
