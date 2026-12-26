import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { Square } from './encounter';
import { activeEncounter, hydrateRoster, updateEncounter } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { bareStrikeOf, riderOf } from './engine/monsterHolds';
import { asSwing } from './engine/swallow';
import { strikeOf } from './engine/strikes';
import type { Strike } from './engine/strikes';
import { end, refusal, settleAfflictions, staysOn, turnEdge } from './fightAfflictions';
import { landDamage } from './fightDamage';
import { conditionsOf, hpNowOf } from './fightFacts';
import { tearFree } from './fightGrapple';
import { withRider } from './fightHits';
import { mayStrike } from './fightMonsterCast';
import { strikesInto } from './fightStrike';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import type { Monster } from './data/monsters';
import fixture2024 from './data/srd/srd-2024-monsters.json';

/** §262: a cloaker, a darkmantle and a rug, which hold on to somebody. */
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const field = { sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const newer = (fixture2024 as unknown as { records: Monster[] }).records;
const block = (id: string): Monster => newer.find((m) => m.id === id) ?? fixtureMonster(id);
const action = (id: string, name: string) => {
  const m = block(id);
  return asSwing(m, m.actions.find((a) => a.name === name)!);
};
const see = (r: Roster) => ({ ...viewOf(r), monsterById: block });
const face = (n: number) => () => (n - 0.5) / 20;
/** One good attack roll, and next to nothing for the damage. */
const hits = () => {
  let n = 0;
  return () => (n++ ? 0.01 : 0.92);
};
const table = (monster: string): Roster => {
  let enc = addMonster(emptyEncounter(), block(monster), { rng: () => 0.5 });
  for (const id of ['c0', 'c1']) enc = addCharacter(enc, id, { initiative: 5 });
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, { x: 5 + i, y: 8 });
  });
  return updateEncounter(rosterOf(fighter(20), wizard()), nextTurn(enc).encounter);
};
const who = (r: Roster, i: number) =>
  activeEncounter(r).combatants.filter((c) => (i ? c.kind === 'character' && c.rosterId === `c${i - 1}` : c.kind === 'monster'))[0];
const hp = (r: Roster, i = 1) => hpNowOf(see(r), who(r, i));
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const settle = (a: Roster, b: Roster) => settleAfflictions(see(a), a, b, face(1));
const swingOf = (id: string, name: string) => strikeOf(action(id, name)) ?? bareStrikeOf(action(id, name))!;
const swing = (r: Roster, from: number, on: number, strike: Strike, rng: () => number = () => 0.92) =>
  settle(r, strikesInto(see(r), field, r, { name: `N${from}`, id: who(r, from).id }, [strike], who(r, on), undefined, rng));
const struck = (monster: string, name: string, on = 1, start = table(monster)) =>
  swing(start, 0, on, swingOf(monster, name), hits());
const keen = (monster: string, name: string) => {
  const r = table(monster);
  return swing(r, 0, 1, { ...strikeOf(action(monster, name))!, favoured: 'the test' } as Strike, () => 0.92);
};
const cut = (dice: string): Strike => ({ label: 'Knife', toHit: 30, damage: [{ dice, type: 'slashing' }] });
const clung = (r: Roster) => (activeEncounter(r).afflictions ?? []).filter((a) => a.attached);
const has = (r: Roster, i = 1) => conditionsOf(see(r), who(r, i));
const walk = (r: Roster, i: number, at: Square) => settle(r, updateEncounter(r, placeCombatant(activeEncounter(r), who(r, i).id, at)));

const CLINGERS = [['cloaker', 'Bite'], ['darkmantle', 'Crush'], ['2024:cloaker', 'Attach'], ['2024:darkmantle', 'Crush']] as const;

