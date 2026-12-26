import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant, turnKeyOf } from './encounter';
import type { Combatant, Square } from './encounter';
import { activeEncounter, hydrateRoster, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { saveAttackOf } from './engine/saveAttack';
import { settleAfflictions, turnEdge } from './fightAfflictions';
import { conditionsOf, hpNowIn } from './fightFacts';
import { layCast } from './fightLays';
import { spellZoneEdge, sweepOver } from './fightSpellZones';
import type { ZoneCasting } from './fightSpells';
import { loseSight, moveWhirlwind, pullsFor, tearOut, whirlwindFor } from './fightWhirlwind';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { deedsFor, doDeed } from './seatDeeds';
import { deriveBuild } from './engine/character';
import { viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import { zoneAbilityOf } from './zoneAbility';
import fixture2014 from './data/srd/srd-2014-monsters.json';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster } from './data/monsters';
import type { Ruleset } from './types';

/** §270: ground a stat block makes, and a whirlwind that walks. */
const books = {
  '2014': (fixture2014 as unknown as { records: Monster[] }).records,
  '2024': (fixture2024 as unknown as { records: Monster[] }).records,
};
const block = (e: Ruleset, name: string) => books[e].find((m) => m.name === name)!;
const act = (e: Ruleset, who: string, name: string) => block(e, who).actions.find((a) => a.name.startsWith(name))!;
const dungeon = generateDungeon('x', { rooms: 0, width: 40, height: 16 });
const sight = { dungeon, terrain: {}, elevation: {} };
const field = { sight, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const see = (r: Roster, e: Ruleset) => ({ ...viewOf(r, e), monsterById: (id: string) => books[e].find((m) => m.id === id) });

/** The monster first, then a fighter and a wizard. The monster's turn is on. */
const table = (e: Ruleset, who: string, at: Square[]): Roster => {
  let enc = addMonster(emptyEncounter(), block(e, who), { rng: () => 0.5 });
  for (const id of ['c0', 'c1']) enc = addCharacter(enc, id, { initiative: 5 });
  enc.combatants.forEach((c, i) => { enc = placeCombatant(enc, c.id, at[i]); });
  return updateEncounter(rosterOf(fighter(), wizard()), nextTurn({
    ...enc, combatants: enc.combatants.map((c, i) => ({ ...c, initiative: 30 - i })),
  }).encounter);
};
const who = (r: Roster, i: number): Combatant => activeEncounter(r).combatants[i];
const held = (r: Roster, e: Ruleset, i: number, id = 'restrained') => conditionsOf(see(r, e), who(r, i)).includes(id);
const hp = (r: Roster, e: Ruleset, i: number) => hpNowIn(see(r, e), r, who(r, i));
const log = (r: Roster) => activeEncounter(r).log!.map((l) => l.text).reverse().join('\n');
const zones = (r: Roster) => activeEncounter(r).zones ?? [];
const settle = (e: Ruleset, before: Roster, after: Roster) =>
  settleAfflictions(see(before, e), before, loseSight(see(before, e), after, sight), () => 0.5);
const make = (r: Roster, e: Ruleset, at: Square, caught: number[], rng: () => number) => {
  const casting = zoneAbilityOf(act(e, 'Djinni', 'Create'))!;
  return settle(e, r, layCast(see(r, e), r, who(r, 0).id, casting.label, casting.effect as ZoneCasting, { at, angle: 0 }, caught.map((i) => who(r, i).id), rng, undefined, field));
};
const move = (r: Roster, e: Ruleset, to: Square, rng: () => number) =>
  settle(e, r, moveWhirlwind(see(r, e), r, who(r, 0).id, to, rng, sight));
const next = (r: Roster) => updateEncounter(r, nextTurn(activeEncounter(r)).encounter);
const low = () => 0.001;
const high = () => 0.999;
const FAR = { x: 30, y: 2 };

describe('reading it', () => {
  it('finds the two whirlwinds and the older cloud', () => {
    expect(zoneAbilityOf(act('2014', 'Djinni', 'Create'))).toMatchObject({ label: 'Whirlwind', range: 120, spell: false, area: { feet: 5, self: false }, effect: { dc: 18 } });
    expect(zoneAbilityOf(act('2024', 'Djinni', 'Create'))).toMatchObject({ area: { feet: 20 }, effect: { dc: 17, rule: { ruleset: '2024' } } });
    expect(zoneAbilityOf(act('2014', 'Dretch', 'Fetid'))).toMatchObject({ label: 'Fetid Cloud', area: { feet: 10, self: true }, effect: { dc: 11 } });
  });

  it('leaves the 2024 cloud as the one save it is, and everybody else alone', () => {
    expect(zoneAbilityOf(act('2024', 'Dretch', 'Fetid'))).toBeNull();
    expect(saveAttackOf(act('2024', 'Dretch', 'Fetid'))).not.toBeNull();
    const all = [...books['2014'], ...books['2024']].flatMap((m) => m.actions.filter((a) => zoneAbilityOf(a)).map((a) => `${m.id} ${a.name.split(' (')[0]}`));
    expect(all.sort()).toEqual(['2024:djinni Create Whirlwind', 'djinni Create Whirlwind', 'dretch Fetid Cloud']);
  });
});

describe('a whirlwind going up', () => {
  it('restrains whoever it goes up on, and the djinni starts to concentrate', () => {
    const r = make(table('2014', 'Djinni', [{ x: 3, y: 8 }, { x: 10, y: 8 }, FAR]), '2014', { x: 10, y: 8 }, [1], low);
    expect(held(r, '2014', 1)).toBe(true);
    expect(who(r, 0)).toMatchObject({ concentratingOn: 'Whirlwind' });
    expect(log(r)).toContain('Basher is caught by Whirlwind');
  });

  it('does nothing to one who saves, nor to the djinni', () => {
    const r = make(table('2014', 'Djinni', [{ x: 10, y: 7 }, { x: 10, y: 8 }, FAR]), '2014', { x: 10, y: 8 }, [0, 1], high);
    expect(held(r, '2014', 1)).toBe(false);
    const own = make(table('2014', 'Djinni', [{ x: 10, y: 7 }, { x: 10, y: 8 }, FAR]), '2014', { x: 10, y: 8 }, [0, 1], low);
    expect(held(own, '2014', 0)).toBe(false);
  });

  it('goes when the concentration does, and lets them go', () => {
    const r = make(table('2014', 'Djinni', [{ x: 3, y: 8 }, { x: 10, y: 8 }, FAR]), '2014', { x: 10, y: 8 }, [1], low);
    const enc = activeEncounter(r);
    const lost = settle('2014', r, updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, concentratingOn: '' } : c)) }));
    expect(zones(lost)).toEqual([]);
    expect(held(lost, '2014', 1)).toBe(false);
  });
});

