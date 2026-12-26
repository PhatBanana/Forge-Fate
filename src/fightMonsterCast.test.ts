import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { EncounterState, MonsterCombatant, Square } from './encounter';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { planTurn } from './engine/enemyTurn';
import type { Actor, Spot } from './engine/enemyTurn';
import { feetBetween } from './engine/enemyTurn';
import { routineOptions } from './engine/strikes';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { bestAlongside, bestBonus, bestCast, biteWorth, castPlanned, castReach, payMonsterCast, poisonOf, rechargeAtStart, roundsOf, turnsHeld } from './fightMonsterCast';
import { acOf, hpNowOf, sizeOf } from './fightFacts';
import { now } from './fightAfflictions';
import { Unanswered } from './fightReact';
import { fixtureMonster, monsterFixture, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster } from './data/monsters';

/** §206: what "Run it" casts. One open room, a caster at the west end. */
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const sight = { dungeon, terrain: {}, elevation: {} };
const table = (monster: string, at: Square[], friends: Square[] = [], change: (e: EncounterState) => EncounterState = (e) => e, self: Square = { x: 3, y: 8 }): Roster => {
  let enc = addMonster(emptyEncounter(), fixtureMonster(monster), { rng: () => 0.5 });
  for (const id of ['c0', 'c1'].slice(0, at.length)) enc = addCharacter(enc, id, { initiative: 5 });
  for (const _ of friends) enc = addMonster(enc, fixtureMonster('goblin'), { rng: () => 0.5 });
  const on = [self, ...at, ...friends];
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, on[i]);
  });
  const { encounter } = nextTurn({ ...enc, combatants: enc.combatants.map((c, i) => ({ ...c, initiative: 30 - i })) });
  return updateEncounter(rosterOf(fighter(), wizard()), change(encounter));
};
const mage = (r: Roster) => activeEncounter(r).combatants[0] as MonsterCombatant;
const alter = (to: Partial<MonsterCombatant>) => (enc: EncounterState): EncounterState => ({
  ...enc, combatants: enc.combatants.map((c, i) => (i || c.kind !== 'monster' ? c : { ...c, ...to })),
});
const around = ({ x, y }: Square, feet: number): Spot[] => {
  const out: Spot[] = [];
  for (let i = 0; i < 30; i++) {
    for (let j = 0; j < 16; j++) {
      const cost = feetBetween({ x, y }, { x: i, y: j });
      if (cost <= feet) out.push({ at: { x: i, y: j }, cost });
    }
  }
  return out;
};
const choose = (r: Roster, feet = 0) => {
  const v = viewOf(r);
  const party = v.encounter.combatants.filter((c) => c.kind === 'character').map((c) => c.id);
  return bestCast(v, sight, mage(r), party, around(mage(r).at!, feet));
};
const plan = (r: Roster, feet = 30) => {
  const v = viewOf(r);
  const actors: Actor[] = v.encounter.combatants.map((c) => ({
    id: c.id, name: c.kind === 'monster' ? c.label : c.rosterId, side: c.kind === 'monster' ? 'foe' : 'party', at: c.at, hp: hpNowOf(v, c), ac: acOf(v, c) ?? 10,
  }));
  const self = mage(r);
  return planTurn({
    self: actors[0], actors, options: routineOptions(fixtureMonster(self.monsterId)), budget: { base: feet, dash: feet * 2 },
    candidates: around(self.at!, feet * 2).map((s) => s.at), priceOf: (at) => feetBetween(self.at!, at),
    castFrom: (spots) => bestCast(v, sight, self, actors.filter((a) => a.side === 'party').map((a) => a.id), spots),
  });
};
const field = { sight, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const slots = (...gone: number[]) => Object.fromEntries(gone.map((n) => [`${['', '1st', '2nd', '3rd', '4th', '5th'][n]}-level slots`, 9]));

describe('what a mage casts', () => {
  it('its biggest, on everybody it reaches, and says so', () => {
    const p = plan(table('mage', [{ x: 9, y: 8 }, { x: 10, y: 8 }]));
    expect(p.cast).toMatchObject({ spellId: 'cone-of-cold', level: 5, left: 1, cost: 0 });
    expect(p.cast!.targetIds).toHaveLength(2);
    expect(p.move).toBeUndefined();
    expect(p.reason).toMatch(/^Casts Cone of Cold on c0 and c1 \(level 5, 1 left\)/);
  });

  it('a fireball between two of them once the cone is gone', () => {
    const cast = choose(table('mage', [{ x: 12, y: 5 }, { x: 18, y: 5 }], [], alter({ usesSpent: slots(4, 5) })))!;
    expect(cast.spellId).toBe('fireball');
    expect(cast.targetIds).toHaveLength(2);
  });

  it('nothing over its own side or itself', () => {
    // A goblin beside each of them: every ball and cone that finds one finds it too.
    const crowd = choose(table('mage', [{ x: 12, y: 8 }], [{ x: 11, y: 8 }, { x: 13, y: 8 }, { x: 12, y: 9 }, { x: 12, y: 7 }], alter({ usesSpent: slots(5) })), 30)!;
    const inIt = (r: { placed?: { at: Square } }) => r.placed;
    expect(inIt(crowd)).toBeUndefined();
    expect(['fire-bolt', 'magic-missile']).toContain(crowd.spellId);
    const close = choose(table('mage', [{ x: 5, y: 8 }], [], alter({ usesSpent: slots(4, 5) })))!;
    if (close.placed) expect(feetBetween(close.placed.at, { x: 3, y: 8 })).toBeGreaterThan(20);
  });

  it('what is left: a cantrip with no slots, and nothing in a Silence', () => {
    const r = table('mage', [{ x: 9, y: 8 }], [], alter({ usesSpent: slots(1, 2, 3, 4, 5) }));
    expect(choose(r)).toMatchObject({ spellId: 'fire-bolt' });
    expect(choose(r)!.level).toBeUndefined();
    const hush = updateEncounter(r, {
      ...activeEncounter(r),
      zones: [{ id: 'z', label: 'Silence', shape: 'sphere', at: { x: 3, y: 8 }, feet: 5, angle: 0, tint: 0, effect: { silences: true } }],
    } as EncounterState);
    expect(choose(hush)).toBeNull();
    // It steps out of it to speak.
    expect(choose(hush, 30)!.cost).toBe(10);
  });

  it('walks to where it can see them, and holds what it already holds', () => {
    expect(choose(table('mage', [{ x: 29, y: 8 }], [], alter({ usesSpent: slots(4, 5) })))).toMatchObject({ cost: 0 });
    const far = choose(table('priest', [{ x: 18, y: 8 }], [], alter({ usesSpent: slots(1, 2, 3) })), 30);
    expect(far).toMatchObject({ spellId: 'sacred-flame', cost: 15 });
  });

  it('a cheap swing before a slot, when either would drop them', () => {
    const r = table('mage', [{ x: 4, y: 8 }]);
    const { entries } = r;
    const dying = { ...r, entries: entries.map((e, i) => (i ? e : { ...e, play: { ...e.play, currentHp: 1 } })) };
    const p = plan(dying);
    expect(p.cast).toBeUndefined();
    expect(p.strikes[0].label).toMatch(/Dagger/);
  });

  it('through no wall, not even from inside it', () => {
    const wall = Object.fromEntries(Array.from({ length: 16 }, (_, y) => [`10,${y}`, 'wall' as const]));
    for (const who of ['mage', 'lich', 'priest']) {
      const r = table(who, [{ x: 12, y: 8 }]);
      const v = viewOf(r);
      expect(bestCast(v, { ...sight, terrain: wall }, mage(r), [v.encounter.combatants[1].id], around({ x: 3, y: 8 }, 30)), who).toBeNull();
    }
    const near = Object.fromEntries(Array.from({ length: 16 }, (_, y) => [`4,${y}`, 'wall' as const]));
    const r = table('lich', [{ x: 5, y: 8 }]);
    const v = viewOf(r);
    expect(bestCast(v, { ...sight, terrain: near }, mage(r), [v.encounter.combatants[1].id], [{ at: { x: 3, y: 8 }, cost: 0 }])).toBeNull();
  });

  it('says who else is in it, down and out of its reckoning', () => {
    const r = table('mage', [{ x: 12, y: 8 }, { x: 13, y: 8 }]);
    const v = viewOf(r);
    const [, a, b] = v.encounter.combatants;
    expect(bestCast(v, sight, mage(r), [a.id], around({ x: 3, y: 8 }, 0))).toMatchObject({ targetIds: [a.id], also: [b.id] });
    const actors: Actor[] = [mage(r), a, b].map((c, i) => ({ id: c.id, name: ['Mage', 'Ann', 'Bo'][i], side: i ? 'party' : 'foe', at: c.at, hp: i === 2 ? 0 : 30, ac: 12 }));
    const said = planTurn({ self: actors[0], actors, options: [], budget: { base: 0, dash: 0 }, candidates: [], priceOf: () => null, castFrom: (s) => bestCast(v, sight, mage(r), [a.id], s) });
    expect(said.reason).toMatch(/on Ann .*\. Bo, down or hidden, would be caught in it too\.$/);
  });

  it('is counted in the danger wash', () => {
    const r = table('mage', []);
    expect(castReach(viewOf(r), mage(r)))
      // Ice Storm: 300 feet and the 20 it bursts over.
      .toBe(320);
    const goblin = table('goblin', []);
    expect(castReach(viewOf(goblin), mage(goblin))).toBe(0);
  });
});

describe('the plan, done', () => {
  const run = (r: Roster, rng = () => 0.5, over = {}) => castPlanned(viewOf(r), r, mage(r).id, choose(r)!, { ...field, ...over }, rng);

  it('spends the slot and the action, and hurts them both', () => {
    const r = table('mage', [{ x: 9, y: 8 }, { x: 10, y: 8 }]);
    const next = run(r)!;
    expect(mage(next)).toMatchObject({ actionSpent: true, usesSpent: { '5th-level slots': 1 } });
    expect(next.entries.every((e) => e.play.currentHp !== null)).toBe(true);
    expect(activeEncounter(next).log!.map((l) => l.text).join('\n')).toMatch(/Mage casts Cone of Cold \(level 5\)/);
  });

  it('every dart at one of them', () => {
    const r = table('mage', [{ x: 9, y: 8 }], [], alter({ usesSpent: slots(2, 3, 4, 5) }));
    const cast = { ...choose(r)!, spellId: 'magic-missile', placed: undefined };
    const next = castPlanned(viewOf(r), r, mage(r).id, cast, field, () => 0.5)!;
    expect(activeEncounter(next).log!.filter((l) => /Magic Missile:/.test(l.text) || /— Magic Missile/.test(l.text))).toHaveLength(3);
  });

  it('stops at the dart that drops them', () => {
    const base = table('mage', [{ x: 9, y: 8 }]);
    const r = { ...base, entries: base.entries.map((e, i) => (i ? e : { ...e, play: { ...e.play, currentHp: 1 } })) };
    const next = castPlanned(viewOf(r), r, mage(r).id, { ...choose(r)!, spellId: 'magic-missile', placed: undefined }, field, () => 0.5)!;
    expect(next.entries[0].play).toMatchObject({ currentHp: 0, deathSaves: { failures: 0 } });
  });

  it('is asked about like any other, and spends nothing on nobody', () => {
    const r = table('mage', [{ x: 9, y: 8 }]);
    const gone = { ...choose(r)!, targetIds: ['nobody'] };
    expect(castPlanned(viewOf(r), r, mage(r).id, gone, field, () => 0.5)).toBeNull();
    const counter = { ...wizard(), classes: [{ classId: 'sorcerer' as const, level: 9 }], spellIds: ['counterspell'], preparedIds: [], weapons: { magicBonus: {} }, defenses: { ...wizard().defenses, shield: false } };
    const watched = { ...r, entries: r.entries.map((e, i) => (i ? e : { ...e, build: counter })) };
    expect(() => run(watched, () => 0.5, { react: (...a: ConstructorParameters<typeof Unanswered>) => { throw new Unanswered(...a); } })).toThrow(Unanswered);
    // §214: the mage is asked to stop that in turn, and lets it go.
    const stopped = run(watched, () => 0.99, { react: (_c: unknown, b: { label: string }, choices: { id: string }[]) => (b.label === 'Counterspell' ? null : choices.at(-1)!.id) })!;
    expect(stopped.entries[0].play.currentHp).toBeNull();
    expect(mage(stopped).usesSpent).toEqual({ '5th-level slots': 1 });
  });

  it('every caster in the book finds something or nothing, quickly', () => {
    const slow: string[] = [];
    for (const m of monsterFixture.values()) {
      const r = table(m.id, [{ x: 9, y: 8 }, { x: 12, y: 6 }], [{ x: 11, y: 8 }]);
      const began = performance.now();
      const cast = choose(r, 30);
      if (performance.now() - began > 400) slow.push(`${m.id} ${performance.now() - began}`);
      if (cast) expect(castPlanned(viewOf(r), r, mage(r).id, cast, field, () => 0.5), m.id).not.toBeNull();
    }
    expect(slow).toEqual([]);
  });
});

/** §207: the same, for what comes out of a dragon. */
describe('a breath', () => {
  const blocks2024 = (fixture2024 as unknown as { records: Monster[] }).records;
  const breath = (id: string, party: Square[] = [{ x: 9, y: 8 }, { x: 10, y: 8 }], friends: Square[] = [], to: Partial<MonsterCombatant> = {}) => {
    const r = table(id, party, friends, alter(to));
    return { r, cast: choose(r) };
  };

  it('is taken when it does more than the claws, and spent', () => {
    const { r, cast } = breath('adult-red-dragon');
    expect(cast).toMatchObject({ ability: 'Fire Breath', label: 'Fire Breath', recharge: 'Recharge 5-6' });
    expect(cast!.spellId).toBeUndefined();
    expect(cast!.targetIds).toHaveLength(2);
    expect(plan(r).reason).toMatch(/^(Moves \d+ ft and uses|Uses) Fire Breath on c0 and c1 \(recharge 5-6\)/);
    const next = castPlanned(viewOf(r), r, mage(r).id, cast!, field, () => 0.5)!;
    expect(mage(next)).toMatchObject({ actionSpent: true, recharge: { 'Fire Breath': false } });
    expect(next.entries.every((e) => e.play.currentHp !== null)).toBe(true);
    expect(choose(next)?.label).not.toBe('Fire Breath');
    expect(castPlanned(viewOf(next), next, mage(next).id, cast!, field, () => 0.5)).toBeNull();
    // It may be back by its next turn, so the wash still shows it.
    expect(castReach(viewOf(next), mage(next))).toBe(60);
  });

  it('goes round its own side', () => {
    // What is left is its Frightful Presence, which is only for those it chooses (§252).
    const { cast } = breath('adult-red-dragon', [{ x: 9, y: 8 }], [{ x: 8, y: 8 }, { x: 9, y: 7 }, { x: 9, y: 9 }]);
    expect(cast).toMatchObject({ label: 'Frightful Presence', targetIds: [expect.any(String)], leaves: ['frightened'] });
  });

  it('is one of a metallic dragon’s two, and spends both', () => {
    const { r, cast } = breath('adult-gold-dragon');
    expect(cast).toMatchObject({ ability: 'Breath Weapons', label: 'Fire Breath' });
    const next = castPlanned(viewOf(r), r, mage(r).id, cast!, field, () => 0.5)!;
    expect(mage(next).recharge).toEqual({ 'Breath Weapons': false });
    expect(activeEncounter(next).log!.map((l) => l.text).join()).toMatch(/uses Fire Breath\./);
  });

  it('comes back on its die, at the start of a turn', () => {
    const spent = breath('adult-red-dragon', undefined, undefined, { recharge: { 'Fire Breath': false } }).r;
    const at = (d6: number) => rechargeAtStart(viewOf(spent), spent, mage(spent).id, () => (d6 - 0.5) / 6);
    expect(mage(at(4)).recharge).toEqual({ 'Fire Breath': false });
    expect(activeEncounter(at(4)).log!.map((l) => l.text).join()).toMatch(/rolls recharge for Fire Breath: 4 — not yet/);
    expect(mage(at(5)).recharge).toEqual({ 'Fire Breath': true });
    const ready = breath('adult-red-dragon').r;
    expect(rechargeAtStart(viewOf(ready), ready, mage(ready).id, () => 0)).toBe(ready);
  });

  it('leaves the ones that want a hand, and lets "each enemy" miss its friends', () => {
    const picks = (id: string, friends: Square[] = []) => {
      const block = blocks2024.find((m) => m.id === `2024:${id}`)!;
      const r = table('goblin', [{ x: 5, y: 8 }], friends);
      const v = { ...viewOf(r, '2024'), monsterById: () => block };
      const c = mage(r);
      return { r, v, cast: bestCast(v, sight, c, [v.encounter.combatants[1].id], [{ at: c.at!, cost: 0 }]) };
    };
    for (const id of ['gelatinous-cube', 'sphinx-of-valor', 'water-elemental']) expect(picks(id).cast, id).toBeNull();
    expect(picks('giant-ape').cast).toMatchObject({ label: 'Boulder Toss' });
    const { r, v, cast } = picks('rakshasa', [{ x: 4, y: 8 }]);
    expect(cast).toMatchObject({ label: 'Baleful Command' });
    const next = castPlanned(v, r, mage(r).id, cast!, field, () => 0.1)!;
    expect(next.entries[0].play.currentHp).not.toBeNull();
    const pal = activeEncounter(next).combatants[2] as MonsterCombatant;
    expect(pal.hp).toBe(pal.maxHp);
  });

  it('is not wasted on whoever has shaken it off, and its dice leave them alone', () => {
    const block = blocks2024.find((m) => m.id === '2024:ghost')!;
    const r = table('goblin', [{ x: 5, y: 8 }]);
    const seen = (on: Roster) => ({ ...viewOf(on, '2024'), monsterById: () => block });
    const pick = (on: Roster) => bestCast(seen(on), sight, mage(on), [activeEncounter(on).combatants[1].id], [{ at: mage(on).at!, cost: 0 }]);
    const visage = pick(r)!;
    expect(visage.label).toBe('Horrific Visage');
    const saved = castPlanned(seen(r), r, mage(r).id, visage, field, () => 0.99)!;
    expect(activeEncounter(saved).shaken).toHaveLength(1);
    expect(pick(saved)).toBeNull();
    const again = castPlanned(seen(saved), saved, mage(saved).id, visage, field, () => 0.01)!;
    expect(again.entries).toEqual(saved.entries);
    expect(activeEncounter(again).log!.map((l) => l.text).join()).toMatch(/has shaken off Horrific Visage/);
  });

  it('is found on every block that has one with dice', () => {
    for (const [ruleset, blocks] of [['2014', [...monsterFixture.values()]], ['2024', blocks2024]] as const) {
      for (const block of blocks) {
        if (!block.actions.some((a) => /breath/i.test(a.name) && /\d+d\d+\)? \w+ damage|\d+d\d+\) \w+ damage/i.test(a.desc))) continue;
        const r = table('goblin', [{ x: 5, y: 8 }]);
        const v = { ...viewOf(r, ruleset), monsterById: () => ({ ...block, traits: [], actions: block.actions.filter((a) => /breath/i.test(a.name)) }) };
        const cast = bestCast(v, sight, mage(r), [v.encounter.combatants[1].id], [{ at: { x: 3, y: 8 }, cost: 0 }]);
        // The half-dragon's is of the type its owner chose, which the block does not say.
        if (block.id !== '2024:half-dragon' && !/Weakening/.test(cast?.label ?? '')) expect(cast?.label, block.id).toMatch(/Breath/);
      }
    }
  });
});

