import { describe, expect, it } from 'vitest';
import { spellById, spellsIn } from '../data/spells2024';
import type { Ruleset } from '../types';
import { castingOf } from '../casting';
import { decodeBuild, encodeBuild } from '../share';
import { emptyPlay } from '../play';
import { optionGroups } from './classOptions';
import { agonizingBonus } from './agonizingBlast';
import { buildOf, ctxOf } from '../test/factories';
import { parseNotation } from './dice';
import { averageRoll, damageRolls, describeDamage, describeHealing, effectOf, landsAs } from './spellEffects';
import type { Cast } from './spellEffects';

const rolls = (id: string, ruleset: Ruleset, slotLevel?: number, characterLevel = 5, castingMod = 4) =>
  damageRolls(spellById(id, ruleset)!, { slotLevel, characterLevel, castingMod })
    .map((roll) => `${roll.dice} ${roll.type}`);

describe('what a casting rolls', () => {
  it('grows a slot spell by the slot and a cantrip by the character', () => {
    expect(rolls('fireball', '2014', 5)).toEqual(['10d6 fire']);
    expect(rolls('fireball', '2014')).toEqual(['8d6 fire']);
    expect(rolls('fire-bolt', '2014', undefined, 11)).toEqual(['3d10 fire']);
  });

  it('carries the flat part, and grows it where the spell does', () => {
    expect(rolls('disintegrate', '2014', 7)).toEqual(['13d6+40 force']);
    // A dart more per level, each worth 1d4+1.
    expect(rolls('magic-missile', '2014', 3)).toEqual(['5d4+5 force']);
  });

  it('adds the casting modifier only to the spells that say so', () => {
    expect(rolls('spiritual-weapon', '2014', 2, 5, 4)).toEqual(['1d8+4 force']);
    expect(rolls('spiritual-weapon', '2014', 2, 5, -1)).toEqual(['1d8-1 force']);
    expect(rolls('guiding-bolt', '2014', 1, 5, 4)).toEqual(['4d6 radiant']);
  });

  it('keeps two damage types apart and grows only the one that grows', () => {
    expect(rolls('ice-storm', '2014', 6)).toEqual(['4d8 bludgeoning', '4d6 cold']);
    expect(rolls('flame-strike', '2024', 6)).toEqual(['6d6 fire', '6d6 radiant']);
  });

  it('knows a spell that lands without a roll, and one that waits', () => {
    const how = (id: string, ruleset: Ruleset) => landsAs(spellById(id, ruleset)!.damage!);
    expect(how('magic-missile', '2014')).toBe('auto');
    expect(how('hex', '2014')).toBe('later');
    expect(how('inflict-wounds', '2014')).toBe('attack');
    expect(how('inflict-wounds', '2024')).toBe('save');
  });

  it('averages the notation it writes', () => {
    expect(averageRoll('10d6+40')).toBe(75);
    expect(averageRoll('1d8-1')).toBe(3.5);
    expect(averageRoll('20')).toBe(20);
  });
});

describe('what a card says', () => {
  it('names every part of the damage', () => {
    expect(describeDamage(spellById('flame-strike', '2014')!)).toBe('4d6 fire + 4d6 radiant');
    expect(describeDamage(spellById('spiritual-weapon', '2024')!)).toBe('1d8 + modifier force');
    expect(describeDamage(spellById('chromatic-orb', '2024')!)).toBe('3d8 of a type that varies');
  });

  it('says how much a healing spell heals, and how many', () => {
    expect(describeHealing(spellById('cure-wounds', '2024')!)).toBe('2d8 + modifier');
    expect(describeHealing(spellById('mass-healing-word', '2014')!)).toBe('1d4 + modifier, up to 6 creatures');
  });
});

