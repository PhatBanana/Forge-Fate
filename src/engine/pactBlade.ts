import type { Ability, Build } from '../types';
import { optionsHeld } from '../data/classOptions';
import type { HeldFeature } from './features';
import type { ClassSlice } from './character';
import type { Weapon } from '../data/weapons';

/**
 * The pact weapon, §184: what Pact of the Blade and the invocations built on it
 * do to the weapon in a Warlock's main hand.
 *
 * The weapon in the main hand is taken to be the pact weapon, since conjuring or
 * bonding one is free and a Warlock who took the pact has done it.
 */

/**
 * Whether this character has a given pact. 2014 keeps it in `pactBoon`; in 2024
 * it is an invocation among the others. A 2024 character saved before §168 has
 * it in `pactBoon`, and that still counts.
 */
export function hasPact(build: Pick<Build, 'ruleset' | 'pactBoon' | 'classOptionIds'>, id: string): boolean {
  return build.pactBoon === id || (build.ruleset === '2024' && build.classOptionIds.includes(id));
}

export interface PactBlade {
  /** 2024 lets the pact weapon attack with this instead of Strength or Dexterity. */
  ability?: Ability;
  /** 2014 says the pact weapon counts as magical. 2024 does not. */
  magical: boolean;
  /** 2014 adds Charisma to every hit; 2024 a d6 to one hit a turn. §185. */
  lifedrinker?: 'every' | 'once';
  /** Eldritch Smite: a pact slot spent on a hit. */
  smite: boolean;
  /** The Extra Attack the invocations add, as features like any class's. */
  swings: HeldFeature[];
}

/** What the pact does for the weapon in the main hand, or nothing. */
export function pactBladeOf(
  build: Build,
  slices: ClassSlice[],
  weapon: Weapon | null | undefined,
): PactBlade | undefined {
  const warlock = slices.find((s) => s.klass.id === 'warlock');
  if (!warlock || !weapon || !hasPact(build, 'pact-of-the-blade')) return undefined;
  // Improved Pact Weapon is what lets the pact weapon be a bow.
  if (!weapon.melee && !build.classOptionIds.includes('improved-pact-weapon')) return undefined;

  const level = warlock.entry.level;
  const held = optionsHeld(build).filter((o) => level >= (o.prereq?.minLevel ?? 1));
  const has = (id: string) => held.some((o) => o.id === id);
  const swings = held
    .filter((o) => o.bladeSwing)
    .filter((o) => !o.prereq?.option || build.classOptionIds.includes(o.prereq.option))
    .map((o): HeldFeature => ({
      level: o.prereq?.minLevel ?? 1,
      name: o.name,
      summary: o.summary,
      tags: ['extra-attack'],
      source: warlock.klass.name,
      classLevel: level,
    }));

  return {
    ...(build.ruleset === '2024' ? { ability: 'cha' as const } : {}),
    magical: build.ruleset === '2014',
    ...(has('lifedrinker') ? { lifedrinker: build.ruleset === '2014' ? ('every' as const) : ('once' as const) } : {}),
    smite: has('eldritch-smite'),
    swings,
  };
}
