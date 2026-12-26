import { describe, expect, it } from 'vitest';
import { castingOf, mayCast, payForCast, plannable, spellsFor, waysToPay } from './casting';
import { BORN_SPELLS } from './data/bornSpells';
import { spellById } from './data/spells2024';
import { deriveBuild } from './engine/character';
import { emptyPlay, longRest, recordSpellCast } from './play';
import type { PlayState } from './play';
import { resourcesOf } from './sheet';
import { buildOf } from './test/factories';
import type { Build, Ruleset } from './types';

/** §247: a spell cast without a slot. */
const scores = { str: 10, dex: 12, con: 12, int: 16, wis: 10, cha: 14 };
const who = (over: Partial<Build>) => deriveBuild(buildOf({ baseScores: scores, spellIds: [], ...over }));
const fighter = (raceId: string, ruleset: Ruleset, level = 5) => who({ raceId, ruleset, classes: [{ classId: 'fighter', level }] });
const spell = (id: string, ruleset: Ruleset) => spellById(id, ruleset)!;
const names = (ctx: ReturnType<typeof who>, slot: 'action' | 'bonus' | 'reaction' = 'action') => spellsFor(ctx, slot).map((s) => s.id);

describe('born spells', () => {
  it('names only spells and races there are', () => {
    for (const [race, { spells }] of Object.entries(BORN_SPELLS)) {
      const ruleset = race.endsWith('2024') ? '2024' : '2014';
      expect(deriveBuild(buildOf({ raceId: race, ruleset })).build.raceId).toBe(race);
      for (const { id } of spells) expect(spell(id, ruleset), `${race} ${id}`).toBeTruthy();
    }
  });

  it('a 2014 tiefling fighter has theirs at the levels it says, off Charisma', () => {
    const ctx = fighter('tiefling', '2014');
    expect(names(fighter('tiefling', '2014', 2), 'reaction')).toEqual([]);
    expect(names(ctx, 'reaction')).toEqual(['hellish-rebuke']);
    expect(names(ctx)).toEqual(['thaumaturgy', 'darkness']);
    const rebuke = spell('hellish-rebuke', '2014');
    const fresh = emptyPlay();
    expect(waysToPay(ctx, fresh, rebuke)).toEqual([{ kind: 'free', level: 2 }]);
    // As a 2nd-level spell, so 3d10, against 8, 3 and a Charisma of 14 and its race's 2.
    expect(castingOf(ctx, fresh, rebuke, 2)!.effect).toMatchObject({ kind: 'save', dc: 8 + 3 + ctx.mods.cha, rolls: [{ dice: '3d10' }] });
    const { play, log } = payForCast(ctx, fresh, rebuke, { kind: 'free', level: 2 });
    expect(log).toMatch(/level 2, without a slot/);
    expect(play.turn.reaction).toBe(true);
    expect(play.slotsSpent.every((n) => !n)).toBe(true);
    expect(waysToPay(ctx, play, rebuke)).toEqual([]);
    expect(waysToPay(ctx, longRest(play, {}), rebuke)).toHaveLength(1);
  });

  it('can be planned for a later turn, once each', () => {
    expect(plannable(fighter('tiefling', '2014')).map((s) => s.id)).toEqual(['thaumaturgy', 'hellish-rebuke', 'darkness']);
    const lock = who({ raceId: 'tiefling', ruleset: '2014', classes: [{ classId: 'warlock', level: 5 }], spellIds: ['hellish-rebuke'] });
    expect(plannable(lock).filter((s) => s.id === 'hellish-rebuke')).toHaveLength(1);
  });

  it('5.1 keeps it from the slots of a class that does not know it, and 5.2 does not', () => {
    const wizard = (raceId: string, ruleset: Ruleset) => who({ raceId, ruleset, classes: [{ classId: 'wizard', level: 5 }] });
    expect(waysToPay(wizard('tiefling', '2014'), emptyPlay(), spell('hellish-rebuke', '2014')).map((w) => w.kind)).toEqual(['free']);
    const infernal = wizard('tiefling-infernal-2024', '2024');
    expect(waysToPay(infernal, emptyPlay(), spell('hellish-rebuke', '2024')))
      .toEqual([{ kind: 'free', level: 1 }, ...[1, 2, 3].map((level) => ({ kind: 'slot', level }))]);
    // Their best of the three, which is Intelligence here.
    expect(castingOf(infernal, emptyPlay(), spell('fire-bolt', '2024'), 0)!.effect)
      .toMatchObject({ kind: 'strikes', strikes: [{ toHit: 3 + infernal.mods.int }] });
  });

  it('is on the sheet, and not twice for one a class knows too', () => {
    const lock = who({ raceId: 'tiefling', ruleset: '2014', classes: [{ classId: 'warlock', level: 5 }], spellIds: ['hellish-rebuke'] });
    expect(names(lock, 'reaction')).toEqual(['hellish-rebuke']);
    expect(waysToPay(lock, emptyPlay(), spell('hellish-rebuke', '2014'))).toEqual([{ kind: 'free', level: 2 }, { kind: 'pact', level: 3 }]);
    expect(resourcesOf(lock).filter((r) => r.key.startsWith('race:')).map((r) => [r.resource.name, r.max])).toEqual([['Hellish Rebuke', 1], ['Darkness', 1]]);
    expect(resourcesOf(fighter('gnome-forest-2024', '2024')).find((r) => r.key === 'race:speak-with-animals')?.max).toBe(3);
    expect(resourcesOf(fighter('human', '2014')).some((r) => r.key.startsWith('race:'))).toBe(false);
  });
});

