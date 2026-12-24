import { describe, expect, it } from 'vitest';
import type { Build, Ruleset } from '../types';
import { deriveBuild, emptyBuild } from './character';
import { attacksPerAction } from './features';
import { reconcileClassOptions } from './classOptions';
import { sensesFor } from './senses';
import { movementFor } from './movement';

const warlock = (ruleset: Ruleset, level: number, classOptionIds: string[], extra: Partial<Build> = {}) =>
  deriveBuild({
    ...emptyBuild(),
    ruleset,
    classes: [{ classId: 'warlock', level }],
    baseScores: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
    classOptionIds,
    ...extra,
    weapons: { ...emptyBuild().weapons, mainHandId: 'longsword', ...extra.weapons },
  });

const swings = (ctx: ReturnType<typeof warlock>) => attacksPerAction(ctx.features);

describe('the pact weapon', () => {
  it('attacks with Charisma in 2024, and is proficient with a martial blade', () => {
    const ctx = warlock('2024', 1, ['pact-of-the-blade']);
    const [blade] = ctx.attacks;
    expect(blade.ability).toBe('cha');
    expect(blade.proficient).toBe(true);
    expect(blade.toHitLines[0].label).toBe('CHA modifier (Pact of the Blade)');
    expect(blade.damage.bonus).toBe(ctx.mods.cha);
    expect(ctx.keyAbility).toBe('cha');
    // And nothing tells them to raise Strength.
    expect(ctx.abilityPriority.str).toBeLessThan(2);
  });

  it('uses Strength in 2014, is proficient and counts as magical', () => {
    const [blade] = warlock('2014', 3, [], { pactBoon: 'pact-of-the-blade' }).attacks;
    expect(blade.ability).toBe('str');
    expect(blade.proficient).toBe(true);
    expect(blade.magical).toBe(true);
  });

  it('keeps the better ability: "you can use your Charisma"', () => {
    const [blade] = warlock('2024', 1, ['pact-of-the-blade'], {
      baseScores: { str: 18, dex: 10, con: 10, int: 10, wis: 10, cha: 12 },
    }).attacks;
    expect(blade.ability).toBe('str');
  });

  it('does nothing for a Warlock without it, or for a bow', () => {
    expect(warlock('2024', 1, []).attacks[0].proficient).toBe(false);
    const bow = { weapons: { ...emptyBuild().weapons, mainHandId: 'longbow' } };
    const archer = warlock('2024', 5, ['pact-of-the-blade', 'thirsting-blade'], bow);
    expect(archer.attacks[0].ability).toBe('dex');
    expect(swings(archer)).toBe(1);
  });
});

describe('Thirsting Blade and Devouring Blade', () => {
  const both = ['pact-of-the-blade', 'thirsting-blade', 'devouring-blade'];

  it('swings twice, then three times', () => {
    expect(swings(warlock('2024', 5, both.slice(0, 1)))).toBe(1);
    expect(swings(warlock('2024', 5, both.slice(0, 2)))).toBe(2);
    expect(swings(warlock('2024', 11, both))).toBe(2);
    expect(swings(warlock('2024', 12, both))).toBe(3);
  });

  it('swings twice in 2014 too, where Devouring Blade does not exist', () => {
    expect(swings(warlock('2014', 12, both.slice(1), { pactBoon: 'pact-of-the-blade' }))).toBe(2);
  });

  it('does not add to another class\'s Extra Attack', () => {
    const ctx = warlock('2024', 5, both.slice(0, 2), {
      classes: [{ classId: 'fighter', level: 5 }, { classId: 'warlock', level: 5 }],
    });
    expect(swings(ctx)).toBe(2);
  });

  it('drops the whole chain when the pact goes', () => {
    const ctx = warlock('2024', 12, both.slice(1));
    const { build, changes } = reconcileClassOptions(ctx.build, ctx);
    expect(build.classOptionIds).toEqual([]);
    expect(changes).toHaveLength(2);
  });
});

describe('an invocation as each edition prints it', () => {
  it('gives Witch Sight truesight in 2024 only', () => {
    expect(sensesFor(warlock('2024', 15, ['witch-sight'])).blindsight).toBe(30);
    expect(sensesFor(warlock('2014', 15, ['witch-sight'])).blindsight).toBeUndefined();
  });

  it('swims with Gift of the Depths', () => {
    const ctx = warlock('2024', 5, ['gift-of-the-depths']);
    expect(movementFor(ctx).swim).toBe(ctx.speed.total);
  });

  it('trains Beguiling Influence\'s two skills, in 2014', () => {
    const trained = (r: Ruleset) => warlock(r, 2, ['beguiling-influence']).proficiencies.skills
      .filter((s) => s.sources.includes('Beguiling Influence')).map((s) => s.skill);
    expect(trained('2014').sort()).toEqual(['deception', 'persuasion']);
    expect(trained('2024')).toEqual([]);
  });

  it('drops one that 2024 does not have, and says so', () => {
    const ctx = warlock('2024', 7, ['sculptor-of-flesh', 'whispers-of-the-grave']);
    const { build, changes } = reconcileClassOptions(ctx.build, ctx);
    expect(build.classOptionIds).toEqual(['whispers-of-the-grave']);
    expect(changes[0]).toContain('Sculptor of Flesh is not in this ruleset');
  });
});
