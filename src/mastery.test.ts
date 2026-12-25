import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, currentCombatant, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { MonsterCombatant } from './encounter';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { PlayState } from './play';
import type { Build, Ruleset } from './types';
import type { Rng } from './engine/dice';
import { dungeonFrom } from './engine/dungeon';
import { emptyBuild } from './engine/character';
import { lightingOf } from './fightSight';
import { loadHouseRules } from './houseRules';
import { strikesInto } from './fightStrike';
import { turnEdge } from './fightAfflictions';
import { speedOf } from './fightMovement';
import { doMastery, masteryOffers } from './mastery';
import type { MasteryDeed } from './mastery';
import { offHandCost, swingOffHand } from './nick';
import { setTurnSlot, takeSwing } from './play';
import { takeAct, turnFor } from './seatActs';
import { deedsFor } from './seatDeeds';
import type { Act } from './seatTurn';
import { strikeFor } from './rage';
import { rosterOf } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';

type Spot = { x: number; y: number };
interface Setup { monster?: string; play?: Partial<PlayState>; ally?: Spot; foe?: Spot; second?: Spot; change?: Partial<MonsterCombatant> }

/** One character on 5,5 whose turn it is, a monster beside them, and an optional friend and second monster. */
function duel(build: Partial<Build>, { monster = 'ogre', play = {}, ally, foe = { x: 6, y: 5 }, second, change = {} }: Setup = {}): Roster {
  const full = {
    ...emptyBuild(), ruleset: '2024' as Ruleset, classes: [{ classId: 'fighter' as const, level: 5 }],
    baseScores: { str: 16, dex: 16, con: 14, int: 10, wis: 10, cha: 14 },
    weapons: { mainHandId: 'longsword', magicBonus: {} }, ...build,
  };
  const roster = rosterOf(full, emptyBuild());
  let enc = addCharacter(emptyEncounter(), roster.entries[0].id, { initiative: 30 });
  enc = placeCombatant(enc, enc.combatants[0].id, { x: 5, y: 5 });
  const put = (at: Spot, add: typeof enc) => {
    const id = add.combatants.find((c) => !enc.combatants.some((o) => o.id === c.id))!.id;
    enc = placeCombatant(add, id, at);
  };
  put(foe, addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 }));
  if (second) put(second, addMonster(enc, fixtureMonster('goblin'), { rng: () => 0.1 }));
  if (ally) put(ally, addCharacter(enc, roster.entries[1].id, { initiative: 1 }));
  enc = nextTurn(enc).encounter;
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' && c.monsterId === monster ? { ...c, hp: 300, maxHp: 300, ...change } : c)) };
  const entry = roster.entries[0];
  return updatePlay(updateEncounter(roster, enc), entry.id, { ...entry.play, ...play });
}

const foeOf = (r: Roster) => activeEncounter(r).combatants.find((c): c is MonsterCombatant => c.kind === 'monster' && c.maxHp === 300)!;
const meOf = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'character' && c.rosterId === r.entries[0].id) as { kind: 'character'; rosterId: string } & ReturnType<typeof activeEncounter>['combatants'][number];
const lost = (r: Roster) => 300 - foeOf(r).hp;
const playOf = (r: Roster) => r.entries[0].play;
const logOf = (r: Roster) => activeEncounter(r).log!.map((l) => l.text).join('\n');
/** The turn passes on, with the clocks on both its edges. */
const next = (r: Roster) => {
  const edge = (x: Roster, at: 'start' | 'end') => {
    const e = activeEncounter(x);
    return turnEdge(viewOf(x, '2024'), x, currentCombatant(e)!.id, at, () => 0.5);
  };
  const ended = edge(r, 'end');
  return edge(updateEncounter(ended, nextTurn(activeEncounter(ended)).encounter), 'start');
};

