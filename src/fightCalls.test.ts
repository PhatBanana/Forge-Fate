import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, endEncounter, nextTurn, placeCombatant, startEncounter } from './encounter';
import type { MonsterCombatant } from './encounter';
import { dungeonFrom } from './engine/dungeon';
import { grown } from './engine/forgeDice';
import { hydrateCalled } from './called';
import { arrearsOn, callOffers } from './fightCalls';
import { settleCalls } from './settleCalls';
import { oddsAgainst } from './fightSpells';
import { loadHouseRules } from './houseRules';
import { damageMonster } from './monsterInstance';
import type { PlayState } from './play';
import { takeAct, turnFor } from './seatActs';
import type { Deed } from './seatTurn';
import { sheetOf } from './sheet';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { buildOf, rosterOf } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';
import type { ClassId } from './types';

/** §244: the dice this app's own classes carry, as a seat spends them. */
const field = {
  visible: null,
  sight: {
    dungeon: dungeonFrom('x', 'small', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [] }),
    terrain: {}, elevation: {},
  },
  houseRules: loadHouseRules(),
  litAt: () => 'bright' as const,
};
/** One character at 5,5 whose turn it is, and three ogres with 300 hit points around them. */
function table(classId: ClassId, level: number, subclassId?: string, play: Partial<PlayState> = {}): Roster {
  const build = buildOf({
    name: 'Vex', classes: [{ classId, level, subclassId }],
    baseScores: { str: 16, dex: 14, con: 14, int: 14, wis: 14, cha: 14 },
    weapons: { mainHandId: 'longsword', magicBonus: {} },
  });
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 50 });
  for (let i = 0; i < 3; i++) enc = addMonster(enc, fixtureMonster('ogre'), { rng: () => 0.5 });
  const at = [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 6 }];
  enc.combatants.forEach((c, i) => { enc = placeCombatant(enc, c.id, at[i]); });
  enc = nextTurn(enc).encounter;
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 300, maxHp: 300 } : c)) };
  const roster = updateEncounter(rosterOf(build), enc);
  return updatePlay(roster, 'c0', { ...roster.entries[0].play, ...play });
}
const viewAt = (r: Roster) => viewOf(r, r.entries[0].build.ruleset);
const foes = (r: Roster) => activeEncounter(r).combatants.filter((c): c is MonsterCombatant => c.kind === 'monster');
const me = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'character')!;
const lost = (r: Roster, n = 0) => 300 - foes(r)[n].hp;
const left = (r: Roster, id: string) =>
  sheetOf(viewAt(r).buildOf('c0')!, r.entries[0].play).resources.find((x) => x.held.resource.id === id)!.left;
const deed = (r: Roster, id: Deed) => turnFor(viewAt(r), field)!.deeds.find((d) => d.id === id);
const act = (r: Roster, what: Parameters<typeof takeAct>[2]['act'], roll = 0.5) => {
  const out = takeAct(viewAt(r), field, { rosterId: 'c0', act: what }, () => roll);
  if ('why' in out) throw new Error(out.why);
  return out;
};
const call = (r: Roster, id: 'reckoning' | 'quarry', n = 0) =>
  act(r, { type: 'deed', deed: id, target: foes(r)[n].id, ...(deed(r, id)?.bonus ? { bonus: true as const } : {}) }).roster;
/** The action and its swings are handed back, so a test can go on hitting. */
const fresh = (r: Roster) =>
  updatePlay(r, 'c0', { ...r.entries[0].play, turn: { ...r.entries[0].play.turn, action: false, swings: undefined } });
const hit = (r: Roster, n = 0, roll = 0.5) => act(fresh(r), { type: 'attack', attackId: '0', target: foes(r)[n].id }, roll).roster;
const drop = (r: Roster, n = 0) => {
  const next = updateEncounter(r, damageMonster(activeEncounter(r), foes(r)[n].id, 999));
  return settleCalls(viewAt(next), next);
};
const setHp = (r: Roster, hp: number, n = 0) =>
  updateEncounter(r, { ...activeEncounter(r), combatants: activeEncounter(r).combatants.map((c) => (c.id === foes(r)[n].id ? { ...c, hp } as typeof c : c)) });
