import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { MonsterCombatant } from './encounter';
import { toggled } from './cunningToggle';
import { picksOf, tradesOf, withTrades } from './cunningPick';
import { cunningFor } from './engine/cunning';
import { emptyBuild } from './engine/character';
import type { Rng } from './engine/dice';
import { dungeonFrom } from './engine/dungeon';
import { dazed, hampersOf, settleAfflictions, turnEdge } from './fightAfflictions';
import { conditionsOf } from './fightFacts';
import { speedOf, walkBudget } from './fightMovement';
import { lightingOf } from './fightSight';
import { strikesInto } from './fightStrike';
import { loadHouseRules } from './houseRules';
import { moveBy, movementLeft } from './play';
import { strikeFor } from './rage';
import { takeAct, turnFor } from './seatActs';
import { isActAsk, readTurn } from './seatTurn';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { rosterOf } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';
import type { Build } from './types';

/** §242. A 2024 Rogue on 5,5, whose turn it is, and an ogre between them and a friend. */
const dungeon = dungeonFrom('x', 'small', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [] });
const rogue = (level: number, more: Partial<Build> = {}): Build => ({
  ...emptyBuild(), ruleset: '2024', classes: [{ classId: 'rogue', level }], raceId: 'human-2024', defenses: { ...emptyBuild().defenses, armorId: 'none' },
  baseScores: { str: 10, dex: 16, con: 14, int: 10, wis: 10, cha: 10 },
  weapons: { mainHandId: 'rapier', magicBonus: {} }, ...more,
});
function duel(level = 5, { more = {}, monster = 'ogre', ally = true }: { more?: Partial<Build>; monster?: string; ally?: boolean } = {}): Roster {
  const roster = rosterOf(rogue(level, more), emptyBuild());
  let enc = addCharacter(emptyEncounter(), roster.entries[0].id, { initiative: 30 });
  enc = addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 });
  enc = addCharacter(enc, roster.entries[1].id, { initiative: 1 });
  const [me, foe, friend] = [
    enc.combatants.find((c) => c.kind === 'character' && c.rosterId === roster.entries[0].id)!,
    enc.combatants.find((c) => c.kind === 'monster')!,
    enc.combatants.find((c) => c.kind === 'character' && c.rosterId === roster.entries[1].id)!,
  ];
  enc = placeCombatant(placeCombatant(enc, me.id, { x: 5, y: 5 }), foe.id, { x: 6, y: 5 });
  if (ally) enc = placeCombatant(enc, friend.id, { x: 7, y: 5 });
  enc = nextTurn(enc).encounter;
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 300, maxHp: 300 } : c)) };
  return updateEncounter(roster, enc);
}
const foeOf = (r: Roster) => activeEncounter(r).combatants.find((c): c is MonsterCombatant => c.kind === 'monster')!;
const meOf = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'character' && c.rosterId === r.entries[0].id)!;
const lost = (r: Roster) => 300 - foeOf(r).hp;
const viewAt = (r: Roster) => viewOf(r, '2024');
const logOf = (r: Roster) => activeEncounter(r).log!.map((l) => l.text).join('\n');
const strikeOf = (r: Roster) => {
  const ctx = viewAt(r).buildOf(r.entries[0].id)!;
  return strikeFor(ctx, r.entries[0].play, ctx.attacks[0]);
};
const fieldOf = (r: Roster) => ({
  visible: null, sight: { dungeon, terrain: {}, elevation: {} },
  litAt: lightingOf(viewAt(r).encounter, dungeon).litAt, houseRules: loadHouseRules(),
});
const swing = (r: Roster, ids: string[], rng: Rng, told: string[] = []) =>
  strikesInto(viewAt(r), fieldOf(r), r, { name: 'Vex', id: meOf(r).id }, [withTrades(strikeOf(r), ids)!], foeOf(r), { tell: (l) => void told.push(l) }, rng);