describe('moving it', () => {
  const up = (e: Ruleset, at: Square[], center = { x: 10, y: 8 }) => make(table(e, 'Djinni', at), e, center, [1], low);

  it('carries whoever it holds, in the same place inside it', () => {
    const r = move(up('2014', [{ x: 3, y: 8 }, { x: 11, y: 9 }, FAR]), '2014', { x: 20, y: 8 }, low);
    expect(who(r, 1).at).toEqual({ x: 21, y: 9 });
    expect(held(r, '2014', 1)).toBe(true);
    expect(who(r, 0)).toMatchObject({ actionSpent: true });
  });

  it('catches somebody it only passes over, and takes them along', () => {
    const r = move(up('2014', [{ x: 3, y: 8 }, { x: 10, y: 8 }, { x: 15, y: 8 }]), '2014', { x: 20, y: 8 }, low);
    expect(held(r, '2014', 2)).toBe(true);
    expect(Math.max(Math.abs(who(r, 2).at!.x - 20), Math.abs(who(r, 2).at!.y - 8))).toBeLessThanOrEqual(1);
    expect(who(r, 2).at).not.toEqual(who(r, 1).at);
  });

  it.each([{ x: 10, y: 7 }, { x: 9, y: 8 }])('sets nobody down on top of somebody else: $x,$y', (beside) => {
    // The djinni stands where the first would land, and the first then takes the second's place.
    const r = make(table('2014', 'Djinni', [{ x: 20, y: 8 }, { x: 10, y: 8 }, beside]), '2014', { x: 10, y: 8 }, [1, 2], low);
    const squares = activeEncounter(move(r, '2014', { x: 20, y: 8 }, low)).combatants.map((c) => `${c.at!.x},${c.at!.y}`);
    expect(new Set(squares).size).toBe(3);
    expect(squares).not.toContain(`${beside.x},${beside.y}`);
  });

  it('asks nothing more of one it already holds', () => {
    const r = up('2014', [{ x: 3, y: 8 }, { x: 11, y: 9 }, FAR]);
    expect(sweepOver(see(r, '2014'), r, who(r, 1).id, zones(r)[0], low)).toBe(r);
  });

  it('leaves one who saves where they were', () => {
    const r = move(up('2014', [{ x: 3, y: 8 }, { x: 10, y: 8 }, { x: 15, y: 8 }]), '2014', { x: 20, y: 8 }, high);
    expect(who(r, 2).at).toEqual({ x: 15, y: 8 });
    expect(held(r, '2014', 2)).toBe(false);
  });

  it('goes 60 ft in 2014 and 20 in 2024, and no further', () => {
    const old = up('2014', [{ x: 3, y: 8 }, { x: 10, y: 8 }, FAR]);
    expect(moveWhirlwind(see(old, '2014'), old, who(old, 0).id, { x: 23, y: 8 }, low, sight)).toBe(old);
    expect(zones(move(old, '2014', { x: 22, y: 8 }, low))[0].at).toEqual({ x: 22, y: 8 });
    const now = up('2024', [{ x: 3, y: 8 }, { x: 10, y: 8 }, FAR]);
    expect(moveWhirlwind(see(now, '2024'), now, who(now, 0).id, { x: 15, y: 8 }, low, sight)).toBe(now);
    expect(zones(move(now, '2024', { x: 14, y: 8 }, low))[0].at).toEqual({ x: 14, y: 8 });
  });

  it('2024: is not offered on the turn it was made, then once a turn, for no action', () => {
    const r = up('2024', [{ x: 3, y: 8 }, { x: 10, y: 8 }, FAR]);
    expect(whirlwindFor(see(r, '2024'), who(r, 0))).toBeNull();
    const later = next(next(next(r)));
    expect(turnKeyOf(activeEncounter(later))).not.toBe(turnKeyOf(activeEncounter(r)));
    expect(whirlwindFor(see(later, '2024'), who(later, 0))).toMatchObject({ free: true });
    const moved = move(later, '2024', { x: 12, y: 8 }, low);
    expect(whirlwindFor(see(moved, '2024'), who(moved, 0))).toBeNull();
    expect(who(moved, 0)).not.toMatchObject({ actionSpent: true });
    expect(zones(hydrateRoster(JSON.parse(JSON.stringify(moved)))!)[0].condition?.moved).toBe(zones(moved)[0].condition?.moved);
  });

  it('is not moved through a wall', () => {
    const r = up('2014', [{ x: 3, y: 8 }, { x: 10, y: 8 }, FAR]);
    const terrain = Object.fromEntries(Array.from({ length: 16 }, (_, y) => [`14,${y}`, 'wall' as const]));
    expect(moveWhirlwind(see(r, '2014'), r, who(r, 0).id, { x: 18, y: 8 }, low, { ...sight, terrain })).toBe(r);
  });
});