describe('reading them', () => {
  it.each(CLINGERS)('has %s cling with its %s', (id, name) => {
    const { hold } = riderOf(action(id, name))!;
    expect(hold).toMatchObject({ attached: true, tear: id.startsWith('2024') ? 'athletics' : 'str' });
    expect(hold.tearDc).toBe({ cloaker: 16, '2024:cloaker': 14 }[id as string] ?? 13);
    expect(hold.upTo).toBe(id.includes('cloaker') ? 'Large' : undefined);
    expect(hold.conditions).toEqual(id === '2024:cloaker' ? ['blinded'] : []);
    expect(hold.favoured?.conditions).toEqual(id === '2024:cloaker' ? undefined : ['blinded']);
  });
  it('has the 2024 rug grapple in place of the damage', () => {
    expect(riderOf(action('2024:animated-rug-of-smothering', 'Smother'))!.hold).toMatchObject({
      conditions: ['grappled', 'blinded', 'restrained'], upTo: 'Medium', escape: 13, instead: true, alone: true, holds: 1,
      harms: { dice: '2d6+3', type: 'bludgeoning', at: 'start' }, also: 'cannot breathe',
    });
  });
});

describe('holding on', () => {
  it.each(CLINGERS)('lands %s’s %s and says so', (id, name) => {
    const r = struck(id, name);
    expect(clung(r)).toHaveLength(1);
    expect(has(r).includes('blinded')).toBe(id === '2024:cloaker');
    expect(log(r)).toMatch(/— clung to/);
  });
  it('covers their eyes when it had advantage', () => {
    for (const [id, name] of CLINGERS) expect(has(keen(id, name))).toContain('blinded');
  });
  it('has advantage from then on, and does not take hold twice', () => {
    const r = struck('cloaker', 'Bite');
    const again = swing(r, 0, 1, strikeOf(action('cloaker', 'Bite'))!, () => 0.92);
    expect(clung(again)).toHaveLength(1);
    expect(log(again)).toMatch(/holding on/);
    expect(has(again)).not.toContain('blinded');
    expect(log(again)).not.toMatch(/already/);
  });
  it('bites nobody else meanwhile, and may still use its tail on them', () => {
    const r = struck('cloaker', 'Bite');
    const [bite, tail] = ['Bite', 'Tail'].map((n) => withRider(block('cloaker'), strikeOf(action('cloaker', n))!));
    const me = who(r, 0).id;
    expect(refusal(see(r), who(r, 2), me, bite)).toBe('not who it is attached to');
    expect(refusal(see(r), who(r, 1), me, bite)).toBeNull();
    expect(refusal(see(r), who(r, 2), me, tail)).toBeNull();
    const may = mayStrike(see(r), me);
    expect([may(bite, who(r, 2).id, []), may(bite, who(r, 1).id, []), may(tail, who(r, 2).id, [])]).toEqual([false, true, true]);
    expect(hp(swing(r, 0, 2, bite), 2)).toBe(hp(r, 2));
    expect(staysOn(see(r), me, [bite])).toBe(true);
    expect(staysOn(see(table('cloaker')), me, [bite])).toBe(false);
  });
  it('comes along when they walk, and lets go when it leaves', () => {
    const r = struck('darkmantle', 'Crush');
    const along = walk(r, 1, { x: 12, y: 8 });
    expect(who(along, 0).at).toEqual({ x: 11, y: 8 });
    expect(clung(along)).toHaveLength(1);
    expect(clung(walk(r, 0, { x: 5, y: 7 }))).toHaveLength(1);
    const off = walk(r, 0, { x: 1, y: 8 });
    expect(clung(off)).toHaveLength(0);
    expect(log(off)).toMatch(/is off .* it lets go/);
  });
  it('is pulled off with a check, and says so when it is not', () => {
    const r = struck('2024:cloaker', 'Attach');
    const free = tearFree(see(r), r, who(r, 1), () => 0.99)!;
    expect(clung(free)).toHaveLength(0);
    expect(has(free)).not.toContain('blinded');
    expect(log(free)).toMatch(/is off .*, who is no longer blinded — broke free/);
    const stuck = tearFree(see(r), r, who(r, 1), face(1))!;
    expect(clung(stuck)).toHaveLength(1);
    expect(log(stuck)).toMatch(/still clung to, blinded/);
  });
  it('drops off dead', () => {
    const r = struck('darkmantle', 'Crush');
    expect(clung(swing(r, 2, 0, cut('200d1')))).toHaveLength(0);
  });
  it('is kept on the fight', () => {
    const r = struck('darkmantle', 'Crush');
    const back = hydrateRoster(JSON.parse(JSON.stringify(r)));
    expect(clung(back!)).toEqual(clung(r));
  });
});

