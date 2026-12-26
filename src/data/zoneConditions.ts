import type { Ability, Ruleset } from '../types';
import type { SpellArea } from './spellAreas';
import type { Harm, Tear } from './spellConditions';

export type ZoneSpellId = 'web' | 'stinking-cloud' | 'sleet-storm' | 'grease' | 'evards-black-tentacles'
  // §270: a monster's own, by names no spell has.
  | 'djinni-whirlwind' | 'fetid-cloud';
export type ZoneTrigger = 'place' | 'start' | 'enter' | 'end';

export interface ZoneCondition extends SpellArea {
  id: ZoneSpellId;
  ruleset: Ruleset;
  ability: Ability;
  conditions: string[];
  triggers: ZoneTrigger[];
  /** 'entry' limits walking in; 'turn' limits the start and end of a turn too. */
  once?: 'entry' | 'turn';
  ownTurn?: true;
  /** What fire does to it, by the same table as the hand-placed ground. */
  surface?: 'web' | 'grease';
  difficult?: true;
  /** §208: how whoever it holds gets out. */
  tear?: Tear;
  rounds: number;
  concentration: boolean;
  /** §270: a creature's own doing and no spell, so Magic Resistance has no say. */
  natural?: true;
  /** Whoever made it walks through it. Whoever it holds goes where it goes. */
  moves?: { feet: number; action?: true };
  /** It goes when whoever made it can no longer see it. */
  watched?: true;
  harms?: Harm;
  repeat?: 'end';
}

type Row = Omit<ZoneCondition, 'id' | 'ruleset'>;
const WEB: Row = {
  shape: 'cube', feet: 20, ability: 'dex', conditions: ['restrained'], triggers: ['start', 'enter'],
  rounds: 600, concentration: true, difficult: true, surface: 'web',
};
const CLOUD: Row = {
  shape: 'sphere', feet: 20, ability: 'con', conditions: ['poisoned'], triggers: ['start'],
  rounds: 10, concentration: true,
};
const SLEET: Row = {
  shape: 'sphere', feet: 40, ability: 'dex', conditions: ['prone'], triggers: ['enter', 'start'],
  once: 'entry', rounds: 10, concentration: true, difficult: true,
};
const GREASE: Row = {
  shape: 'cube', feet: 10, ability: 'dex', conditions: ['prone'], triggers: ['place', 'enter', 'end'],
  rounds: 10, concentration: false, difficult: true,
};
const TENTACLES: Row = {
  shape: 'cube', feet: 20, ability: 'dex', conditions: ['restrained'], triggers: ['enter', 'start'],
  once: 'entry', rounds: 10, concentration: true, difficult: true,
};
const WHIRLWIND: Row = {
  shape: 'sphere', feet: 5, ability: 'str', conditions: ['restrained'], triggers: ['place', 'enter'],
  rounds: 600, concentration: true, natural: true, notYou: true,
};
const ROWS: Record<Ruleset, Partial<Record<ZoneSpellId, Row>>> = {
  '2014': {
    web: { ...WEB, ownTurn: true, tear: 'str' },
    'stinking-cloud': { ...CLOUD, conditions: [] },
    'sleet-storm': SLEET,
    grease: { ...GREASE, surface: 'grease' },
    'evards-black-tentacles': { ...TENTACLES, tear: 'either' },
    'djinni-whirlwind': { ...WHIRLWIND, tear: 'str', moves: { feet: 60, action: true }, watched: true },
    'fetid-cloud': {
      shape: 'sphere', feet: 10, ability: 'con', conditions: ['poisoned'], triggers: ['start'],
      rounds: 10, concentration: false, natural: true,
    },
  },
  '2024': {
    web: { ...WEB, once: 'entry', tear: 'athletics' },
    'stinking-cloud': CLOUD,
    'sleet-storm': { ...SLEET, feet: 20 },
    grease: GREASE,
    'evards-black-tentacles': { ...TENTACLES, ability: 'str', triggers: ['place', 'enter', 'end'], once: 'turn', tear: 'athletics' },
    'djinni-whirlwind': {
      ...WHIRLWIND, feet: 20, once: 'turn', moves: { feet: 20 }, repeat: 'end',
      harms: { dice: '6d6', type: 'thunder', at: 'start' },
    },
  },
};

export function zoneConditionOf(id: string, ruleset: Ruleset): ZoneCondition | undefined {
  if (!Object.hasOwn(ROWS[ruleset], id)) return undefined;
  return { ...ROWS[ruleset][id as ZoneSpellId]!, id: id as ZoneSpellId, ruleset };
}
