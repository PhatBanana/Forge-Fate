import type { Ruleset } from '../types';
import type { ZoneShape } from '../zones';
import type { Spell } from './spells';

/**
 * The ground a spell covers at the moment it is cast. §166.
 *
 * These shapes answer who is standing in the spell when it lands. Spells
 * that keep asking after they land get their shape from zoneConditions.ts.
 *
 * Cylinders and emanations are written as spheres: seen from above, which is
 * how the map sees everything, they are the same squares. A spell whose shape
 * the grid cannot draw honestly is left out and its targets are picked by
 * hand: Fire Storm is ten cubes placed anywhere, Tsunami is a wall that moves.
 *
 * Audited against SRD 5.2 in `spells2024.test.ts`.
 */

export interface SpellArea {
  shape: ZoneShape;
  /** Radius for a sphere, edge for a cube, length for a cone or line. */
  feet: number;
  /** "Other than you": the caster is never caught in it. */
  notYou?: true;
}

const sphere = (feet: number): SpellArea => ({ shape: 'sphere', feet });
const cube = (feet: number): SpellArea => ({ shape: 'cube', feet });
const cone = (feet: number): SpellArea => ({ shape: 'cone', feet });
const line = (feet: number): SpellArea => ({ shape: 'line', feet });

const AREAS: Record<string, SpellArea> = {
  entangle: cube(20),
  grease: cube(10),
  'faerie-fire': cube(20),
  'color-spray': cone(15),
  sleep: sphere(20),
  'burning-hands': cone(15),
  thunderwave: cube(15),
  shatter: sphere(10),
  fear: cone(30),
  'hypnotic-pattern': cube(30),
  'call-lightning': sphere(5),
  fireball: sphere(20),
  'lightning-bolt': line(100),
  'wind-wall': line(50),
  'conjure-barrage': cone(60),
  'ice-storm': sphere(20),
  'wall-of-fire': line(60),
  'cone-of-cold': cone(60),
  'conjure-volley': sphere(40),
  'flame-strike': sphere(10),
  'insect-plague': sphere(20),
  'circle-of-death': sphere(60),
  'otilukes-freezing-sphere': sphere(60),
  sunbeam: line(60),
  'wall-of-thorns': line(60),
  whirlwind: sphere(10),
  'incendiary-cloud': sphere(20),
  earthquake: sphere(100),
  sunburst: sphere(60),
  'meteor-swarm': sphere(40),
  weird: sphere(30),
};

/** Spells whose ground on casting is new in 2024, or different. */
const AREAS_2024: Record<string, SpellArea> = {
  entangle: { ...cube(20), notYou: true },
  'acid-splash': sphere(5),
  'ice-knife': sphere(5),
  moonbeam: sphere(5),
  'evards-black-tentacles': cube(20),
  'vitriolic-sphere': sphere(20),
  cloudkill: sphere(20),
  'blade-barrier': line(100),
  'conjure-celestial': sphere(10),
  'color-spray': cone(15),
  sleep: sphere(5),
};

export const areaOf = (spell: Spell, ruleset: Ruleset): SpellArea | undefined =>
  (ruleset === '2024' ? AREAS_2024[spell.id] : undefined) ?? AREAS[spell.id];

/**
 * §180: pointed at a few creatures who have to be close together. The damage
 * table's `targets` is how many it can be expected to catch, not this.
 *
 * "If you choose two, they must be within 5 feet of each other", and a bolt at
 * one with three more that leap "as many as three other targets, each of which
 * must be within 30 feet of the first" and one more "for each slot level above
 * 6th". SRD 5.1; Acid Splash is an area in 5.2.
 */
export interface SpellCluster {
  limit: number;
  /** Feet from the first one chosen. */
  near: number;
  perSlot?: number;
}

const CLUSTERS: Record<string, SpellCluster> = {
  'acid-splash': { limit: 2, near: 5 },
  'chain-lightning': { limit: 4, near: 30, perSlot: 1 },
};

export const clusterOf = (spell: Spell, ruleset: Ruleset): SpellCluster | undefined =>
  areaOf(spell, ruleset) ? undefined : CLUSTERS[spell.id];

/** Whether the area starts at the caster, as a cone of fire from the hands does. */
export const fromCaster = (spell: Spell): boolean => spell.range.startsWith('Self');