/** §246: a save against one creature, and what goes with an attack. */
describe('a round with something else in it', () => {
  const blocks = (fixture2024 as unknown as { records: Monster[] }).records;
  /** A 5.2 block in the goblin's place, at (3, 8). */
  const as = (id: string, at: Square[], change?: (e: EncounterState) => EncounterState, friends: Square[] = []) => {
    const block = blocks.find((m) => m.id === `2024:${id}`)!;
    const r = table('goblin', at, friends, (e) => {
      const big = alter({ hp: 200, maxHp: 200 })(e);
      return change ? change(big) : big;
    });
    const v = { ...viewOf(r, '2024'), monsterById: (which: string) => (which === mage(r).monsterId ? block : undefined) };
    const party = v.encounter.combatants.filter((c) => c.kind === 'character').map((c) => c.id);
    const actors: Actor[] = v.encounter.combatants.map((c) => ({
      id: c.id, name: c.kind === 'monster' ? c.label : c.rosterId, side: c.kind === 'monster' ? 'foe' : 'party', at: c.at, hp: c.kind === 'monster' ? 200 : 150, ac: acOf(v, c) ?? 10,
    }));
    const run = (feet = 30, swaps = true) => planTurn({
      self: actors[0], actors, options: roundsOf(block), budget: { base: feet, dash: feet * 2 },
      candidates: around({ x: 3, y: 8 }, feet * 2).map((s) => s.at), priceOf: (to) => feetBetween({ x: 3, y: 8 }, to),
      castFrom: (spots) => bestCast(v, sight, mage(r), party, spots),
      ...(swaps ? { alongside: (spot: Spot) => bestAlongside(v, sight, mage(r), party, spot) } : {}),
      bites: (strike, foe) => biteWorth(v, v.encounter.combatants.find((c) => c.id === foe)!, strike),
    });
    const cast = (feet = 0) => bestCast(v, sight, mage(r), party, around({ x: 3, y: 8 }, feet));
    return { r, v, run, cast };
  };

  it('points a save at the one it is best on, within its reach', () => {
    expect(as('kraken', [{ x: 20, y: 8 }]).cast()).toMatchObject({ label: 'Lightning Strike', targetIds: [expect.any(String)] });
    expect(as('kraken', [{ x: 28, y: 8 }]).cast()).toBeNull();
    expect(as('gladiator', [{ x: 5, y: 8 }]).cast()).toBeNull();
    expect(as('gladiator', [{ x: 5, y: 8 }]).cast(30)).toMatchObject({ label: 'Shield Bash', cost: 5, holds: true });
  });

  it('squeezes nobody too big for it', () => {
    // The other one in reach is a behir too, and Huge.
    const { r, v } = as('behir', [{ x: 4, y: 8 }], alter({ recharge: { 'Lightning Breath': false } }), [{ x: 2, y: 8 }]);
    const [, person, other] = v.encounter.combatants;
    const on = (id: string) => bestCast(v, sight, mage(r), [id], [{ at: { x: 3, y: 8 }, cost: 0 }]);
    expect(sizeOf(v, other)).toBe('Huge');
    expect(on(person.id)).toMatchObject({ label: 'Constrict', holds: true });
    expect(on(other.id)).toBeNull();
  });

  it('walks right up to somebody to bite and squeeze them, squeeze first', () => {
    const { r, v, run } = as('behir', [{ x: 5, y: 8 }], alter({ recharge: { 'Lightning Breath': false } }));
    const p = run();
    expect(p.strikes.map((s) => s.label)).toEqual(['Bite']);
    expect(p.cast).toMatchObject({ label: 'Constrict', holds: true });
    expect(p.move).toMatchObject({ cost: 5 });
    expect(p.reason).toMatch(/^Closes 5 ft on c0 and attacks — Bite, and uses Constrict on c0\. A failed save leaves them /);
    const near = updateEncounter(r, placeCombatant(activeEncounter(r), mage(r).id, p.move!.to));
    const next = castPlanned(now(v, near), near, mage(r).id, p.cast!, field, () => 0.01)!;
    expect(next.entries[0].play.currentHp).not.toBeNull();
    expect(activeEncounter(next).log!.map((l) => l.text).join()).toMatch(/uses Constrict/);
  });

  it('gives up the claw for the breath, and no attack for less than it is worth', () => {
    const p = as('chimera', [{ x: 4, y: 8 }]).run();
    expect(p.strikes.map((s) => s.label).sort()).toEqual(['Bite', 'Ram']);
    expect(p.cast).toMatchObject({ label: 'Fire Breath', cost: 0 });
    expect(p.reason).toMatch(/2 attacks, and uses Fire Breath on c0/);
    const spent = as('chimera', [{ x: 4, y: 8 }], alter({ recharge: { 'Fire Breath': false } })).run();
    expect(spent.cast).toBeUndefined();
    expect(spent.strikes).toHaveLength(3);
    // 9 against 11: the spear is better than the shield.
    const spears = as('gladiator', [{ x: 4, y: 8 }]).run();
    expect(spears.cast).toBeUndefined();
    expect(spears.strikes).toHaveLength(3);
  });

  it('has nothing to swap when it is held to one attack', () => {
    expect(as('chimera', [{ x: 4, y: 8 }]).run(30, false)).not.toMatchObject({ strikes: [{}, {}], cast: {} });
  });

  it('fires rays worse with somebody at its elbow', () => {
    const dealt = (at: Square) => {
      const { r, v } = as('adult-red-dragon', [at]);
      return bestCast(v, sight, mage(r), [v.encounter.combatants[1].id], [{ at: { x: 3, y: 8 }, cost: 0 }], (_, label) => label === 'Scorching Ray')!.dealt;
    };
    expect(dealt({ x: 4, y: 8 })).toBeLessThan(dealt({ x: 9, y: 8 }));
  });

  it('counts the poison of a bite, by the chance of the save', () => {
    const r = table('giant-spider', [{ x: 4, y: 8 }]);
    const v = viewOf(r);
    const [bite] = roundsOf(fixtureMonster('giant-spider')).flat().filter((s) => s.label === 'Bite');
    const worth = biteWorth(v, v.encounter.combatants[1], bite);
    // 2d8, half on a save: somewhere between half of 9 and all of it.
    expect(worth).toBeGreaterThan(4.5);
    expect(worth).toBeLessThan(9);
    // §252: and the forecast has the same number, once for each attack that has any.
    expect(poisonOf(v, fixtureMonster('giant-spider'), [v.encounter.combatants[1]])).toEqual({ monster: fixtureMonster('giant-spider'), poison: { Bite: worth } });
    expect(poisonOf(v, fixtureMonster('goblin'), [v.encounter.combatants[1]])).toEqual({ monster: fixtureMonster('goblin') });
    const [plain] = roundsOf(fixtureMonster('goblin')).flat();
    expect(biteWorth(v, v.encounter.combatants[1], plain)).toBe(0);
  });
});

