import { describe, expect, it } from 'vitest';
import { castingOf } from './casting';
import { endInnate, innateNote, innateSorcery, startInnate } from './innateSorcery';
import { easedByShortRest } from './sheet';
import { emptyPlay, longRest, shortRest, tickConditions } from './play';
import { buildOf, ctxOf } from './test/factories';
import { performRoll, raised, rollOptionsFor } from './seatRolls';
import type { Build, ClassId, Ruleset } from './types';

/** §182: the 2024 features that were text. */
const at = (classId: ClassId, level: number, ruleset: Ruleset = '2024', more: Partial<Build> = {}) =>
  ctxOf({ ruleset, classes: [{ classId, level }], defenses: { ...buildOf().defenses, armorId: 'none' }, ...more });

describe('Innate Sorcery', () => {
  it('runs for ten rounds of the fight’s clock', () => {
    const ctx = at('sorcerer', 3);
    let play = startInnate(ctx, emptyPlay());
    for (let round = 0; round < 9; round += 1) play = tickConditions(play);
    expect(innateNote(ctx, play)).toMatch(/DC \d+, with advantage to hit\. 1 round left/);
    play = tickConditions(play);
    expect(innateSorcery(ctx, play)).toEqual({ rounds: 0, cost: 'use' });
    expect(innateNote(ctx, play)).toBeNull();
  });

  it('does not outlast a rest, or being ended', () => {
    const play = startInnate(at('sorcerer', 3), emptyPlay());
    expect(shortRest(play).innateSorcery).toBeUndefined();
    expect(longRest(play, { sorcerer: 3 }).innateSorcery).toBeUndefined();
    expect(endInnate(play).innateSorcery).toBeUndefined();
  });

  it('is not a second one while the first is running', () => {
    const ctx = at('sorcerer', 3);
    const play = startInnate(ctx, emptyPlay());
    expect(startInnate(ctx, play)).toBe(play);
  });

  it('is 2024’s', () => {
    expect(innateSorcery(at('sorcerer', 3, '2014'), emptyPlay())).toBeNull();
  });

  it('leaves the spells of another class alone', () => {
    const ctx = ctxOf({
      ruleset: '2024',
      classes: [{ classId: 'wizard', level: 5 }, { classId: 'sorcerer', level: 1 }],
      baseScores: { str: 8, dex: 10, con: 14, int: 15, wis: 10, cha: 15 },
      spellIds: ['fireball'],
      spellSources: { fireball: 'wizard' },
    });
    const fireball = ctx.spellcasting.chosen.find((s) => s.id === 'fireball')!;
    const dc = (on: boolean) => {
      const { effect } = castingOf(ctx, on ? { ...emptyPlay(), innateSorcery: 5 } : emptyPlay(), fireball, 3)!;
      return effect.kind === 'save' && effect.dc;
    };
    expect(dc(true)).toBe(dc(false));
  });
});

describe('Primal Knowledge', () => {
  const strong = { baseScores: { str: 15, dex: 10, con: 14, int: 8, wis: 8, cha: 8 } };
  const raging = (level: number, ruleset: Ruleset, more = strong) =>
    rollOptionsFor(at('barbarian', level, ruleset, more), { ...emptyPlay(), rage: { rounds: 5 } }).filter((o) => o.id.startsWith('primal:'));

  it('offers its five skills as Strength checks', () => {
    expect(raging(3, '2024').map((o) => o.label.split(' (')[0]).sort()).toEqual([
      'Acrobatics', 'Intimidation', 'Perception', 'Stealth', 'Survival',
    ]);
    expect(raging(2, '2024')).toEqual([]);
    expect(raging(3, '2014')).toEqual([]);
  });

  it('changes the ability and nothing else, and only for the better', () => {
    const ctx = at('barbarian', 3, '2024', strong);
    const stealth = ctx.proficiencies.skills.find((s) => s.skill === 'stealth')!;
    const option = raging(3, '2024').find((o) => o.id === 'primal:stealth');
    expect(option).toMatchObject({ modifier: stealth.modifier - ctx.mods.dex + ctx.mods.str, up: true });
    expect(raging(3, '2024', { baseScores: { ...strong.baseScores, str: 8, dex: 15, wis: 14, cha: 14 } })).toEqual([]);
  });

  it('rolls with Rage’s advantage, which one disadvantage cancels', () => {
    const option = raging(3, '2024')[0];
    const faces = [3, 17];
    let i = 0;
    const roll = performRoll(option, 'normal', () => faces[i++ % 2] / 20 - 0.04);
    expect(roll.total).toBe(17 + (option.kind === 'd20' ? option.modifier : 0));
    expect(raised('disadvantage')).toBe('normal');
    expect(raised('advantage')).toBe('advantage');
  });
});

describe('Tireless', () => {
  it('takes a level of exhaustion off a 2024 Ranger of 10th on a short rest', () => {
    const rested = (level: number, ruleset: Ruleset, exhaustion: number) =>
      shortRest({ ...emptyPlay(), exhaustion }, [], [], easedByShortRest(at('ranger', level, ruleset))).exhaustion;
    expect(rested(10, '2024', 3)).toBe(2);
    expect(rested(10, '2024', 0)).toBe(0);
    expect(rested(9, '2024', 3)).toBe(3);
    expect(rested(10, '2014', 3)).toBe(3);
  });
});