describe('the turns that follow', () => {
  it('2024: 6d6 thunder as their turn starts, and a save to be out of it as it ends', () => {
    const r = make(table('2024', 'Djinni', [{ x: 3, y: 8 }, { x: 10, y: 8 }, FAR]), '2024', { x: 10, y: 8 }, [1], low);
    const hurt = turnEdge(see(r, '2024'), r, who(r, 1).id, 'start', () => 0.5);
    expect(hp(r, '2024', 1) - hp(hurt, '2024', 1)).toBe(24);
    expect(held(turnEdge(see(hurt, '2024'), hurt, who(r, 1).id, 'end', low), '2024', 1)).toBe(true);
    expect(held(turnEdge(see(hurt, '2024'), hurt, who(r, 1).id, 'end', high), '2024', 1)).toBe(false);
  });

  it('2014: neither of those', () => {
    const r = make(table('2014', 'Djinni', [{ x: 3, y: 8 }, { x: 10, y: 8 }, FAR]), '2014', { x: 10, y: 8 }, [1], low);
    expect(hp(turnEdge(see(r, '2014'), r, who(r, 1).id, 'start', low), '2014', 1)).toBe(hp(r, '2014', 1));
    expect(held(turnEdge(see(r, '2014'), r, who(r, 1).id, 'end', high), '2014', 1)).toBe(true);
  });

  it('2014: falls apart when the djinni cannot see it, and 2024 does not', () => {
    for (const e of ['2014', '2024'] as const) {
      const r = make(table(e, 'Djinni', [{ x: 3, y: 8 }, { x: 10, y: 8 }, FAR]), e, { x: 10, y: 8 }, [1], low);
      const enc = activeEncounter(r);
      const blind = updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, conditions: ['blinded'] } : c)) });
      const after = settle(e, r, blind);
      expect(zones(after)).toHaveLength(e === '2014' ? 0 : 1);
      expect(held(after, e, 1)).toBe(e === '2024');
    }
  });
});