describe('sharing the damage', () => {
  const cost = (r: Roster, dice: string) => {
    const out = swing(r, 2, 0, cut(dice), () => 0.5);
    return [hp(r, 0) - hp(out, 0), hp(r) - hp(out), log(out)] as const;
  };
  it('halves what hits the cloaker and gives them the rest', () => {
    expect(cost(struck('cloaker', 'Bite'), '15d1').slice(0, 2)).toEqual([7, 8]);
    expect(cost(struck('2024:cloaker', 'Attach'), '15d1').slice(0, 2)).toEqual([7, 7]);
    expect(cost(struck('cloaker', 'Bite'), '15d1')[2]).toMatch(/shares the damage with .*: 7 to it, 8 to them/);
  });
  it('is the same for a rug with somebody in it, in either edition', () => {
    expect(cost(struck('rug-of-smothering', 'Smother'), '15d1').slice(0, 2)).toEqual([7, 8]);
    expect(cost(struck('2024:animated-rug-of-smothering', 'Smother'), '15d1').slice(0, 2)).toEqual([7, 7]);
  });
  it('is not so for a darkmantle, or for a cloaker on its own', () => {
    expect(cost(struck('darkmantle', 'Crush'), '15d1').slice(0, 2)).toEqual([15, 0]);
    expect(cost(table('cloaker'), '15d1').slice(0, 2)).toEqual([15, 0]);
  });
  it('holds for a spell as much as for a sword', () => {
    const r = struck('cloaker', 'Bite');
    const out = landDamage(see(r), r, who(r, 0), 15, who(r, 2).id, face(10));
    expect([hp(r, 0) - hp(out, 0), hp(r) - hp(out)]).toEqual([7, 8]);
  });
  it('stops once it is off them', () => {
    const r = struck('cloaker', 'Bite');
    expect(cost(end(see(r), r, clung(r)[0], 'the DM says so'), '15d1').slice(0, 2)).toEqual([15, 0]);
  });
});

describe('the 2024 rug', () => {
  const RUG = '2024:animated-rug-of-smothering';
  it('wraps them up and does no damage doing it, then crushes them each turn', () => {
    const r = struck(RUG, 'Smother');
    expect(has(r)).toEqual(expect.arrayContaining(['grappled', 'blinded', 'restrained']));
    expect(hp(r)).toBe(hp(table(RUG)));
    expect(hp(settle(r, turnEdge(see(r), r, who(r, 1).id, 'start', face(1))))).toBeLessThan(hp(r));
  });
  it('hurts somebody too big for it instead', () => {
    const r = table(RUG);
    let enc = addMonster(activeEncounter(r), block('cloaker'), { rng: () => 0.5 });
    const other = enc.combatants.find((c) => c.kind === 'monster' && c.monsterId === 'cloaker')!;
    enc = placeCombatant(enc, other.id, { x: 5, y: 9 });
    const start = updateEncounter(r, enc);
    const out = strikesInto(see(start), field, start, { name: 'Rug', id: who(r, 0).id }, [strikeOf(action(RUG, 'Smother'))!], other, undefined, () => 0.92);
    const after = activeEncounter(out).combatants.find((c) => c.id === other.id)!;
    expect(after.kind === 'monster' && after.hp).toBeLessThan(other.kind === 'monster' ? other.hp : 0);
    expect(activeEncounter(out).afflictions ?? []).toHaveLength(0);
  });
  it('smothers nobody else, and stays where it is, until it lets go', () => {
    const r = struck(RUG, 'Smother');
    const smother = withRider(block(RUG), strikeOf(action(RUG, 'Smother'))!);
    expect(refusal(see(r), who(r, 2), who(r, 0).id, smother)).toMatch(/smothering somebody/);
    expect(staysOn(see(r), who(r, 0).id, [smother])).toBe(true);
    expect(hp(swing(r, 0, 2, smother), 2)).toBe(hp(r, 2));
  });
});