const nextRound = (r: Roster) => {
  let enc = activeEncounter(r);
  for (let i = 0; i < 4; i++) enc = nextTurn(enc).encounter;
  return updateEncounter(r, enc);
};
const held = (r: Roster) => (activeEncounter(r).called ?? []).filter((c) => !c.dropped).map((c) => foes(r).findIndex((f) => f.id === c.on));

/** On a 0.5 a d6 is 4, a d8 is 5, and the longsword's d10 in two hands is 6. */
describe('a reckoning', () => {
  it('costs a Reckoning, takes no action, and adds the die to the first hit each turn', () => {
    const start = table('reckoner', 1);
    expect(deed(start, 'reckoning')).toMatchObject({ free: true, targets: foes(start).map((f) => f.id) });
    const called = call(start, 'reckoning');
    expect(left(called, 'reckonings')).toBe(left(start, 'reckonings') - 1);
    expect(called.entries[0].play.turn.action).toBeFalsy();
    expect(called.entries[0].play.turn.bonusAction).toBeFalsy();
    const plain = lost(hit(start));
    const once = hit(called);
    expect(lost(once)).toBe(plain + 5);
    expect(lost(hit(once))).toBe(plain * 2 + 5);
    expect(lost(hit(nextRound(once)))).toBe((plain + 5) * 2);
    expect(lost(hit(called, 1), 1)).toBe(plain);
  });

  it('is held on one, then two, and the oldest is let go', () => {
    const one = call(call(table('reckoner', 1), 'reckoning', 0), 'reckoning', 1);
    expect(held(one)).toEqual([1]);
    const two = call(call(table('reckoner', 5), 'reckoning', 0), 'reckoning', 1);
    expect(held(two)).toEqual([0, 1]);
    // Each has its own first hit.
    const plain = lost(hit(table('reckoner', 5)));
    const both = hit(hit(two, 0), 1);
    expect([lost(both, 0), lost(both, 1)]).toEqual([plain + 10, plain + 10]);
    expect(deed(two, 'reckoning')!.targets).toEqual([foes(two)[2].id]);
  });

  it('is not offered with none left, and comes back from 2nd level when they drop', () => {
    const spent = call(call(table('reckoner', 1), 'reckoning', 0), 'reckoning', 1);
    expect(left(spent, 'reckonings')).toBe(0);
    expect(deed(spent, 'reckoning')).toBeUndefined();
    expect(left(drop(spent, 1), 'reckonings')).toBe(0);
    expect(held(drop(spent, 1))).toEqual([]);
    const second = call(table('reckoner', 2), 'reckoning');
    expect(left(drop(second), 'reckonings')).toBe(left(second, 'reckonings') + 1);
    // Only once, and not for somebody taken off the board.
    expect(left(settleCalls(viewAt(drop(second)), drop(second)), 'reckonings')).toBe(left(second, 'reckonings') + 1);
    const gone = updateEncounter(second, { ...activeEncounter(second), combatants: activeEncounter(second).combatants.filter((c) => c.id !== foes(second)[0].id) });
    const settled = settleCalls(viewAt(gone), gone);
    expect(left(settled, 'reckonings')).toBe(left(second, 'reckonings'));
    expect(activeEncounter(settled).called).toEqual([]);
  });

  it('is necrotic from a Ledger of Blood, with one more die below half', () => {
    const blood = call(table('reckoner', 6, 'ledger-of-blood'), 'reckoning');
    expect(activeEncounter(hit(blood)).log!.some((l) => l.text.includes('10 necrotic (Reckoning 2d8)'))).toBe(true);
    const hurt = updatePlay(blood, 'c0', { ...blood.entries[0].play, currentHp: 5 });
    expect(activeEncounter(hit(hurt)).log!.some((l) => l.text.includes('15 necrotic (Reckoning 3d8)'))).toBe(true);
  });

  it('puts them at a disadvantage against that Reckoner\'s spells from 7th', () => {
    const effect = { kind: 'save' as const, ability: 'wis' as const, dc: 14, rolls: [], half: false, many: false, inflicts: undefined };
    for (const level of [6, 7]) {
      const r = call(table('reckoner', level), 'reckoning');
      const [a, b] = foes(r);
      const odds = (target: MonsterCombatant, spell: boolean) =>
        JSON.stringify(oddsAgainst(viewAt(r), r, target, { effect, spell, by: me(r).id }));
      expect(arrearsOn(viewAt(r), me(r).id, a)).toBe(level === 7 ? 'Arrears' : undefined);
      expect(odds(a, true).includes('Arrears')).toBe(level === 7);
      expect(odds(a, false)).not.toContain('Arrears');
      expect(odds(b, true)).not.toContain('Arrears');
    }
  });
});

