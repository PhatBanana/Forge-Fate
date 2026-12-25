import { describe, expect, it } from 'vitest';
import type { Attack } from './attacks';
import { isFar, isShot, spellAim, weaponAim } from './aim';
import type { Strike } from './strikes';
import { ctxOf } from '../test/factories';
import type { Build } from '../types';

const line = (id: string, melee: boolean) => ({ weapon: { id, melee } }) as Attack;
const bow = line('longbow', false);
const crossbow = line('light-crossbow', false);
const sword = line('longsword', true);
const champion = (level: number) => ctxOf({ classes: [{ classId: 'fighter', level, subclassId: 'champion' }] });

describe('§233: what a build is spared', () => {
  const made = (feat: string, ruleset: Build['ruleset']) => {
    const ctx = ctxOf({ ruleset });
    return { ...ctx, featIds: new Set([feat]) };
  };

  it('a Champion crits on 19, and on 18 from fifteenth level', () => {
    expect(weaponAim(champion(2), sword).critOn).toBeUndefined();
    expect(weaponAim(champion(3), sword).critOn).toBe(19);
    expect(weaponAim(champion(15), sword).critOn).toBe(18);
  });

  it('a Sharpshooter minds neither range nor cover, and in 2024 not a crowd', () => {
    expect(weaponAim(made('sharpshooter', '2014'), bow)).toEqual({ farOk: true, pastCover: true });
    expect(weaponAim(made('sharpshooter', '2024'), bow)).toEqual({ farOk: true, pastCover: true, closeOk: true });
    expect(weaponAim(made('sharpshooter', '2024'), sword)).toEqual({});
  });

  it('a Crossbow Expert is spared the crowd with anything in 2014 and with crossbows in 2024', () => {
    expect(weaponAim(made('crossbow-expert', '2014'), bow)).toEqual({ closeOk: true });
    expect(weaponAim(made('crossbow-expert', '2024'), bow)).toEqual({});
    expect(weaponAim(made('crossbow-expert', '2024'), crossbow)).toEqual({ closeOk: true });
    expect(spellAim(made('crossbow-expert', '2014'))).toEqual({ closeOk: true });
    expect(spellAim(made('crossbow-expert', '2024'))).toEqual({});
  });

  it('Spell Sniper sees past cover, and past a crowd in 2024', () => {
    expect(spellAim(made('spell-sniper', '2014'))).toEqual({ pastCover: true });
    expect(spellAim(made('spell-sniper', '2024'))).toEqual({ pastCover: true, closeOk: true });
  });
});

describe('§233: what is a shot, and what is a long one', () => {
  const strike = (range: Strike['range'], over: Partial<Strike> = {}): Strike => ({ label: 'x', toHit: 0, damage: [], range, ...over });
  const longbow = { ranged: { normal: 150, long: 600 } };
  const javelin = { reach: 5, ranged: { normal: 30, long: 120 } };

  it('a javelin is a stab at arm’s length and a throw past it', () => {
    expect(isShot(strike(javelin), 5)).toBe(false);
    expect(isShot(strike(javelin), 10)).toBe(true);
    expect(isShot(strike(longbow), 5)).toBe(true);
    expect(isShot(strike({ reach: 10 }), 10)).toBe(false);
  });

  it('is long past the first number, unless a feat says otherwise', () => {
    expect(isFar(strike(longbow), 150)).toBe(false);
    expect(isFar(strike(longbow), 155)).toBe(true);
    expect(isFar(strike(longbow, { farOk: true }), 155)).toBe(false);
    expect(isFar(strike({ ranged: { normal: 120, long: 120 } }), 200)).toBe(false);
  });
});