describe('getting somebody out', () => {
  const caught = (at2: Square) => make(table('2014', 'Djinni', [{ x: 3, y: 8 }, { x: 10, y: 8 }, at2]), '2014', { x: 10, y: 8 }, [1], low);

  it('puts whoever breaks free outside it', () => {
    const r = caught(FAR);
    const out = tearOut(see(r, '2014'), r, who(r, 1), undefined, high, sight);
    expect(held(out, '2014', 1)).toBe(false);
    expect(Math.max(Math.abs(who(out, 1).at!.x - 10), Math.abs(who(out, 1).at!.y - 8))).toBe(2);
    const not = tearOut(see(r, '2014'), r, who(r, 1), undefined, low, sight);
    expect(who(not, 1).at).toEqual({ x: 10, y: 8 });
    expect(held(not, '2014', 1)).toBe(true);
  });

  it('lets a friend do it, with their own check and their own action', () => {
    const near = caught({ x: 10, y: 8 });
    const enc = activeEncounter(near);
    const r = updateEncounter(near, placeCombatant(enc, who(near, 2).id, { x: 11, y: 8 }));
    expect(pullsFor(see(r, '2014'), who(r, 2)).map((p) => p.held.id)).toEqual([who(r, 1).id]);
    expect(pullsFor(see(r, '2014'), who(r, 0))).toEqual([]);
    const out = tearOut(see(r, '2014'), r, who(r, 2), who(r, 1), high, sight);
    expect(held(out, '2014', 1)).toBe(false);
    expect(log(out)).toContain('pulled out by Ünwyn');
    expect(out.entries[1].play.turn?.action).toBe(true);
    expect(out.entries[0].play.turn?.action ?? false).toBe(false);
  });

  it('is on the phone of whoever is beside them', () => {
    const near = caught({ x: 10, y: 8 });
    const r = updateEncounter(near, placeCombatant(activeEncounter(near), who(near, 2).id, { x: 11, y: 8 }));
    const me = who(r, 2) as Combatant & { kind: 'character' };
    const seat = { ...field, visible: null };
    const { deeds } = deedsFor(see(r, '2014'), seat, me, deriveBuild(r.entries[1].build), { action: true, bonus: true }, false);
    const deed = deeds.find((d) => d.id === 'pull-free')!;
    expect(deed.targets).toEqual([who(r, 1).id]);
    const out = doDeed(see(r, '2014'), seat, me, deed, who(r, 1), high);
    expect('lines' in out && out.lines).toEqual(['Ünwyn pulls Basher out of Whirlwind.']);
  });
});

describe('a 2014 dretch', () => {
  const gas = () => {
    const r = table('2014', 'Dretch', [{ x: 10, y: 8 }, { x: 11, y: 8 }, FAR]);
    const casting = zoneAbilityOf(act('2014', 'Dretch', 'Fetid'))!;
    return layCast(see(r, '2014'), r, who(r, 0).id, casting.label, casting.effect as ZoneCasting, { at: { x: 10, y: 8 }, angle: 0 }, [who(r, 1).id], low, undefined, field);
  };
  const start = (r: Roster, rng: () => number) => {
    const edged = settle('2014', r, turnEdge(see(r, '2014'), r, who(r, 1).id, 'start', rng));
    return settle('2014', edged, spellZoneEdge(see(edged, '2014'), edged, who(r, 1).id, 'start', rng));
  };

  it('poisons nobody until their turn starts in it, and asks for no concentration', () => {
    const r = gas();
    expect(held(r, '2014', 1, 'poisoned')).toBe(false);
    expect(who(r, 0)).not.toMatchObject({ concentratingOn: 'Fetid Cloud' });
    const sick = start(next(r), low);
    expect(held(sick, '2014', 1, 'poisoned')).toBe(true);
    expect(activeEncounter(sick).afflictions![0]).toMatchObject({ oneKind: true, noReactions: true });
  });

  it('lasts to the start of their next turn, in the cloud or out of it', () => {
    const sick = start(next(gas()), low);
    expect(held(turnEdge(see(sick, '2014'), sick, who(sick, 1).id, 'end', high), '2014', 1, 'poisoned')).toBe(true);
    const away = updateEncounter(sick, placeCombatant(activeEncounter(sick), who(sick, 1).id, { x: 20, y: 8 }));
    expect(held(settle('2014', sick, away), '2014', 1, 'poisoned')).toBe(true);
    expect(held(start(away, low), '2014', 1, 'poisoned')).toBe(false);
    expect(held(start(sick, low), '2014', 1, 'poisoned')).toBe(true);
    expect(held(start(sick, high), '2014', 1, 'poisoned')).toBe(false);
  });

  it('gives a second action away, as slow does', () => {
    const sick = start(next(gas()), low);
    const spent = settle('2014', sick, updatePlay(sick, 'c0', { ...sick.entries[0].play, turn: { ...sick.entries[0].play.turn, action: true } } as never));
    expect(spent.entries[0].play.turn?.bonusAction).toBe(true);
  });
});
