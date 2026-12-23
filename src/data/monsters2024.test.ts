import { describe, expect, it } from 'vitest';
import older from './srd/srd-2014-monsters.json';
import newer from './srd/srd-2024-monsters.json';
import { CONDITIONS } from './conditions';
import { creatureOf, initiativeMod, loadMonsters, parseUsage, PREFIX_2024 } from './monsters';
import type { Monster } from './monsters';
import { hydrateMonster, proficiencyForCr, xpForCr } from '../bestiary';
import { beastArtOf } from '../engine/beasts';
import { parseNotation } from '../engine/dice';
import { monsterDamagePerRound } from '../engine/forecast';
import { rangeOf, routineOptions, routinesFor } from '../engine/strikes';

/**
 * The 2024 bestiary (§164).
 *
 * `monsters.test.ts` asks whether the app can read the 5.1 fixture; this asks
 * the same of 5.2, and then checks the three places where the source could not
 * be taken as it stood: conditional damage, a Multiattack that is a choice, and
 * ids both editions share.
 */

const monsters = (newer as unknown as { records: Monster[] }).records;
const monsters2014 = (older as unknown as { records: Monster[] }).records;
const byId = (id: string) => monsters.find((m) => m.id === `2024:${id}`)!;
const action = (id: string, name: string) => byId(id).actions.find((a) => a.name === name)!;

const everyAbility = monsters.flatMap((m) =>
  [m.traits, m.actions, m.bonusActions ?? [], m.reactions, m.legendary]
    .flat()
    .map((a) => [m, a] as const),
);

describe('what the fixture carries', () => {
  it('has the whole SRD 5.2 bestiary, with ids no 2014 monster shares', () => {
    expect(monsters).toHaveLength(341);
    expect(new Set([...monsters, ...monsters2014].map((m) => m.id)).size).toBe(341 + 334);
    expect(monsters.every((m) => m.id.startsWith(PREFIX_2024))).toBe(true);
  });

  it('agrees with the XP and proficiency tables', () => {
    for (const m of monsters) {
      if (m.cr > 0) expect(m.xp, m.id).toBe(xpForCr(m.cr));
      expect(m.proficiencyBonus, m.id).toBe(proficiencyForCr(m.cr));
    }
  });

  it('uses a size the rules can compare, and prints the one on the page', () => {
    const sizes = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];
    expect(monsters.filter((m) => !sizes.includes(m.size))).toEqual([]);
    expect(byId('bandit')).toMatchObject({ size: 'Medium', sizeNote: 'Medium or Small' });
  });

  it('names only conditions this app knows', () => {
    const known = new Set([...CONDITIONS.map((c) => c.id), 'exhaustion']);
    expect(monsters.flatMap((m) => m.conditionImmunities).filter((id) => !known.has(id))).toEqual([]);
  });
});

describe('what the engine has to read', () => {
  it('parses every damage expression and hit point roll', () => {
    expect(
      everyAbility.flatMap(([, a]) => a.damage ?? []).filter((d) => !parseNotation(d.dice)),
    ).toEqual([]);
    expect(monsters.filter((m) => !m.hpRoll || !parseNotation(m.hpRoll))).toEqual([]);
  });

  it('finds a reach or a range on every attack', () => {
    const lost = everyAbility.filter(([, a]) => a.toHit !== undefined && !rangeOf(a.desc));
    expect(lost.map(([m, a]) => `${m.id} ${a.name}`)).toEqual([]);
  });

  it('reads how often everything can be used', () => {
    const lost = everyAbility.filter(([, a]) => a.usage && !parseUsage(a.usage));
    expect(lost.map(([m, a]) => `${m.id} ${a.usage}`)).toEqual([]);
    expect(action('adult-red-dragon', 'Fire Breath').usage).toBe('Recharge 5-6');
  });

  it('adds the proficiency 2024 puts on initiative', () => {
    expect(initiativeMod(byId('aboleth'))).toBe(7); // Dexterity 9, and expert
    expect(initiativeMod(byId('goblin-warrior'))).toBe(2); // Dexterity alone
  });

  it('spells out what a Spellcasting action casts', () => {
    expect(action('adult-red-dragon', 'Spellcasting').desc).toMatch(/1\/Day each: Fireball\./);
  });
});

