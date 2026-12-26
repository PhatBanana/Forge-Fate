import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, currentCombatant, emptyEncounter, placeCombatant, setInitiative, sortCombatants } from './encounter';
import type { MonsterCombatant, Square } from './encounter';
import type { Monster } from './data/monsters';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { generateDungeon } from './engine/dungeon';
import { sizeOf } from './fightFacts';
import { canSplit, sayIfSplit, splitMonster } from './fightSplit';
import { arrive } from './fightSpells';
import { strikesInto } from './fightStrike';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { fixtureMonster, viewOf } from './test/fight';
import { buildOf, rosterOf } from './test/factories';

/** §263. Puddings and jellies coming apart. */
const of2024 = new Map((fixture2024 as unknown as { records: Monster[] }).records.map((m) => [m.id, m]));
const blocks = [...['black-pudding', 'ochre-jelly'].map(fixtureMonster), ...['2024:black-pudding', '2024:ochre-jelly'].map((id) => of2024.get(id)!)];
const see = (r: Roster) => ({ ...viewOf(r), monsterById: (id: string) => of2024.get(id) ?? fixtureMonster(id) });
const table = (monster: Monster, over: Partial<MonsterCombatant> = {}): Roster => {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 5 });
  enc = addMonster(enc, monster, { rng: () => 0.5 });
  enc = placeCombatant(placeCombatant(enc, enc.combatants[0].id, { x: 3, y: 3 }), enc.combatants[1].id, { x: 4, y: 3 });
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, ...over } : c)) };
  return updateEncounter(rosterOf(buildOf()), enc);
};
const beasts = (r: Roster) => activeEncounter(r).combatants.filter((c): c is MonsterCombatant => c.kind === 'monster');
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text);
const split = (r: Roster, open: (at: Square) => boolean = () => true) => splitMonster(see(r), r, beasts(r)[0].id, open, () => 0.99);

describe('splitting in two', () => {
  it.each(blocks.map((b) => [b.id, b] as const))('%s: half of what is left each, and a size smaller', (_id, block) => {
    const r = table(block, { hp: 41, initiative: 12, conditions: ['prone'] });
    const [one, two] = beasts(split(r));
    expect([one.hp, two.hp, one.maxHp, two.maxHp]).toEqual([20, 20, 20, 20]);
    expect([one, two].map((c) => sizeOf(see(r), c))).toEqual(['Medium', 'Medium']);
    expect([one.id, one.at]).toEqual([beasts(r)[0].id, { x: 4, y: 3 }]);
    expect([two.initiative, two.tieBreak]).toEqual([one.initiative, one.tieBreak]);
    expect(two.at).toEqual({ x: 5, y: 3 });
    expect(two.conditions).toEqual([]);
    expect(one.label).not.toBe(two.label);
    expect(log(split(r))[0]).toMatch(/splits into .* A and .* B: Medium, 20 hit points each/);
  });
  it('goes on until it is Small or has under 10 hit points', () => {
    const r = table(blocks[0], { hp: 85 });
    const twice = split(split(r));
    expect(beasts(twice).map((c) => [c.size, c.hp])).toEqual([['Small', 21], ['Medium', 42], ['Small', 21]]);
    expect(split(twice)).toBe(twice);
    const thin = table(blocks[0], { hp: 9 });
    expect(split(thin)).toBe(thin);
    expect(canSplit(see(r), activeEncounter(r).combatants[0])).toBe(false);
    const ogre = table(fixtureMonster('ogre'));
    expect(split(ogre)).toBe(ogre);
  });
  it('never puts the second one in a wall or on somebody', () => {
    const r = table(blocks[0]);
    expect(beasts(split(r, (at) => at.x < 5))[1].at).toEqual({ x: 4, y: 4 });
    expect(beasts(split(r, () => false))[1].at).toBeUndefined();
  });
});

describe('the reminder', () => {
  const dungeon = generateDungeon('x', { rooms: 0, width: 16, height: 8 });
  const hit = (r: Roster, type: string, times = 1) => strikesInto(see(r), {
    sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright', houseRules: DEFAULT_HOUSE_RULES,
  }, r, { name: 'Hero', id: activeEncounter(r).combatants[0].id },
  Array.from({ length: times }, () => ({ label: 'Sword', toHit: 20, damage: [{ dice: '1d6', type }], range: { reach: 5 } })), beasts(r)[0], undefined, () => 0.6);
  const told = (r: Roster) => log(r).filter((l) => /can split/.test(l)).length;
  it('comes with a blade that does it no harm, once', () => {
    const r = table(blocks[0]);
    const out = hit(r, 'slashing', 3);
    expect(beasts(out)[0].hp).toBe(85);
    expect(told(out)).toBe(1);
    expect(told(hit(out, 'slashing'))).toBe(1);
    expect(told(hit(r, 'Lightning'))).toBe(1);
  });
  it('and with a spell', () => {
    const zap = (r: Roster, type: string) => arrive(see(r), r, {
      by: { id: activeEncounter(r).combatants[0].id, name: 'Hero' }, label: 'Bolt', spell: true,
      effect: { kind: 'save', ability: 'dex', dc: 30, half: true, many: true, rolls: [{ dice: '8d6', type }] },
    }, [beasts(r)[0].id], () => 0.5);
    expect(told(zap(table(blocks[0]), 'lightning'))).toBe(1);
    expect(told(zap(table(blocks[0]), 'fire'))).toBe(0);
  });
  it('and not with a mace, or once it is too small', () => {
    expect(told(hit(table(blocks[0]), 'bludgeoning'))).toBe(0);
    expect(told(hit(table(blocks[0], { size: 'Small' }), 'slashing'))).toBe(0);
    expect(told(hit(table(fixtureMonster('ogre')), 'slashing'))).toBe(0);
  });
  it('and in 2024 when it is bloodied by anything', () => {
    const say = (block: Monster, before: number, hp: number) => { const r = table(block, { hp }); return told(sayIfSplit(see(r), r, beasts(r)[0].id, ['fire'], before)); };
    expect(say(blocks[2], 35, 34)).toBe(1);
    expect(say(blocks[2], 34, 30)).toBe(0);
    expect(say(blocks[0], 50, 42)).toBe(0);
  });
});

describe('somebody new in the order', () => {
  const running = () => {
    let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 15 });
    enc = setInitiative(addMonster(enc, fixtureMonster('ogre'), { rng: () => 0.5 }), 'm1', 5);
    return { ...enc, round: 2, turnIndex: 1 };
  };
  it('does not hand the turn back', () => {
    const enc = running();
    const up = currentCombatant(enc)!.id;
    expect(up).toBe('m1');
    expect(currentCombatant(addMonster(enc, fixtureMonster('goblin'), { rng: () => 0.99 }))!.id).toBe(up);
    expect(currentCombatant(addCharacter(enc, 'c9', { initiative: 20 }))!.id).toBe(up);
    expect(currentCombatant(setInitiative(enc, 'm1', 30))!.id).toBe(up);
  });
  it('and before anybody has gone, the highest number is first', () => {
    const enc = setInitiative({ ...running(), round: 1, turnIndex: 0 }, 'm1', 30);
    expect(currentCombatant(enc)!.id).toBe('m1');
    expect(sortCombatants(enc.combatants)[0].id).toBe('m1');
  });
});
