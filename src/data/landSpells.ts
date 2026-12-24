import type { ClassSlice } from '../engine/character';
import type { Ruleset } from '../types';

// §199: the SRD land tables grant spells at Druid levels.
export const LAND_SPELLS_2014 = {
  arctic: {
    3: ['hold-person', 'spike-growth'],
    5: ['sleet-storm', 'slow'],
    7: ['freedom-of-movement', 'ice-storm'],
    9: ['commune-with-nature', 'cone-of-cold'],
  },
  coast: {
    3: ['mirror-image', 'misty-step'],
    5: ['water-breathing', 'water-walk'],
    7: ['control-water', 'freedom-of-movement'],
    9: ['conjure-elemental', 'scrying'],
  },
  desert: {
    3: ['blur', 'silence'],
    5: ['create-food-and-water', 'protection-from-energy'],
    7: ['blight', 'hallucinatory-terrain'],
    9: ['insect-plague', 'wall-of-stone'],
  },
  forest: {
    3: ['barkskin', 'spider-climb'],
    5: ['call-lightning', 'plant-growth'],
    7: ['divination', 'freedom-of-movement'],
    9: ['commune-with-nature', 'tree-stride'],
  },
  grassland: {
    3: ['invisibility', 'pass-without-trace'],
    5: ['daylight', 'haste'],
    7: ['divination', 'freedom-of-movement'],
    9: ['dream', 'insect-plague'],
  },
  mountain: {
    3: ['spider-climb', 'spike-growth'],
    5: ['lightning-bolt', 'meld-into-stone'],
    7: ['stone-shape', 'stoneskin'],
    9: ['passwall', 'wall-of-stone'],
  },
  swamp: {
    3: ['melfs-acid-arrow', 'darkness'],
    5: ['water-walk', 'stinking-cloud'],
    7: ['freedom-of-movement', 'locate-creature'],
    9: ['insect-plague', 'scrying'],
  },
};

export const LAND_SPELLS_2024 = {
  arid: {
    3: ['blur', 'burning-hands', 'fire-bolt'],
    5: ['fireball'],
    7: ['blight'],
    9: ['wall-of-stone'],
  },
  polar: {
    3: ['fog-cloud', 'hold-person', 'ray-of-frost'],
    5: ['sleet-storm'],
    7: ['ice-storm'],
    9: ['cone-of-cold'],
  },
  temperate: {
    3: ['misty-step', 'shocking-grasp', 'sleep'],
    5: ['lightning-bolt'],
    7: ['freedom-of-movement'],
    9: ['tree-stride'],
  },
  tropical: {
    3: ['acid-splash', 'ray-of-sickness', 'web'],
    5: ['stinking-cloud'],
    7: ['polymorph'],
    9: ['insect-plague'],
  },
};

export type Land2014 = keyof typeof LAND_SPELLS_2014;
export type Land2024 = keyof typeof LAND_SPELLS_2024;

export const LANDS_2014 = Object.keys(LAND_SPELLS_2014) as Land2014[];
export const LANDS_2024 = Object.keys(LAND_SPELLS_2024) as Land2024[];
export const DEFAULT_LAND: Land2024 = 'temperate';

export const LAND_RESISTANCE = {
  arid: 'fire',
  polar: 'cold',
  temperate: 'lightning',
  tropical: 'poison',
} as const satisfies Record<Land2024, string>;

export function land2014Of(value: unknown): Land2014 | undefined {
  return LANDS_2014.find((land) => land === value);
}

export function land2024Of(value: unknown): Land2024 {
  return LANDS_2024.find((land) => land === value) ?? DEFAULT_LAND;
}

export function landDruidLevel(slices: ClassSlice[], ruleset: Ruleset): number {
  const level = slices.find((slice) =>
    slice.klass.id === 'druid' && slice.subclass?.id === 'land',
  )?.entry.level ?? 0;
  return level >= (ruleset === '2014' ? 2 : 3) ? level : 0;
}

export function landSpellIds(slices: ClassSlice[], ruleset: Ruleset, land?: Land2014 | Land2024): string[] {
  const level = landDruidLevel(slices, ruleset);
  if (!level) return [];
  const origin = land2014Of(land);
  const table: Record<number, string[]> = ruleset === '2024' ? LAND_SPELLS_2024[land2024Of(land)]
    : origin ? LAND_SPELLS_2014[origin] : {};
  return Object.entries(table).flatMap(([at, spells]) => Number(at) <= level ? spells : []);
}

export const landName = (land: Land2014 | Land2024): string =>
  land[0].toUpperCase() + land.slice(1);