function table(roster: Roster) {
  const view = viewOf(roster, roster.entries[0].build.ruleset);
  const dungeon = dungeonFrom('x', 'small', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [] });
  const { terrain = {}, elevation = {} } = view.encounter;
  const field = { sight: { dungeon, terrain, elevation }, litAt: lightingOf(view.encounter, dungeon).litAt, houseRules: loadHouseRules(), visible: null };
  return { view, field };
}
function swing(roster: Roster, rng: Rng, told: string[] = []): Roster {
  const { view, field } = table(roster);
  const me = meOf(roster);
  const ctx = view.buildOf(me.rosterId)!;
  return strikesInto(view, field, roster, { name: 'Vex', id: me.id }, [strikeFor(ctx, playOf(roster), ctx.attacks[0])], foeOf(roster), { tell: (l) => void told.push(l) }, rng);
}
const with_ = (id: string, more: Partial<Build> = {}): Partial<Build> => ({
  weapons: { mainHandId: id, magicBonus: {} }, masteryIds: [id], ...more,
});
const HIT = () => 0.7;
const MISS = () => 0;
const heldOn = (r: Roster) => (activeEncounter(r).afflictions ?? []).filter((a) => a.on === foeOf(r).id).map((a) => a.label);
const offers = (r: Roster) => {
  const { view, field } = table(r);
  return masteryOffers(view, field, meOf(r));
};
const use = (r: Roster, id: MasteryDeed, rng: Rng, onto?: string) => {
  const { view, field } = table(r);
  return doMastery(view, field, meOf(r), id, onto, rng);
};
const edit = (r: Roster, change: (e: ReturnType<typeof activeEncounter>) => ReturnType<typeof activeEncounter>) =>
  updateEncounter(r, change(activeEncounter(r)));

describe('the masteries that happen by themselves', () => {
  it('Graze takes the modifier off somebody it misses', () => {
    const told: string[] = [];
    const out = swing(duel(with_('greatsword')), MISS, told);
    expect(lost(out)).toBe(3);
    expect(told.join()).toContain('miss, but still 3 slashing');
    expect(told.join()).not.toContain('AC');
  });

  it('nothing for a weapon not picked, or in 2014', () => {
    expect(lost(swing(duel(with_('greatsword', { masteryIds: [] })), MISS))).toBe(0);
    expect(lost(swing(duel(with_('greatsword', { ruleset: '2014' })), MISS))).toBe(0);
  });

  it('Vex gives the next roll advantage and is used up by it', () => {
    const once = swing(duel(with_('rapier')), HIT);
    expect(heldOn(once)).toEqual(['Vex']);
    const twice = swing(once, MISS);
    expect(logOf(twice)).toMatch(/Vex/);
    expect(heldOn(twice)).toEqual([]);
  });

  it('Vex lasts to the end of the next turn and no further', () => {
    let r = swing(duel(with_('rapier')), HIT);
    r = next(r);
    expect(heldOn(r)).toEqual(['Vex']);
    r = next(r);
    expect(heldOn(r)).toEqual(['Vex']);
    expect(heldOn(next(r))).toEqual([]);
  });

  it('Sap goes on once however often it lands, and is gone at the start of the next turn', () => {
    const twice = swing(swing(duel(with_('longsword')), HIT), HIT);
    expect(heldOn(twice)).toEqual(['Sap']);
    expect(heldOn(next(twice))).toEqual(['Sap']);
    expect(heldOn(next(next(twice)))).toEqual([]);
  });

  it('Slow takes ten feet, not twenty', () => {
    const before = duel(with_('club'));
    const speed = (r: Roster) => speedOf(table(r).view, foeOf(r));
    const twice = swing(swing(before, HIT), HIT);
    expect(speed(before) - speed(twice)).toBe(10);
  });

  it('survives a save and load', () => {
    const r = swing(duel(with_('club')), HIT);
    const back = hydrateRoster(JSON.parse(JSON.stringify(r)))!;
    expect(activeEncounter(back).afflictions).toEqual(activeEncounter(r).afflictions);
  });
});

describe('Push', () => {
  const hammer = with_('warhammer');
  it('goes ten feet straight back, once', () => {
    const r = swing(duel(hammer), HIT);
    expect(offers(r).map((o) => o.id)).toEqual(['push-hit']);
    const out = use(r, 'push-hit', HIT)!;
    expect(foeOf(out.roster).at).toEqual({ x: 8, y: 5 });
    expect(out.events).toHaveLength(1);
    expect(offers(out.roster)).toEqual([]);
  });

  it('stops short at somebody in the way, and is not offered with no room at all', () => {
    const r = swing(duel(hammer, { second: { x: 8, y: 5 } }), HIT);
    expect(foeOf(use(r, 'push-hit', HIT)!.roster).at).toEqual({ x: 7, y: 5 });
    expect(offers(swing(duel(hammer, { second: { x: 7, y: 5 } }), HIT))).toEqual([]);
  });

  it('off a ledge they fall', () => {
    const r = edit(swing(duel(hammer), HIT), (e) => ({ ...e, elevation: { '5,5': 4, '6,5': 4 } }));
    const out = use(r, 'push-hit', HIT)!.roster;
    expect(lost(out)).toBeGreaterThan(lost(r));
    expect(foeOf(out).conditions).toContain('prone');
  });

  it('is gone when the turn is, and after a miss there is none', () => {
    expect(offers(next(swing(duel(hammer), HIT)))).toEqual([]);
    expect(offers(swing(duel(hammer), MISS))).toEqual([]);
  });
});

