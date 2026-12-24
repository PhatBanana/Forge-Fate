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
import { bestCast, castPlanned, castReach } from './fightMonsterCast';
import { acOf, hpNowOf } from './fightFacts';
import { Unanswered } from './fightReact';
import { fixtureMonster, monsterFixture, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';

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
    const stopped = run(watched, () => 0.99, { react: (_c: unknown, _b: unknown, choices: { id: string }[]) => choices.at(-1)!.id })!;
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