describe('a quarry', () => {
  it('takes the bonus action, and the next is free once it is dead', () => {
    const start = table('harrier', 1);
    expect(deed(start, 'quarry')?.bonus).toBe(true);
    const named = call(start, 'quarry');
    expect(named.entries[0].play.turn.bonusAction).toBe(true);
    expect(deed(named, 'quarry')).toBeUndefined();
    expect(lost(hit(named))).toBe(lost(hit(start)) + 4);
    const dead = drop(named);
    expect(deed(dead, 'quarry')).toMatchObject({ free: true });
    const again = call(dead, 'quarry', 1);
    expect(held(again)).toEqual([1]);
    expect(deed(again, 'quarry')).toBeUndefined();
  });

  it('holds two from 9th and three from 17th', () => {
    const name = (level: number) => [0, 1, 2].reduce((r, n) =>
      call(updatePlay(r, 'c0', { ...r.entries[0].play, turn: { ...r.entries[0].play.turn, bonusAction: false } }), 'quarry', n), table('harrier', level));
    expect([1, 9, 17].map((level) => held(name(level)))).toEqual([[2], [1, 2], [0, 1, 2]]);
  });

  it('is worth more to those who hunt a certain way', () => {
    const said = (r: Roster) => /Quarry \d+d6/.exec(activeEncounter(hit(r)).log!.map((l) => l.text).join())?.[0];
    expect(said(call(table('harrier', 3, 'discipline-of-the-siege'), 'quarry'))).toBe('Quarry 2d6');
    const long = call(table('harrier', 3, 'discipline-of-the-long-shot'), 'quarry');
    expect(said(long)).toBe('Quarry 2d6');
    expect(said(nextRound(long))).toBe('Quarry 1d6');
    const cold = call(table('harrier', 15, 'discipline-of-the-cold-trail'), 'quarry');
    expect(said(cold)).toBe('Quarry 3d6');
    expect(said(setHp(cold, 149))).toBe('Quarry 6d6');
  });
});