describe('Topple', () => {
  const maul = with_('maul');
  it('puts them down on a failed save and says no numbers to the players', () => {
    const r = swing(duel(maul), HIT);
    const down = use(r, 'topple', MISS)!;
    expect(foeOf(down.roster).conditions).toContain('prone');
    expect(down.lines.join()).not.toMatch(/\d/);
    const up = use(r, 'topple', () => 0.99)!;
    expect(foeOf(up.roster).conditions ?? []).not.toContain('prone');
    expect(offers(up.roster)).toEqual([]);
  });

  it('is not offered on somebody already down', () => {
    expect(offers(swing(duel(maul, { change: { conditions: ['prone'] } }), HIT))).toEqual([]);
  });
});

describe('Cleave', () => {
  const axe = with_('greataxe');
  const goblin = (r: Roster) => activeEncounter(r).combatants.find((c): c is MonsterCombatant => c.kind === 'monster' && c.maxHp !== 300)!;
  it('swings at one beside them, without the modifier, once a turn', () => {
    const r = swing(duel(axe, { second: { x: 6, y: 6 } }), HIT);
    expect(offers(r)).toMatchObject([{ id: 'cleave', targets: [goblin(r).id] }]);
    const tough = edit(r, (e) => ({ ...e, combatants: e.combatants.map((c) => (c.id === goblin(r).id ? { ...c, hp: 100, maxHp: 100 } : c)) }));
    const out = use(tough, 'cleave', HIT, goblin(r).id)!;
    // 1d12 -> 9, and no +3.
    expect(goblin(out.roster).hp).toBe(91);
    expect(offers(swing(out.roster, HIT))).toEqual([]);
    expect(use(tough, 'cleave', HIT, foeOf(r).id)).toBeNull();
  });

  it('goes on past somebody it killed, and not to one out of reach', () => {
    const dead = swing(duel(axe, { second: { x: 6, y: 6 }, change: { hp: 1 } }), HIT);
    expect(foeOf(dead).hp).toBe(0);
    expect(offers(dead).map((o) => o.id)).toEqual(['cleave']);
    expect(offers(swing(duel(axe, { second: { x: 7, y: 5 } }), HIT))).toEqual([]);
  });
});

describe('Horde Breaker', () => {
  const hunter = (more: Partial<Build> = {}): Partial<Build> => ({
    classes: [{ classId: 'ranger', level: 3, subclassId: 'hunter' }], classOptionIds: ['horde-breaker'], ...more,
  });
  const goblin = (r: Roster) => activeEncounter(r).combatants.find((c): c is MonsterCombatant => c.kind === 'monster' && c.maxHp !== 300)!;
  const tough = (r: Roster) => edit(r, (e) => ({ ...e, combatants: e.combatants.map((c) => (c.id === goblin(r).id ? { ...c, hp: 100, maxHp: 100 } : c)) }));
  const beside = { second: { x: 6, y: 6 } };

  it.each(['2014', '2024'] as const)('swings again with the modifier, once a turn, in %s', (ruleset) => {
    const r = tough(swing(duel(hunter({ ruleset }), beside), HIT));
    const id = activeEncounter(r).combatants.find((c) => c.kind === 'monster' && c.maxHp === 100)!.id;
    expect(offers(r)).toMatchObject([{ id: 'horde', targets: [id] }]);
    const out = use(r, 'horde', HIT, id)!;
    const hp = (activeEncounter(out.roster).combatants.find((c) => c.id === id) as MonsterCombatant).hp;
    // The same blow the ogre took.
    expect(100 - hp).toBe(lost(r));
    expect(offers(swing(out.roster, HIT))).toEqual([]);
    expect(use(r, 'horde', HIT, foeOf(r).id)).toBeNull();
  });

  it('comes after a miss too, and not on somebody else\'s turn', () => {
    expect(offers(swing(duel(hunter(), beside), MISS)).map((o) => o.id)).toEqual(['horde']);
    expect(offers(swing(next(duel(hunter(), beside)), HIT))).toEqual([]);
  });

  it('reaches as far as a bow does, and sits beside a Cleave', () => {
    const bow = duel(hunter(with_('longbow', { masteryIds: [] })), { foe: { x: 12, y: 5 }, second: { x: 12, y: 6 } });
    expect(offers(swing(bow, HIT)).map((o) => o.id)).toEqual(['horde']);
    expect(offers(swing(duel(hunter(with_('greataxe')), beside), HIT)).map((o) => o.id)).toEqual(['cleave', 'horde']);
  });

  it('is nobody\'s who did not pick it', () => {
    expect(offers(swing(duel(hunter({ classOptionIds: ['colossus-slayer'] }), beside), HIT))).toEqual([]);
    expect(offers(swing(duel(hunter({ classes: [{ classId: 'ranger', level: 3 }] }), beside), HIT))).toEqual([]);
  });

  it('is on a phone\'s turn, by name', () => {
    const r = tough(swing(duel(hunter(), beside), HIT));
    const { view, field } = table(r);
    const id = activeEncounter(r).combatants.find((c) => c.kind === 'monster' && c.maxHp === 100)!.id;
    const play = playOf(r);
    expect(play.turn.hordeSwing?.weapon).toBe('longsword');
    expect(deedsFor(view, field, meOf(r), view.buildOf(meOf(r).rosterId)!, { action: false, bonus: false }, false).deeds)
      .toContainEqual({ id: 'horde', label: 'Horde Breaker', targets: [id], free: true });
  });
});