describe('damage that is always dealt', () => {
  it('leaves out what depends on advantage, a charge or a wound', () => {
    expect(action('goblin-warrior', 'Scimitar').damage).toEqual([{ dice: '1d6+2', type: 'slashing' }]);
    expect(action('chimera', 'Bite').damage).toEqual([{ dice: '2d6+4', type: 'piercing' }]);
    expect(action('warhorse', 'Hooves').damage).toEqual([{ dice: '2d4+4', type: 'bludgeoning' }]);
  });

  it('keeps what is joined by a plain plus', () => {
    expect(action('adult-red-dragon', 'Rend').damage).toEqual([
      { dice: '1d10+8', type: 'slashing' },
      { dice: '2d4', type: 'fire' },
    ]);
    // The either-or in the middle goes; the acid after it stays.
    expect(action('mimic', 'Bite').damage).toEqual([
      { dice: '1d8+3', type: 'piercing' },
      { dice: '1d8', type: 'acid' },
    ]);
  });

  it('finds the flat point the source leaves out', () => {
    expect(action('rat', 'Bite').damage).toEqual([{ dice: '1', type: 'piercing' }]);
  });
});

describe('a Multiattack that is a choice', () => {
  const rounds = (id: string) => routinesFor(byId(id)).map((r) => r.map((s) => s.label).join());

  it('offers each whole round', () => {
    expect(rounds('scout')).toEqual(['Shortsword,Shortsword', 'Longbow,Longbow']);
    expect(rounds('dragon-turtle')).toEqual(['Bite,Bite,Bite', 'Bite,Bite,Tail']);
    expect(routineOptions(byId('scout'))).toHaveLength(2);
  });

  it('fills a replaceable attack with the ordinary one', () => {
    expect(rounds('adult-red-dragon')).toEqual(['Rend,Rend,Rend']);
    expect(monsterDamagePerRound(byId('adult-red-dragon'), 15)).toBeGreaterThan(40);
  });

  it('does not offer a round that has a condition on it', () => {
    expect(rounds('clay-golem')).toEqual(['Slam,Slam']); // a third only after Hasten
  });

  it('resolves every part to an action, a bonus action or a reaction', () => {
    const lost = monsters.flatMap((m) => {
      const names = [m.actions, m.bonusActions ?? [], m.reactions].flat().map((a) => a.name);
      return m.actions
        .flatMap((a) => [a.multiattack ?? [], ...(a.multiattackOr ?? [])].flat())
        // The prefix, for "Entangling Rope (Requires Magic Rope)".
        .filter((p) => !names.some((name) => name.startsWith(p.name)))
        .map((p) => `${m.id} ${p.name}`);
    });
    expect(lost).toEqual([]);
  });
});

describe('living beside the 2014 bestiary', () => {
  it('loads both, each under its own edition', async () => {
    const all = await loadMonsters();
    expect(all['2014']).toHaveLength(334);
    expect(all['2024']).toHaveLength(341);
  });

  it('draws the same creature the same way in either edition', () => {
    for (const id of ['adult-red-dragon', 'couatl', 'wyvern', 'chuul']) {
      const old = monsters2014.find((m) => m.id === id)!;
      expect(beastArtOf({ ...old, id: `2024:${id}` }), id).toEqual(beastArtOf(old));
      expect(creatureOf(`2024:${id}`)).toBe(id);
    }
  });

  it('survives being saved as a monster of your own', () => {
    for (const m of monsters) expect(hydrateMonster(JSON.parse(JSON.stringify(m)))).toEqual(m);
  });
});