describe('Psionic Strike', () => {
  it('is offered once a turn, on a hit, and costs a psi die', () => {
    const start = table('adept', 5);
    expect(deed(start, 'psi')).toBeUndefined();
    expect(deed(hit(start, 0, 0), 'psi')).toBeUndefined();
    const struck = hit(start);
    expect(deed(struck, 'psi')).toMatchObject({ label: 'Psionic Strike 2d6', free: true });
    const out = act(struck, { type: 'deed', deed: 'psi' });
    expect(lost(out.roster) - lost(struck)).toBe(8);
    expect(left(out.roster, 'psi-dice')).toBe(left(struck, 'psi-dice') - 1);
    expect(out.lines.join()).toMatch(/Psionic Strike: 8 force to /);
    expect(deed(out.roster, 'psi')).toBeUndefined();
    expect(deed(hit(out.roster), 'psi')).toBeUndefined();
    expect(deed(hit(nextRound(out.roster)), 'psi')).toBeDefined();
    const dry = updatePlay(start, 'c0', { ...start.entries[0].play, resourcesSpent: Object.fromEntries(
      sheetOf(viewAt(start).buildOf('c0')!, start.entries[0].play).resources.map((x) => [x.held.key, x.held.max])) });
    expect(deed(hit(dry), 'psi')).toBeUndefined();
  });

  it('is doubled by a critical', () => {
    const struck = hit(table('adept', 1), 0, 0.99);
    const out = act(struck, { type: 'deed', deed: 'psi' }).roster;
    expect(lost(out) - lost(struck)).toBe(8);
  });

  it('makes a hit a critical for three dice at 17th, whatever it has had by then', () => {
    expect(deed(hit(table('adept', 16)), 'psi-crit')).toBeUndefined();
    const struck = hit(table('adept', 17));
    const crit = act(struck, { type: 'deed', deed: 'psi-crit' }).roster;
    expect(lost(crit) - lost(struck)).toBe(6);
    expect(left(crit, 'psi-dice')).toBe(left(struck, 'psi-dice') - 3);
    expect(deed(crit, 'psi-crit')).toBeUndefined();
    // Strike then crit comes to what crit then strike does.
    const first = act(act(struck, { type: 'deed', deed: 'psi' }).roster, { type: 'deed', deed: 'psi-crit' }).roster;
    const second = act(crit, { type: 'deed', deed: 'psi' }).roster;
    expect(lost(first)).toBe(lost(second));
  });

  it('gives one back for dropping somebody from 9th, two to a Feeder, and heals a Drainer', () => {
    const dropped = (level: number, sub?: string) => {
      const start = table('adept', level, sub);
      const spent = act(hit(start, 1), { type: 'deed', deed: 'psi' }).roster;
      return left(hit(setHp(spent, 1)), 'psi-dice') - left(spent, 'psi-dice');
    };
    expect([dropped(8), dropped(9), dropped(3, 'discipline-of-the-devouring-mind')]).toEqual([0, 1, 1]);
    // By the die itself: spent one, and got one back.
    const struck = setHp(hit(table('adept', 9)), 1);
    expect(left(act(struck, { type: 'deed', deed: 'psi' }).roster, 'psi-dice')).toBe(left(struck, 'psi-dice'));
    const hurt = hit(table('adept', 11, 'discipline-of-the-devouring-mind', { currentHp: 5 }));
    expect(act(hurt, { type: 'deed', deed: 'psi' }).roster.entries[0].play.currentHp).toBe(9);
  });
});

describe('what is kept', () => {
  it('goes with the fight, at its start and at its end', () => {
    const r = activeEncounter(call(table('reckoner', 1), 'reckoning'));
    expect(r.called).toHaveLength(1);
    expect(startEncounter(r).called).toBeUndefined();
    expect(endEncounter(r).called).toBeUndefined();
  });

  it('is read back only as far as it makes sense', () => {
    const good = [{ by: 'a', on: 'b', kind: 'quarry', dropped: true }, { by: 'a', on: 'c', kind: 'reckoning' }];
    expect(hydrateCalled([...good, null, { by: 'a', on: 'b', kind: 'hex' }, { by: 1, on: 'b', kind: 'quarry' }])).toEqual(good);
    expect(hydrateCalled('x')).toBeUndefined();
  });

  it('is nobody else\'s to do, nor out of turn', () => {
    expect(callOffers(viewAt(table('fighter', 5)), me(table('fighter', 5)))).toEqual([]);
    const r = table('reckoner', 5);
    const waiting = updateEncounter(r, nextTurn(activeEncounter(r)).encounter);
    expect(callOffers(viewAt(waiting), me(waiting))).toEqual([]);
  });

  it('adds before it doubles', () => {
    expect([grown('1d6', []), grown('1d6', ['large']), grown('2d6', ['first', 'large']), grown('3d8', ['debt'])])
      .toEqual(['1d6', '2d6', '6d6', '4d8']);
  });
});