/** The swing's d20 lands, and every roll after it comes up low, so the save fails. */
const hitThenLow = (): Rng => {
  let first = true;
  return () => { const v = first ? 0.75 : 0.01; first = false; return v; };
};
const HIT = () => 0.75;
const holds = (r: Roster) => conditionsOf(viewAt(r), foeOf(r));

describe('what a Rogue has to choose from', () => {
  const ids = (level: number, more: Partial<Build> = {}) => cunningFor(viewAt(duel(level, { more })).buildOf(duel(level).entries[0].id)!)?.trades.map((t) => t.id);
  it('grows with their level', () => {
    expect(ids(4)).toBeUndefined();
    expect(ids(5)).toEqual(['trip', 'withdraw']);
    expect(ids(14)).toEqual(['trip', 'withdraw', 'daze', 'obscure', 'knock-out']);
    expect(ids(5, { ruleset: '2014' })).toBeUndefined();
  });
  it('has Poison with a poisoner\'s kit', () => {
    expect(ids(5, { gear: [{ gearId: 'poisoners-kit', quantity: 1 }] })).toEqual(['poison', 'trip', 'withdraw']);
  });
  it('is one at a time, two from level 11, and never more dice than there are', () => {
    const five = strikeOf(duel(5));
    expect(withTrades(five, ['trip', 'withdraw'])).toBeNull();
    expect(withTrades(five, ['daze'])).toBeNull();
    expect(withTrades(five, ['trip', 'trip'])).toBeNull();
    const fourteen = strikeOf(duel(14));
    expect(picksOf(withTrades(fourteen, ['trip', 'daze'])!)).toEqual(['trip', 'daze']);
    expect(withTrades(fourteen, ['knock-out', 'daze'])).toBeNull();
    expect(picksOf(withTrades(withTrades(five, ['trip'])!, [])!)).toEqual([]);
  });
  it('is off with a second tap, and makes room for a new one', () => {
    const open = tradesOf(strikeOf(duel(14)))!;
    expect(toggled('trip', ['trip'], open)).toEqual([]);
    expect(toggled('withdraw', ['trip', 'daze'], open)).toEqual(['daze', 'withdraw']);
    expect(toggled('knock-out', ['trip', 'daze'], open)).toEqual(['knock-out']);
  });
});

describe('the swing', () => {
  it('rolls fewer dice, says why, and trips', () => {
    const told: string[] = [];
    const plain = swing(duel(), [], hitThenLow());
    const r = swing(duel(), ['trip'], hitThenLow(), told);
    expect(lost(plain) - lost(r)).toBe(1);
    expect(told.join('\n')).toContain('Sneak Attack 2d6 + Trip');
    expect(holds(r)).toContain('prone');
    expect(holds(plain)).not.toContain('prone');
  });
  it('does nothing on a save', () => {
    expect(holds(swing(duel(), ['trip'], HIT))).not.toContain('prone');
  });
  it('costs nothing where there is no Sneak Attack, or no hit', () => {
    const alone = swing(duel(5, { ally: false }), ['trip'], hitThenLow());
    expect(holds(alone)).not.toContain('prone');
    expect(logOf(alone)).not.toContain('Trip');
    const missed = swing(duel(), ['trip'], () => 0.01);
    expect(lost(missed)).toBe(0);
    expect(missed.entries[0].play.turn.onceUsed?.['Sneak Attack']).toBeUndefined();
  });
  it('doubles what is left on a crit', () => {
    const diff = lost(swing(duel(), [], () => 0.99)) - lost(swing(duel(), ['withdraw'], () => 0.99));
    expect(diff).toBe(12);
  });
  it('blinds, poisons, and does two at once', () => {
    expect(holds(swing(duel(14), ['obscure'], hitThenLow()))).toContain('blinded');
    const kit = { gear: [{ gearId: 'poisoners-kit', quantity: 1 }] };
    const both = holds(swing(duel(11, { more: kit }), ['poison', 'trip'], hitThenLow()));
    expect(both).toContain('poisoned');
    expect(both).toContain('prone');
  });
  it('knocks out, is not woken by its own blow, and is by the next', () => {
    const settled = (before: Roster, after: Roster) => settleAfflictions(viewAt(after), before, after, HIT);
    const start = duel(14);
    const out = settled(start, swing(start, ['knock-out'], hitThenLow()));
    expect(holds(out)).toContain('unconscious');
    expect(holds(settled(out, swing(out, [], HIT)))).not.toContain('unconscious');
  });
});

