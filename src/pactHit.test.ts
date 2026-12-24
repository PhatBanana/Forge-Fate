import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant, turnKeyOf } from './encounter';
import type { MonsterCombatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { PlayState } from './play';
import type { Build } from './types';
import type { Rng } from './engine/dice';
import { dungeonFrom } from './engine/dungeon';
import { emptyBuild } from './engine/character';
import { lightingOf } from './fightSight';
import { loadHouseRules } from './houseRules';
import { strikesInto } from './fightStrike';
import { doPact, pactOffers } from './pactHit';
import type { PactDeed } from './pactHit';
import { strikeFor } from './rage';
import { rosterOf } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';

const ALL = ['pact-of-the-blade', 'thirsting-blade', 'eldritch-smite', 'lifedrinker'];

/** A Warlock of 9 on 5,5, whose turn it is, with one monster beside them. */
function duel(monster = 'ogre', play: Partial<PlayState> = {}, build: Partial<Build> = {}, change: Partial<MonsterCombatant> = {}): Roster {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 30 });
  enc = addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 });
  const [me, foe] = enc.combatants;
  enc = placeCombatant(placeCombatant(enc, me.id, { x: 5, y: 5 }), foe.id, { x: 6, y: 5 });
  enc = nextTurn(enc).encounter;
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 200, maxHp: 200, ...change } : c)) };
  const roster = updateEncounter(
    rosterOf({
      ...emptyBuild(),
      ruleset: '2024',
      classes: [{ classId: 'warlock', level: 9 }],
      baseScores: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 },
      weapons: { mainHandId: 'longsword', magicBonus: {} },
      classOptionIds: ALL,
      ...build,
    }),
    enc,
  );
  const entry = roster.entries[0];
  return updatePlay(roster, entry.id, { ...entry.play, ...play });
}

const foeOf = (r: Roster) => activeEncounter(r).combatants.find((c): c is MonsterCombatant => c.kind === 'monster')!;
const meOf = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'character') as { kind: 'character'; id: string; rosterId: string } & ReturnType<typeof activeEncounter>['combatants'][number];
const lost = (r: Roster) => 200 - foeOf(r).hp;
const playOf = (r: Roster) => r.entries[0].play;
const logOf = (r: Roster) => activeEncounter(r).log!.map((l) => l.text);
const ids = (r: Roster) => pactOffers(viewOf(r), meOf(r)).map((o) => o.id);

function swing(roster: Roster, rng: Rng, told: string[] = []): Roster {
  const view = viewOf(roster);
  const dungeon = dungeonFrom('x', 'small', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [] });
  const field = {
    sight: { dungeon, terrain: {}, elevation: {} },
    litAt: lightingOf(view.encounter, dungeon).litAt,
    houseRules: loadHouseRules(),
  };
  const me = meOf(roster);
  const ctx = view.buildOf(me.rosterId)!;
  return strikesInto(view, field, roster, { name: 'Vex', id: me.id }, [strikeFor(ctx, playOf(roster), ctx.attacks[0])], foeOf(roster), { tell: (l) => void told.push(l) }, rng);
}
const act = (roster: Roster, id: PactDeed, rng: Rng) => doPact(viewOf(roster), meOf(roster), id, rng);

/** 0.7 hits an ogre and does not crit; 0.99 crits; 0 misses. */
const HIT = () => 0.7;
const CRIT = () => 0.99;

describe('Lifedrinker in 2024', () => {
  it('adds its die to the first hit of a turn and not the second', () => {
    const told: string[] = [];
    const once = swing(duel(), HIT, told);
    // 1d10 -> 8, +3 Charisma, and 1d6 -> 5.
    expect(lost(once)).toBe(16);
    expect(told[0]).toContain('5 necrotic');
    expect(lost(swing(once, HIT)) - lost(once)).toBe(11);
  });

  it('picks a type the target does not shrug off', () => {
    // A zombie-like thing: fixtures differ, so the defence is found, not assumed.
    const r = duel('ogre');
    const view = viewOf(r);
    const ogre = view.monsterById('ogre')!;
    const proof = { ...view, monsterById: () => ({ ...ogre, immune: ['necrotic'], resist: ['psychic'] }) };
    const me = meOf(r);
    const ctx = view.buildOf(me.rosterId)!;
    const dungeon = dungeonFrom('x', 'small', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [] });
    const after = strikesInto(
      proof,
      { sight: { dungeon, terrain: {}, elevation: {} }, litAt: lightingOf(view.encounter, dungeon).litAt, houseRules: loadHouseRules() },
      r, { name: 'Vex', id: me.id }, [strikeFor(ctx, playOf(r), ctx.attacks[0])], foeOf(r), {}, HIT,
    );
    expect(logOf(after).join()).toContain('5 radiant (Lifedrinker)');
  });

  it('is there again on somebody else\'s turn, for an opportunity attack', () => {
    const once = swing(duel(), HIT);
    const theirs = updateEncounter(once, nextTurn(activeEncounter(once)).encounter);
    expect(lost(swing(theirs, HIT)) - lost(once)).toBe(16);
  });

  it('heals with a Hit Die, once, and only when hurt', () => {
    expect(ids(swing(duel(), HIT))).not.toContain('drain');
    const hit = swing(duel('ogre', { currentHp: 10 }), HIT);
    expect(ids(hit)).toContain('drain');
    const { roster } = act(hit, 'drain', HIT)!;
    // 1d8 -> 6, +2 Constitution.
    expect(playOf(roster).currentHp).toBe(18);
    expect(playOf(roster).hitDiceSpent).toEqual({ warlock: 1 });
    expect(ids(roster)).not.toContain('drain');
  });
});