describe('a class that casts one for nothing', () => {
  it("Favored Enemy pays for Hunter's Mark, and is no slot spent this turn", () => {
    const ctx = who({ raceId: 'human-2024', ruleset: '2024', classes: [{ classId: 'ranger', level: 5 }] });
    const mark = spell('hunters-mark', '2024');
    const fresh = emptyPlay();
    expect(waysToPay(ctx, fresh, mark)[0]).toEqual({ kind: 'free', level: 1 });
    const { play } = payForCast(ctx, fresh, mark, { kind: 'free', level: 1 });
    expect(play.resourcesSpent).toEqual({ 'ranger:favored-enemy': 1 });
    expect(play.turn.slotCast).toBeFalsy();
    // And a slot already gone this turn leaves only that.
    const spent: PlayState = recordSpellCast(fresh, 'action', true);
    expect(mayCast(ctx, spent, mark)).toBe(true);
    expect(waysToPay(ctx, spent, mark)).toEqual([{ kind: 'free', level: 1 }]);
    const out = { ...spent, resourcesSpent: { 'ranger:favored-enemy': 3 } };
    expect(mayCast(ctx, out, mark)).toBe(false);
  });

  it("Natural Recovery pays for one of today's Circle spells, from 6th level", () => {
    const land = (level: number) => who({ raceId: 'human-2024', ruleset: '2024', classes: [{ classId: 'druid', level, subclassId: 'land' }], spellIds: ['cure-wounds'] });
    const arid = { ...emptyPlay(), landCircle: 'arid' as const };
    const fireball = spell('fireball', '2024');
    const free = (level: number, id = 'fireball', play: PlayState = arid) => waysToPay(land(level), play, spell(id, '2024')).filter((w) => w.kind === 'free');
    expect(free(6)).toEqual([{ kind: 'free', level: 3 }]);
    expect(free(5)).toEqual([]);
    expect(free(6, 'cure-wounds')).toEqual([]);
    expect(free(6, 'fireball', { ...arid, landCircle: 'polar' })).toEqual([]);
    expect(payForCast(land(6), arid, fireball, { kind: 'free', level: 3 }).play.resourcesSpent).toEqual({ 'druid:natural-recovery-spell': 1 });
  });
});