describe('Daze', () => {
  it('lasts through its next turn, and says what it is', () => {
    const r = swing(duel(14), ['daze'], hitThenLow());
    const foe = foeOf(r);
    expect(dazed(viewAt(r), foe.id)).toBe(true);
    expect(activeEncounter(r).afflictions!.flatMap(hampersOf).join()).toContain('only one of them');
    const speed = speedOf(viewAt(r), foe);
    expect(speed).toBeGreaterThan(0);
    expect(walkBudget(viewAt(r), foe)).toEqual({ base: speed, dash: speed });
    let on = r;
    const mine = meOf(r).id;
    on = turnEdge(viewAt(on), on, mine, 'end', HIT);
    on = turnEdge(viewAt(on), on, foe.id, 'start', HIT);
    expect(dazed(viewAt(on), foe.id)).toBe(true);
    on = turnEdge(viewAt(on), on, foe.id, 'end', HIT);
    expect(dazed(viewAt(on), foe.id)).toBe(false);
  });
});

describe('Withdraw', () => {
  it('gives half their speed, spent first, and gone at the next swing', () => {
    const told: string[] = [];
    const r = swing(duel(), ['withdraw'], HIT, told);
    const { play } = r.entries[0];
    expect(play.turn.withdraw).toBe(15);
    expect(told.join('\n')).toContain('may move 15 feet');
    expect(movementLeft(play, 30)).toBe(45);
    const ten = moveBy(play, 10, 30);
    expect(ten.turn.withdraw).toBe(5);
    expect(movementLeft(ten, 30)).toBe(35);
    expect(swing(r, [], HIT).entries[0].play.turn.withdraw).toBeUndefined();
  });
});

describe('a player\'s own screen', () => {
  const act = (r: Roster, cunning?: string[], rng: Rng = hitThenLow()) => {
    const turn = turnFor(viewAt(r), fieldOf(r))!;
    const option = turn.attacks.find((a) => a.targets.includes(foeOf(r).id))!;
    return takeAct(viewAt(r), fieldOf(r), {
      rosterId: r.entries[0].id, act: { type: 'attack', attackId: option.id, target: foeOf(r).id, ...(cunning ? { cunning } : {}) },
    }, rng);
  };
  it('is offered the choice, survives the wire, and carries it out', () => {
    const r = duel();
    const turn = turnFor(viewAt(r), fieldOf(r))!;
    expect(turn.attacks[0].cunning).toEqual({
      trades: [{ id: 'trip', name: 'Trip', cost: 1 }, { id: 'withdraw', name: 'Withdraw', cost: 1 }], most: 1, dice: 3,
    });
    expect(readTurn(JSON.parse(JSON.stringify(turn)))).toEqual(turn);
    const done = act(r, ['trip']);
    if ('why' in done) throw new Error(done.why);
    expect(holds(done.roster)).toContain('prone');
    expect(turnFor(viewAt(done.roster), fieldOf(done.roster))!.attacks.every((a) => !a.cunning)).toBe(true);
  });
  it('is told no for more than they have', () => {
    expect(act(duel(), ['knock-out'])).toHaveProperty('why');
    expect(act(duel(), ['trip', 'withdraw'])).toHaveProperty('why');
  });
  it('sends only ids', () => {
    const ask = (cunning: unknown) => isActAsk({ rosterId: 'a', id: 'i', turn: 't', act: { type: 'attack', attackId: '0', target: 'b', cunning } });
    expect(ask(['trip'])).toBe(true);
    expect(ask('trip')).toBe(false);
    expect(ask([3])).toBe(false);
  });
});
