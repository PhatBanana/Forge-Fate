import { describe, expect, it } from 'vitest';
import type { Monster, MonsterAbility } from '../data/monsters';
import { parseNotation } from './dice';
import { breathsOf, saveAttackOf } from './saveAttack';
import m2014 from '../data/srd/srd-2014-monsters.json';
import m2024 from '../data/srd/srd-2024-monsters.json';

const all = [m2014, m2024].flatMap((f) => (f as unknown as { records: Monster[] }).records);
const named = (monster: string, ability: string, from = all): MonsterAbility => {
  const m = from.find((x) => x.name === monster && x.actions.some((a) => a.name === ability))!;
  return m.actions.find((a) => a.name === ability)!;
};
const old = (m2014 as unknown as { records: Monster[] }).records;
const now = (m2024 as unknown as { records: Monster[] }).records;

describe('a save attack read off the stat block', () => {
  it('reads the cone, the line and the burst each edition writes', () => {
    expect(saveAttackOf(named('Adult Red Dragon', 'Fire Breath', old))).toMatchObject({
      effect: { ability: 'dex', dc: 21, half: true, many: true, rolls: [{ dice: '18d6', type: 'fire' }] },
      area: { shape: 'cone', feet: 60, self: true },
    });
    expect(saveAttackOf(named('Adult Red Dragon', 'Fire Breath', now))?.area).toEqual({ shape: 'cone', feet: 60, self: true });
    expect(saveAttackOf(named('Adult Black Dragon', 'Acid Breath', old))?.area).toMatchObject({ shape: 'line', feet: 60 });
    expect(saveAttackOf(named('Young Bronze Dragon', 'Lightning Breath', now))?.area).toMatchObject({ shape: 'line', feet: 60 });
    expect(saveAttackOf(named('Ankheg', 'Acid Spray', old))?.area).toMatchObject({ shape: 'line', feet: 30 });
    expect(saveAttackOf(named('Storm Giant', 'Lightning Strike', old))?.area).toEqual({ shape: 'sphere', feet: 10, self: false });
  });

  it('takes one creature as one creature', () => {
    const bash = saveAttackOf(named('Gladiator', 'Shield Bash', now))!;
    expect(bash.effect.many).toBe(false);
    expect(bash.area).toBeUndefined();
  });

  it('refuses damage that comes later, or only to some', () => {
    for (const [monster, ability] of [
      ['Sea Hag', 'Death Glare'], ['Solar', 'Slaying Bow'],
    ]) {
      const found = now.find((m) => m.name === monster)!;
      const from = [...found.actions, ...(found.bonusActions ?? []), ...(found.legendary ?? [])];
      expect(saveAttackOf(from.find((a) => a.name === ability)!), ability).toBeNull();
    }
    // §239: being swallowed is what lands. What the stomach does comes round.
    const maw = now.find((m) => m.name === 'Behir')!.bonusActions!.find((a) => a.name === 'Swallow')!;
    expect(saveAttackOf(maw)?.effect).toMatchObject({ rolls: [], inflicts: { within: { spit: { at: 30, dc: 14 } } } });
    // §200: spores poison at once. What the poison deals later is still not rolled.
    expect(saveAttackOf(named('Vrock', 'Spores', now))?.effect).toMatchObject({
      rolls: [],
      inflicts: { conditions: ['poisoned'] },
    });
  });

  it('finds the ground under every cone, line, sphere and emanation in the bestiary', () => {
    const missed: string[] = [];
    for (const m of all) {
      for (const a of [...m.actions, ...(m.bonusActions ?? []), ...(m.legendary ?? [])]) {
        const read = saveAttackOf(a);
        if (!read) continue;
        for (const roll of read.effect.rolls) expect(parseNotation(roll.dice), `${m.name} ${a.name}`).not.toBeNull();
        if (/\b(cone|line|sphere|emanation|radius|cube)\b/i.test(a.desc) && read.effect.many && !read.area && m.name !== 'Gelatinous Cube') {
          missed.push(`${m.name}: ${a.name} - ${a.desc.slice(0, 160)}`);
        }
      }
    }
    expect(missed).toEqual([]);
  });

  it('§207: takes 5.1’s "Breath Weapons" as the two they are', () => {
    const [fire, sleep] = breathsOf(named('Adult Brass Dragon', 'Breath Weapons', old));
    expect(fire).toMatchObject({ name: 'Fire Breath', usage: 'Recharge 5-6', save: { ability: 'dex', dc: 18 }, damage: [{ dice: '13d6', type: 'fire' }] });
    expect(saveAttackOf(fire)).toMatchObject({ area: { shape: 'line', feet: 60, self: true }, effect: { half: true, many: true } });
    expect(sleep).toMatchObject({ name: 'Sleep Breath', save: { ability: 'con' } });
    expect(sleep.damage).toBeUndefined();
    const metal = old.filter((m) => m.actions.some((a) => a.name === 'Breath Weapons'));
    expect(metal).toHaveLength(20);
    for (const m of metal) {
      const both = breathsOf(m.actions.find((a) => a.name === 'Breath Weapons')!);
      expect(both, m.id).toHaveLength(2);
      const first = saveAttackOf(both[0]);
      expect(first?.area, m.id).toBeTruthy();
      expect(parseNotation(first!.effect.rolls[0].dice), m.id).toBeTruthy();
    }
    const bite = named('Adult Brass Dragon', 'Bite', old);
    expect(breathsOf(bite)).toEqual([bite]);
  });

  it('§238: finds the save in 5.1’s Draining Kiss, and the maximum it takes in both', () => {
    const [kiss] = breathsOf(named('Succubus/Incubus', 'Draining Kiss', old));
    expect(saveAttackOf(kiss)?.effect).toMatchObject({ ability: 'con', dc: 15, half: true, many: false, drains: { always: true } });
    expect(saveAttackOf(kiss)?.effect.inflicts).toBeUndefined();
    const newer = saveAttackOf(named('Succubus', 'Draining Kiss', now));
    expect(newer?.effect).toMatchObject({ half: true, drains: { always: true } });
  });
});
