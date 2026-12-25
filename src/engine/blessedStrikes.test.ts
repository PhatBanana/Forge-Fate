import { describe, expect, it } from 'vitest';
import type { Build, ClassId, Ruleset } from '../types';
import { spellById } from '../data/spells2024';
import { castingOf } from '../casting';
import { emptyPlay } from '../play';
import { deriveBuild, emptyBuild } from './character';
import { optionGroups, reconcileClassOptions, slotsFor } from './classOptions';
import { potentBonus } from './blessedStrikes';

const at = (classId: ClassId, level: number, ids: string[], subclassId?: string, ruleset: Ruleset = '2024', more: Partial<Build> = {}) =>
  deriveBuild({
    ...emptyBuild(), ruleset, classes: [{ classId, level, subclassId }], classOptionIds: ids,
    baseScores: { str: 10, dex: 14, con: 14, int: 10, wis: 16, cha: 10 }, ...more,
  });
const cantrip = (ctx: ReturnType<typeof at>, id: string) => {
  const spell = spellById(id, ctx.build.ruleset)!;
  return potentBonus(spell, ctx, ctx.spellcasting.sources);
};

describe('Potent Spellcasting', () => {
  it('is Wisdom on a cantrip of that class, once picked and arrived', () => {
    expect(cantrip(at('cleric', 7, ['potent-spellcasting']), 'sacred-flame')).toBe(3);
    expect(cantrip(at('cleric', 6, ['potent-spellcasting']), 'sacred-flame')).toBe(0);
    expect(cantrip(at('cleric', 7, ['divine-strike']), 'sacred-flame')).toBe(0);
    expect(cantrip(at('druid', 7, ['potent-spellcasting-druid']), 'produce-flame')).toBe(3);
    expect(cantrip(at('cleric', 7, ['potent-spellcasting']), 'guiding-bolt')).toBe(0);
  });

  it('comes from the domain in 2014', () => {
    expect(cantrip(at('cleric', 8, [], 'light', '2014'), 'sacred-flame')).toBe(3);
    expect(cantrip(at('cleric', 7, [], 'light', '2014'), 'sacred-flame')).toBe(0);
    expect(cantrip(at('cleric', 8, [], 'life', '2014'), 'sacred-flame')).toBe(0);
  });

  it('reaches the casting the board rolls and the damage estimate', () => {
    const spellIds = ['sacred-flame'];
    const dice = (ids: string[]) => {
      const ctx = at('cleric', 7, ids, undefined, '2024', { spellIds });
      return JSON.stringify(castingOf(ctx, emptyPlay(), spellById('sacred-flame', '2024')!, 0));
    };
    expect(dice(['potent-spellcasting'])).toContain('2d8+3');
    expect(dice([])).not.toContain('+3');
    const estimate = (ids: string[]) => at('cleric', 7, ids, undefined, '2024', { spellIds })
      .dpr.lines.find((line) => line.label === 'Sacred Flame')?.value ?? 0;
    expect(estimate([])).toBeGreaterThan(0);
    expect(estimate(['potent-spellcasting'])).toBeGreaterThan(estimate([]));
  });
});

describe('the choice', () => {
  it('opens at 7th for a 2024 Cleric and Druid, and at 3rd for a Hunter in both', () => {
    expect([6, 7].map((n) => slotsFor('blessed-strikes', at('cleric', n, [])))).toEqual([0, 1]);
    expect(slotsFor('blessed-strikes', at('cleric', 8, [], undefined, '2014'))).toBe(0);
    expect([6, 7].map((n) => slotsFor('elemental-fury', at('druid', n, [])))).toEqual([0, 1]);
    const prey = (ruleset: Ruleset, subclassId?: string) =>
      optionGroups(at('ranger', 3, [], subclassId, ruleset)).find((g) => g.kind === 'hunters-prey')?.suggestions.map((s) => s.id).sort();
    expect(prey('2014', 'hunter')).toEqual(['colossus-slayer', 'giant-killer', 'horde-breaker']);
    expect(prey('2024', 'hunter')).toEqual(['colossus-slayer', 'horde-breaker']);
    expect(prey('2024')).toBeUndefined();
  });

  it('goes when the feature does', () => {
    const left = (ctx: ReturnType<typeof at>) => reconcileClassOptions(ctx.build, ctx).build.classOptionIds;
    expect(left(at('cleric', 7, ['divine-strike']))).toEqual(['divine-strike']);
    expect(left(at('cleric', 6, ['divine-strike']))).toEqual([]);
    expect(left(at('ranger', 5, ['colossus-slayer'], 'hunter'))).toEqual(['colossus-slayer']);
    expect(left(at('ranger', 5, ['colossus-slayer'], 'gloom-stalker'))).toEqual([]);
    expect(left(at('ranger', 5, ['giant-killer'], 'hunter'))).toEqual([]);
  });

  it('is in the damage estimate', () => {
    const labels = (ids: string[]) => JSON.stringify(at('ranger', 5, ids, 'hunter').dpr);
    expect(labels(['colossus-slayer'])).toContain('Colossus Slayer 1d8');
    expect(labels([])).not.toContain('Colossus Slayer');
  });
});
