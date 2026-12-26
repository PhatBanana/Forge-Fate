import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { MonsterCombatant, Square } from './encounter';
import { feetBetween } from './engine/enemyTurn';
import { generateDungeon } from './engine/dungeon';
import { bestBonus, bestCast, castPlanned } from './fightMonsterCast';
import type { CastPlan } from './engine/enemyTurn';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import fixture2014 from './data/srd/srd-2014-monsters.json';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster } from './data/monsters';
import type { Ruleset } from './types';

/** §264: "Run it" and what only slows. */
const books = {
  '2014': (fixture2014 as unknown as { records: Monster[] }).records,
  '2024': (fixture2024 as unknown as { records: Monster[] }).records,
};
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const sight = { dungeon, terrain: {}, elevation: {} };
const field = { sight, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const view = (r: Roster, e: Ruleset) => ({ ...viewOf(r, e), monsterById: (id: string) => books[e].find((m) => m.id === id) });
const table = (e: Ruleset, name: string, at: Square[], change: Partial<MonsterCombatant> = {}): Roster => {
  let enc = addMonster(emptyEncounter(), books[e].find((m) => m.name === name)!, { rng: () => 0.5 });
  for (const id of ['c0', 'c1', 'c2'].slice(0, at.length)) enc = addCharacter(enc, id, { initiative: 5 });
  [{ x: 3, y: 8 }, ...at].forEach((to, i) => { enc = placeCombatant(enc, enc.combatants[i].id, to); });
  enc = nextTurn({ ...enc, combatants: enc.combatants.map((c, i) => ({ ...c, initiative: 30 - i })) }).encounter;
  const combatants = enc.combatants.map((c, i) => (i || c.kind !== 'monster' ? c : { ...c, ...change }));
  return updateEncounter(rosterOf(fighter(), wizard(), fighter()), { ...enc, combatants });
};
const it0 = (r: Roster) => activeEncounter(r).combatants[0] as MonsterCombatant;
const party = (r: Roster) => activeEncounter(r).combatants.filter((c) => c.kind === 'character').map((c) => c.id);
const only = (r: Roster, e: Ruleset, label?: RegExp): CastPlan | null =>
  bestCast(view(r, e), sight, it0(r), party(r), [{ at: it0(r).at!, cost: 0 }], label && ((_, said) => label.test(said)));

const bonus = (r: Roster, e: Ruleset) => bestBonus(view(r, e), sight, it0(r), party(r), { at: it0(r).at!, cost: 0 });

describe('what a stone golem does with its Slow', () => {
  it('5.1: on everybody within ten feet, and nobody further off', () => {
    const r = table('2014', 'Stone Golem', [{ x: 4, y: 8 }, { x: 5, y: 9 }, { x: 8, y: 8 }]);
    const cast = only(r, '2014')!;
    expect(cast).toMatchObject({ label: 'Slow', leaves: ['slowed'], kills: 0 });
    expect([...cast.targetIds].sort()).toEqual(party(r).slice(0, 2).sort());
    expect(cast.dealt).toBeGreaterThan(0);
  });

  it('5.2: casts the spell for its bonus action, on whoever one cube holds, and pays for it', () => {
    const r = table('2024', 'Stone Golem', [{ x: 8, y: 8 }, { x: 10, y: 8 }, { x: 20, y: 8 }]);
    expect(only(r, '2024')).toBeNull();
    const cast = bonus(r, '2024')!;
    expect(cast).toMatchObject({ spellId: 'slow', leaves: ['slowed'], bonus: true });
    expect(cast.recharge).toMatch(/Recharge/i);
    const at = cast.targetIds.map((id) => activeEncounter(r).combatants.find((c) => c.id === id)!.at!);
    expect(at).toHaveLength(2);
    expect(feetBetween(at[0], at[1])).toBeLessThanOrEqual(35);
    const after = castPlanned(view(r, '2024'), r, it0(r).id, cast, field, () => 0.01)!;
    expect(activeEncounter(after).afflictions!.filter((a) => a.oneKind)).toHaveLength(2);
    // Not again until it comes back, nor on the same ones.
    expect(it0(after)).toMatchObject({ bonusActionSpent: true });
    expect(it0(after).actionSpent).toBeFalsy();
    expect(bonus(after, '2024')).toBeNull();
    const back = updateEncounter(after, { ...activeEncounter(after), combatants: activeEncounter(after).combatants.map((c) =>
      (c.id === it0(r).id ? { ...it0(r), at: it0(r).at } : c)) });
    expect(bonus(back, '2024')?.targetIds.some((id) => cast.targetIds.includes(id)) ?? false).toBe(false);
  });
});

describe('a copper dragon', () => {
  it('has a use for its Slowing Breath in both editions', () => {
    for (const e of ['2014', '2024'] as const) {
      const r = table(e, 'Adult Copper Dragon', [{ x: 5, y: 8 }, { x: 6, y: 8 }]);
      const cast = only(r, e, /Slowing/)!;
      expect(cast, e).toMatchObject({ leaves: ['slowed'], kills: 0 });
      expect(cast.targetIds).toHaveLength(2);
      // The acid is worth more to it.
      expect(only(r, e)!.label).toMatch(/Acid/);
    }
  });
});

it('leaves an ice devil’s wall and a pit fiend’s two spells to the DM', () => {
  for (const name of ['Ice Devil', 'Pit Fiend']) {
    const cast = only(table('2024', name, [{ x: 8, y: 8 }]), '2024');
    expect(cast?.spellId ?? '', name).not.toMatch(/wall-of-ice|fireball/);
  }
});
