import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { MonsterCombatant } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import type { PlayState } from './play';
import type { Build, Ruleset } from './types';
import { dungeonFrom } from './engine/dungeon';
import { emptyBuild } from './engine/character';
import { lightingOf } from './fightSight';
import { loadHouseRules } from './houseRules';
import { opportunitySwing, strikesInto } from './fightStrike';
import { strikeFor } from './rage';
import { smiteOffers } from './divineSmite';
import { turnFor } from './seatActs';
import { rosterOf } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';

/** One character on 5,5 with a javelin, whose turn it is, an ogre so many squares off, and maybe a goblin beside them. */
function duel(squares: number, build: Partial<Build> = {}, play: Partial<PlayState> = {}, beside = false): Roster {
  const full = {
    ...emptyBuild(), ruleset: '2024' as Ruleset, classes: [{ classId: 'fighter' as const, level: 5 }],
    baseScores: { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 14 },
    weapons: { mainHandId: 'javelin', magicBonus: {} }, ...build,
  };
  const roster = rosterOf(full);
  let enc = addCharacter(emptyEncounter(), roster.entries[0].id, { initiative: 30 });
  enc = placeCombatant(enc, enc.combatants[0].id, { x: 5, y: 5 });
  const put = (id: string, x: number) => {
    enc = addMonster(enc, fixtureMonster(id), { rng: () => 0.5 });
    const added = enc.combatants.find((c) => c.kind === 'monster' && c.monsterId === id)!;
    enc = placeCombatant(enc, added.id, { x, y: 5 });
  };
  put('ogre', 5 + squares);
  if (beside) put('goblin', 4);
  enc = nextTurn(enc).encounter;
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' && c.monsterId === 'ogre' ? { ...c, hp: 300, maxHp: 300 } : c)) };
  const entry = roster.entries[0];
  return updatePlay(updateEncounter(roster, enc), entry.id, { ...entry.play, ...play });
}

function table(roster: Roster) {
  const view = viewOf(roster, roster.entries[0].build.ruleset);
  const dungeon = dungeonFrom('x', 'large', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 60, h: 25 }], corridors: [], doors: [], traps: [] });
  const { terrain = {}, elevation = {} } = view.encounter;
  const field = { sight: { dungeon, terrain, elevation }, litAt: lightingOf(view.encounter, dungeon).litAt, houseRules: loadHouseRules(), visible: null };
  const me = view.encounter.combatants.find((c) => c.kind === 'character')! as Extract<(typeof view.encounter.combatants)[number], { kind: 'character' }>;
  const foe = view.encounter.combatants.find((c): c is MonsterCombatant => c.kind === 'monster' && c.monsterId === 'ogre')!;
  const ctx = view.buildOf(me.rosterId)!;
  const strike = strikeFor(ctx, roster.entries[0].play, ctx.attacks[0]);
  return { view, field, me, foe, ctx, strike };
}

/** A hit that rolls the middle of every die. */
function swing(roster: Roster) {
  const { view, field, me, foe, strike } = table(roster);
  const out = strikesInto(view, field, roster, { name: 'Bo', id: me.id }, [strike], foe, {}, () => 0.7);
  const after = activeEncounter(out).combatants.find((c): c is MonsterCombatant => c.id === foe.id)!;
  return { out, lost: 300 - after.hp, log: activeEncounter(out).log!.map((l) => l.text).join('\n') };
}
const attackOf = (roster: Roster) => {
  const { view, field } = table(roster);
  return turnFor(view, field)!.attacks[0];
};
const raging = { rage: { rounds: 10 } } as Partial<PlayState>;
const barbarian = (ruleset: Ruleset): Partial<Build> => ({ ruleset, classes: [{ classId: 'barbarian', level: 5 }], defenses: { ...emptyBuild().defenses, armorId: 'none' } });

describe('a melee weapon thrown', () => {
  it('is a stab in reach and a throw past it', () => {
    expect(swing(duel(1)).log).toMatch(/Javelin \d/);
    expect(swing(duel(4)).log).toContain('Javelin, thrown');
  });

  it('has disadvantage past its normal range, and with somebody hostile at your elbow', () => {
    expect(swing(duel(6)).log).not.toContain('disadvantage');
    expect(swing(duel(8)).log).toMatch(/long range.*disadvantage|disadvantage.*long range/);
    expect(swing(duel(4, {}, {}, true)).log).toContain('disadvantage');
    expect(swing(duel(1, {}, {}, true)).log).not.toContain('disadvantage');
  });

  it('is thrown with one hand, whatever the grip', () => {
    const spear = { weapons: { mainHandId: 'spear', magicBonus: {} } };
    expect(table(duel(1, spear)).strike.damage[0].dice).toBe('1d8+3');
    expect(table(duel(1, spear)).strike.thrown?.damage?.[0].dice).toBe('1d6+3');
  });

  it('has the Thrown Weapon Fighting style only when it is thrown', () => {
    const styled = { classOptionIds: ['thrown-weapon-fighting'] };
    const { strike } = table(duel(1, styled));
    expect(strike.damage[0].dice).toBe('1d6+3');
    expect(strike.thrown?.damage?.[0].dice).toBe('1d6+5');
  });

  it('keeps Rage in 2024 and loses it in 2014', () => {
    expect(swing(duel(4, barbarian('2024'), raging)).log).toContain('Javelin, thrown (Rage +2)');
    expect(swing(duel(4, barbarian('2014'), raging)).log).not.toContain('Rage');
    expect(swing(duel(1, barbarian('2014'), raging)).log).toContain('Javelin (Rage +2)');
  });

  it('may be smitten with in 2024 and not in 2014, and both add the 11th level d8', () => {
    const paladin = (ruleset: Ruleset): Partial<Build> => ({ ruleset, classes: [{ classId: 'paladin', level: 11 }] });
    const offered = (r: Roster) => { const { out } = swing(r); const { view, me } = table(out); return smiteOffers(view, me).length; };
    expect(offered(duel(4, paladin('2024')))).toBeGreaterThan(0);
    expect(offered(duel(4, paladin('2014')))).toBe(0);
    expect(offered(duel(1, paladin('2014')))).toBeGreaterThan(0);
    expect(swing(duel(4, paladin('2014'))).log).toContain('radiant');
  });

  it('still answers somebody walking away', () => {
    const { view, me, strike } = table(duel(1));
    expect(opportunitySwing(view, me, () => [strike]).map((s) => s.range)).toEqual([{ reach: 5 }]);
  });

  it("is on the player's own list, with who it has to be thrown at", () => {
    expect(attackOf(duel(1)).thrown).toBeUndefined();
    const near = attackOf(duel(4));
    expect(near.targets).toHaveLength(1);
    expect(near.thrown).toEqual(near.targets);
    expect(near.far).toBeUndefined();
    expect(attackOf(duel(8)).far).toHaveLength(1);
    expect(attackOf(duel(25)).targets).toHaveLength(0);
    expect(attackOf(duel(4, {}, {}, true)).crowded).toBe(true);
    // Nobody to throw at but the one in reach, so nothing to warn of.
    expect(attackOf(duel(25, {}, {}, true)).crowded).toBeUndefined();
  });
});