/** §214: the one spell a 5.2 stone golem has, on a recharge. */
describe('a spell that recharges', () => {
  it('spends its charge, and is not cast again without it', () => {
    const golem = (fixture2024 as unknown as { records: Monster[] }).records.find((m) => m.id === '2024:stone-golem')!;
    let enc = addMonster(emptyEncounter(), golem, { rng: () => 0.5 });
    enc = nextTurn(addCharacter(enc, 'c0', { initiative: 5 })).encounter;
    const roster = updateEncounter(rosterOf(fighter()), enc);
    const cast = (r: Roster) => payMonsterCast(
      { ...viewOf(r, '2024'), monsterById: () => golem }, r,
      { id: activeEncounter(r).combatants.find((c) => c.kind === 'monster')!.id, ability: 'Slow', spellId: 'slow', slot: 'bonusActionSpent' }, field, () => 0.5,
    );
    const first = cast(roster)!;
    expect(first.casting?.effect.kind).toBe('save');
    expect(activeEncounter(first.roster).combatants.find((c) => c.kind === 'monster')).toMatchObject({ recharge: { Slow: false }, bonusActionSpent: true });
    expect(cast(first.roster)).toBeNull();
  });
});

/** §252: what costs somebody their turn, and what puts its own side back up. */
describe('holding and healing', () => {
  const blocks = (fixture2024 as unknown as { records: Monster[] }).records;
  const party = (r: Roster) => activeEncounter(r).combatants.filter((c) => c.kind === 'character').map((c) => c.id);
  const as = (id: string, at: Square[], friends: Square[] = [], change?: (e: EncounterState) => EncounterState) => {
    const block = blocks.find((m) => m.id === `2024:${id}`)!;
    const r = table('goblin', at, friends, change);
    const seen = (on: Roster) => ({ ...viewOf(on, '2024'), monsterById: (which: string) => (which === mage(on).monsterId ? block : fixtureMonster('orc')) });
    return { r, seen, v: seen(r) };
  };

  it('counts the turns a failed save is likely to cost them', () => {
    const hold = { save: 'wis' as const, conditions: ['paralyzed' as const], concentration: false };
    // A half chance, saved again at the end of each turn: 1/2 + 1/4 + 1/8.
    expect(turnsHeld({ ...hold, repeat: 'end' }, ['paralyzed'], [], 0.5)).toBeCloseTo(0.875);
    // No second save, and no further off than three rounds.
    expect(turnsHeld({ ...hold, rounds: 10 }, ['paralyzed'], [], 0.5)).toBeCloseTo(1.5);
    expect(turnsHeld({ ...hold, rounds: 1 }, ['paralyzed'], [], 0.5)).toBeCloseTo(0.5);
    // Hit once and it is over.
    expect(turnsHeld({ ...hold, onDamage: 'ends' }, ['paralyzed'], [], 0.5)).toBeCloseTo(0.5);
    // A third of a turn when it only spoils their aim, and nothing twice over.
    expect(turnsHeld({ ...hold, rounds: 1 }, ['frightened'], [], 0.9)).toBeCloseTo(0.3);
    expect(turnsHeld({ ...hold, rounds: 1 }, ['frightened'], ['paralyzed'], 0.9)).toBe(0);
    expect(turnsHeld({ ...hold, rounds: 1 }, ['prone'], [], 0.9)).toBe(0);
    // §264: slowed is a third too, and nothing more to somebody already slowed.
    const slow = { ...hold, conditions: [], rounds: 1, oneAttack: true as const };
    expect(turnsHeld(slow, [], [], 0.9)).toBeCloseTo(0.3);
    expect(turnsHeld(slow, [], [], 0.9, 1 / 3)).toBe(0);
    expect(turnsHeld({ ...slow, oneAttack: undefined }, [], [], 0.9)).toBe(0);
  });

  it('casts Hold Person where it beats a cantrip, and not twice on one of them', () => {
    const r = table('priest', [{ x: 5, y: 8 }]);
    const who = [...monsterFixture.values()].find((m) => /hold person/i.test(JSON.stringify([...m.traits, ...m.actions])))!;
    const seen = (on: Roster) => ({ ...viewOf(on), monsterById: () => who });
    const only = (on: Roster) => bestCast(seen(on), sight, mage(on), party(on), [{ at: mage(on).at!, cost: 0 }], (_, label) => label === 'Hold Person');
    const cast = only(r)!;
    expect(cast).toMatchObject({ spellId: 'hold-person', leaves: ['paralyzed'], kills: 0 });
    expect(cast.dealt).toBeGreaterThan(0);
    const held = castPlanned(seen(r), r, mage(r).id, cast, field, () => 0.01)!;
    expect(mage(held).concentratingOn).toBe('Hold Person');
    const free = updateEncounter(held, alter({ concentratingOn: undefined })(activeEncounter(held)));
    expect(only(held)).toBeNull();
    expect(only(free)).toBeNull();
  });

  it('breathes a silver dragon\u2019s paralyzing breath when that is worth more', () => {
    const r = table('adult-silver-dragon', [{ x: 9, y: 8 }, { x: 10, y: 8 }]);
    const cast = bestCast(viewOf(r), sight, mage(r), party(r), [{ at: mage(r).at!, cost: 0 }], (_, label) => label === 'Paralyzing Breath')!;
    expect(cast).toMatchObject({ ability: 'Breath Weapons', leaves: ['paralyzed'] });
    expect(cast.targetIds).toHaveLength(2);
    expect(Object.values(cast.held!).every((n) => n > 0)).toBe(true);
  });

  it('gazes with its bonus action and still has its action', () => {
    const { r, v } = as('medusa', [{ x: 6, y: 8 }]);
    const gaze = bestBonus(v, sight, mage(r), party(r), { at: mage(r).at!, cost: 0 })!;
    expect(gaze).toMatchObject({ label: 'Petrifying Gaze', bonus: true, leaves: ['restrained'] });
    const next = castPlanned(v, r, mage(r).id, gaze, field, () => 0.01)!;
    expect(mage(next)).toMatchObject({ bonusActionSpent: true });
    expect(mage(next).actionSpent).toBeFalsy();
    // A bonus action is never what it does with its action.
    expect(bestCast(v, sight, mage(r), party(r), [{ at: mage(r).at!, cost: 0 }])?.label).not.toBe('Petrifying Gaze');
  });

  it('screeches with another demon in it, and not with a goblin', () => {
    const near: Square[] = [{ x: 5, y: 8 }];
    const vrock = (friend: string) => {
      const r = table('vrock', near, [{ x: 3, y: 9 }]);
      const v = viewOf(r);
      const pal = activeEncounter(r).combatants[2] as MonsterCombatant;
      const on = { ...v, monsterById: (id: string) => fixtureMonster(id === pal.monsterId ? friend : 'vrock') };
      return bestCast(on, sight, mage(r), party(r), [{ at: mage(r).at!, cost: 0 }], (_, label) => label === 'Stunning Screech');
    };
    expect(vrock('hezrou')).toMatchObject({ label: 'Stunning Screech', leaves: ['stunned'] });
    expect(vrock('goblin')).toBeNull();
  });

  it('heals whoever is worst off at half or below, and nobody above it', () => {
    const hurt = (hp: number) => {
      const r = table('priest', [{ x: 25, y: 8 }], [{ x: 4, y: 8 }], (e) => ({
        ...e, combatants: e.combatants.map((c, i) => (i === 2 && c.kind === 'monster' ? { ...c, hp, maxHp: 40 } : c)),
      }));
      const [healer] = [...monsterFixture.values()].filter((m) => /cure wounds/i.test(JSON.stringify([...m.traits, ...m.actions])));
      const v = { ...viewOf(r), monsterById: () => healer };
      return { r, v, cast: bestCast(v, sight, mage(r), party(r), [{ at: mage(r).at!, cost: 0 }], (_, label) => label === 'Cure Wounds') };
    };
    expect(hurt(30).cast).toBeNull();
    const { r, v, cast } = hurt(5);
    const pal = activeEncounter(r).combatants[2];
    expect(cast).toMatchObject({ spellId: 'cure-wounds', targetIds: [pal.id], kills: 0, expected: {} });
    const next = castPlanned(v, r, mage(r).id, cast!, field, () => 0.5)!;
    expect((activeEncounter(next).combatants[2] as MonsterCombatant).hp).toBeGreaterThan(5);
  });
});
