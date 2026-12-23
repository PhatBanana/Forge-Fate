import { describe, expect, it } from 'vitest';
import { spellById } from '../data/spells2024';
import type { Ruleset } from '../types';
import { averageRoll, damageRolls, describeDamage, describeHealing, landsAs } from './spellEffects';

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
