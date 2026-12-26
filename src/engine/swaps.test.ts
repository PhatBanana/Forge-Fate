import { describe, expect, it } from 'vitest';
import { swapsOf } from './swaps';
import { fixtureMonster } from '../test/fight';
import fixture2024 from '../data/srd/srd-2024-monsters.json';
import type { Monster } from '../data/monsters';

/** §246: the half of a Multiattack that is not attacks. */
const blocks = (fixture2024 as unknown as { records: Monster[] }).records;
const of = (id: string) => swapsOf(blocks.find((m) => m.id === `2024:${id}`)!);

describe('what a Multiattack lets it use', () => {
  it('in place of an attack, and only the spell it names', () => {
    expect(of('adult-red-dragon')).toEqual([{ drop: 1, uses: [{ ability: 'Spellcasting', spell: 'Scorching Ray' }] }]);
    expect(of('adult-brass-dragon')[0].uses).toHaveLength(2);
    expect(of('gladiator')).toEqual([{ drop: 1, uses: [{ ability: 'Shield Bash' }] }]);
    // "It can replace two attacks with a use of Sleep Breath."
    expect(of('young-brass-dragon')).toMatchObject([{ drop: 2 }]);
  });

  it('in place of the one it names', () => {
    expect(of('chimera')).toEqual([{ drop: 1, from: ['Claw'], uses: [{ ability: 'Fire Breath' }] }]);
    expect(swapsOf(fixtureMonster('chimera'))).toEqual([{ drop: 1, from: ['Bite', 'Horns'], uses: [{ ability: 'Fire Breath' }] }]);
  });

  it('on top of them', () => {
    expect(of('behir')).toEqual([{ drop: 0, uses: [{ ability: 'Constrict' }] }]);
    expect(of('kraken')[0]).toMatchObject({ drop: 0 });
    // §252: said before the attacks.
    for (const id of ['adult-red-dragon', 'tarrasque']) {
      expect(swapsOf(fixtureMonster(id)), id).toEqual([{ drop: 0, uses: [{ ability: 'Frightful Presence' }] }]);
    }
    expect(swapsOf(fixtureMonster('mummy'))).toEqual([{ drop: 0, uses: [{ ability: 'Dreadful Glare' }] }]);
    expect(swapsOf(fixtureMonster('nalfeshnee'))[0].uses[0].ability).toMatch(/^Horror Nimbus/);
    expect(of('kraken')[0].uses.map((u) => u.ability)).toEqual(['Fling', 'Lightning Strike', 'Swallow']);
    expect(of('glabrezu')[0].uses).toEqual([{ ability: 'Pummel' }, { ability: 'Spellcasting' }]);
    expect(of('erinyes')[0].uses).toEqual([{ ability: 'Entangling Rope (Requires Magic Rope)' }]);
  });

  it('nothing, for one with attacks and no more', () => {
    expect(of('water-elemental')).toEqual([]);
    expect(of('giant-spider')).toEqual([]);
    expect(swapsOf(fixtureMonster('barbed-devil'))).toEqual([]);
  });
});