describe('a casting the fight can resolve', () => {
  const cast = (id: string, ruleset: Ruleset, over: Partial<Cast> = {}) =>
    effectOf(spellById(id, ruleset)!, { characterLevel: 5, castingMod: 4, toHit: 7, saveDc: 15, ...over });

  it('looses each ray as an attack of its own', () => {
    const rays = cast('scorching-ray', '2014', { slotLevel: 3 });
    expect(rays).toMatchObject({ kind: 'strikes' });
    if (rays?.kind !== 'strikes') return;
    expect(rays.strikes).toHaveLength(4);
    expect(rays.strikes[0]).toMatchObject({
      label: 'Scorching Ray', toHit: 7, spell: true, magical: true,
      damage: [{ dice: '2d6', type: 'fire' }], range: { ranged: { normal: 120, long: 120 } },
    });
  });

  it('puts Agonizing Blast on every beam', () => {
    const blast = spellById('eldritch-blast', '2014')!;
    const build = buildOf({ ruleset: '2014', classOptionIds: ['agonizing-blast'] });
    expect(agonizingBonus(blast, build, 4)).toBe(4);
    expect(agonizingBonus(blast, { ...build, classOptionIds: [] }, 4)).toBe(0);
    expect(agonizingBonus(spellById('fire-bolt', '2014')!, build, 4)).toBe(0);
    const beams = cast('eldritch-blast', '2014', { characterLevel: 11, perRay: 4 });
    expect(beams?.kind === 'strikes' && beams.strikes.map((s) => s.damage[0].dice)).toEqual(['1d10+4', '1d10+4', '1d10+4']);
  });

  it('sends Magic Missile as darts that land', () => {
    expect(cast('magic-missile', '2014', { slotLevel: 2 })).toEqual({
      kind: 'sure', times: 4, rolls: [{ dice: '1d4+1', type: 'force' }],
    });
  });

  it('calls for the save, once, whatever it catches', () => {
    expect(cast('fireball', '2014', { slotLevel: 4 })).toEqual({
      kind: 'save', ability: 'dex', dc: 15, half: true, many: true, rolls: [{ dice: '9d6', type: 'fire' }],
    });
    expect(cast('blight', '2014')).toMatchObject({ many: false });
  });

  it('heals with everything that adds to it', () => {
    expect(cast('cure-wounds', '2024', { slotLevel: 2, healBonus: 4 })).toEqual({ kind: 'heal', dice: '4d8+8', targets: 1 });
    expect(cast('heal', '2014', { slotLevel: 7 })).toEqual({ kind: 'heal', dice: '80', targets: 1 });
    expect(cast('mass-healing-word', '2014')).toMatchObject({ targets: 6 });
  });

  it('has nothing to resolve for a spell that waits, or does no harm', () => {
    for (const id of ['hex', 'spirit-guardians', 'prismatic-spray', 'bless', 'shield']) {
      expect(cast(id, '2014'), id).toBeNull();
    }
  });

  it('writes dice the fight can read, for every spell in both editions', () => {
    for (const ruleset of ['2014', '2024'] as const) {
      for (const spell of spellsIn(ruleset)) {
        for (const slotLevel of [spell.level, 9]) {
          const effect = effectOf(spell, { slotLevel, characterLevel: 17, castingMod: 5, toHit: 11, saveDc: 19 });
          if (!effect) continue;
          const dice =
            effect.kind === 'heal' ? [effect.dice]
              : effect.kind === 'strikes' ? effect.strikes.flatMap((s) => s.damage.map((d) => d.dice))
                : effect.rolls.map((r) => r.dice);
          for (const d of dice) expect(parseNotation(d), `${ruleset} ${spell.name}: ${d}`).not.toBeNull();
          if (effect.kind === 'strikes') expect(Number.isInteger(effect.strikes.length), spell.name).toBe(true);
        }
      }
    }
  });
});

describe('2024 Agonizing Blast', () => {
  it('stores distinct cantrips through a share link and counts each against the slot budget', () => {
    const ctx = ctxOf({
      ruleset: '2024', classes: [{ classId: 'warlock', level: 5 }],
      spellIds: ['eldritch-blast', 'poison-spray'],
      classOptionIds: ['agonizing-blast'],
      agonizingBlastIds: ['poison-spray', 'eldritch-blast', 'poison-spray', 'mage-hand'],
      weapons: { magicBonus: {} },
      baseScores: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
    });
    const loaded = decodeBuild(encodeBuild(ctx.build)).build!;
    expect(loaded.agonizingBlastIds).toEqual(['poison-spray', 'eldritch-blast']);
    const chosen = ctxOf(loaded);
    const group = optionGroups(chosen).find((g) => g.kind === 'invocation')!;
    expect(group.open).toBe(group.slots - 2);
    const poison = spellById('poison-spray', '2024')!;
    expect(agonizingBonus(poison, chosen.build, 3, chosen.spellcasting.sources)).toBe(3);
    expect(agonizingBonus(poison, { ...chosen.build, agonizingBlastIds: undefined }, 3)).toBe(0);
    const cast = castingOf(chosen, emptyPlay(), poison, 0)?.effect;
    expect(JSON.stringify(cast)).toMatch(/2d12\+3/);

    const poisonOnly = { ...loaded, spellIds: ['poison-spray'], agonizingBlastIds: ['poison-spray'] };
    expect(ctxOf(poisonOnly).dpr.sustained).toBeGreaterThan(ctxOf({ ...poisonOnly, agonizingBlastIds: [] }).dpr.sustained);
  });
});