describe('Nick', () => {
  const pair = (more: Partial<Build> = {}): Partial<Build> => ({
    weapons: { mainHandId: 'shortsword', offHandId: 'scimitar', magicBonus: {} }, masteryIds: ['scimitar'], ...more,
  });
  const cost = (r: Roster, play = playOf(r)) => offHandCost(table(r).view.buildOf(meOf(r).rosterId)!, play);
  it('is free once the Attack action is taken, once a turn', () => {
    const r = duel(pair());
    const ctx = table(r).view.buildOf(meOf(r).rosterId)!;
    expect(cost(r)).toBe('bonus');
    const swung = takeSwing(playOf(r), 1);
    expect(cost(r, swung)).toBe('nick');
    const both = swingOffHand(ctx, swung);
    expect(both.turn.bonusAction).toBeFalsy();
    expect(cost(r, both)).toBeNull();
    expect(cost(r, setTurnSlot(swung, 'bonusAction', true))).toBe('nick');
  });

  it('costs the bonus action without the mastery', () => {
    const r = duel(pair({ masteryIds: ['shortsword'] }));
    expect(cost(r, takeSwing(playOf(r), 1))).toBe('bonus');
  });
});

describe('from a player\'s own screen', () => {
  const act = (r: Roster, a: Exclude<Act, { type: 'end' | 'react' }>, rng: Rng = HIT) => {
    const { view, field } = table(r);
    const out = takeAct(view, field, { rosterId: meOf(r).rosterId, act: a }, rng);
    if ('why' in out) throw new Error(out.why);
    return out;
  };
  const turn = (r: Roster) => { const { view, field } = table(r); return turnFor(view, field)!; };

  it('swing, then push', () => {
    const r = duel(with_('warhammer'));
    const hit = act(r, { type: 'attack', attackId: '0', target: foeOf(r).id }).roster;
    expect(turn(hit).deeds[0]).toMatchObject({ id: 'push-hit', free: true });
    expect(foeOf(act(hit, { type: 'deed', deed: 'push-hit' }).roster).at).toEqual({ x: 8, y: 5 });
  });

  it('a deed that names somebody it was not offered is refused', () => {
    const r = swing(duel(with_('greataxe'), { second: { x: 6, y: 6 } }), HIT);
    expect(() => act(r, { type: 'deed', deed: 'cleave', target: foeOf(r).id })).toThrow();
    expect(() => act(r, { type: 'deed', deed: 'cleave' })).toThrow();
  });

  it('Nick keeps the bonus action', () => {
    const r = duel({ weapons: { mainHandId: 'shortsword', offHandId: 'scimitar', magicBonus: {} }, masteryIds: ['scimitar'] });
    const one = act(r, { type: 'attack', attackId: '0', target: foeOf(r).id }).roster;
    const off = turn(one).attacks.find((a) => a.label.includes('Nick'))!;
    expect(off.bonus).toBeUndefined();
    const two = act(one, { type: 'attack', attackId: off.id, target: foeOf(r).id }).roster;
    expect(turn(two).left.bonus).toBe(true);
    expect(turn(two).attacks.some((a) => a.label.startsWith('Scimitar'))).toBe(false);
  });
});