describe('Lifedrinker in 2014', () => {
  it('is Charisma on every hit, and is not doubled by a critical', () => {
    const build = { ruleset: '2014' as const, classes: [{ classId: 'warlock' as const, level: 12 }], pactBoon: 'pact-of-the-blade', classOptionIds: ['lifedrinker'] };
    const once = swing(duel('ogre', {}, build), HIT);
    expect(logOf(once).join()).toContain('+ 3 necrotic');
    expect(logOf(swing(once, CRIT))[0]).toContain('+ 3 necrotic');
    expect(ids(once)).toEqual([]);
  });
});

describe('Eldritch Smite', () => {
  it('is offered after a hit, not before one or after a miss', () => {
    expect(ids(duel())).toEqual([]);
    expect(ids(swing(duel(), () => 0))).toEqual([]);
    expect(ids(swing(duel(), HIT))).toEqual(['smite', 'smite-prone']);
  });

  it('spends a pact slot for 1d8 and one more a slot level, once a turn', () => {
    const hit = swing(duel(), HIT);
    const { roster, line } = act(hit, 'smite', HIT)!;
    // Level 5 slots at 9th: 6d8, each a 6.
    expect(lost(roster) - lost(hit)).toBe(36);
    expect(line).toContain('36 force');
    expect(playOf(roster).pactSpent).toBe(1);
    expect(foeOf(roster).conditions).not.toContain('prone');
    expect(ids(roster)).toEqual([]);
    expect(ids(swing(roster, HIT))).toEqual([]);
  });

  it('doubles its dice on a critical, and can knock down', () => {
    const hit = swing(duel(), CRIT);
    const { roster } = act(hit, 'smite-prone', HIT)!;
    expect(lost(roster) - lost(hit)).toBe(72);
    expect(foeOf(roster).conditions).toContain('prone');
  });

  it('is not offered with no slot, to a corpse, or once the turn has gone', () => {
    expect(ids(swing(duel('ogre', { pactSpent: 2 }), HIT))).toEqual([]);
    expect(ids(swing(duel('ogre', {}, {}, { hp: 1 }), HIT))).toEqual([]);
    const hit = swing(duel(), HIT);
    const later = updateEncounter(hit, nextTurn(activeEncounter(hit)).encounter);
    expect(turnKeyOf(activeEncounter(later))).not.toBe(turnKeyOf(activeEncounter(hit)));
    expect(ids(later)).toEqual([]);
  });

  it('does not tell the players what was resisted', () => {
    const hit = swing(duel(), HIT);
    const view = viewOf(hit);
    const ogre = view.monsterById('ogre')!;
    const out = doPact({ ...view, monsterById: () => ({ ...ogre, resist: ['force'] }) }, meOf(hit), 'smite', HIT)!;
    expect(out.line).toContain('18 force');
    expect(out.line).not.toContain('resists');
    expect(logOf(out.roster)[0]).toContain('resists force');
  });
});

describe('the damage curve', () => {
  it('counts Lifedrinker every turn and the smite in the nova', () => {
    const dpr = (classOptionIds: string[]) => {
      const r = duel('ogre', {}, { classOptionIds });
      return viewOf(r).buildOf(r.entries[0].id)!.dpr;
    };
    const plain = dpr(ALL.slice(0, 2));
    const full = dpr(ALL);
    const labels = full.lines.map((l) => l.label);
    expect(labels).toEqual(expect.arrayContaining(['Lifedrinker 1d6', 'Eldritch Smite 6d8 (nova only)']));
    expect(full.nova - full.sustained).toBeGreaterThan(plain.nova - plain.sustained);
    expect(full.sustained).toBeGreaterThan(plain.sustained);
  });
});
