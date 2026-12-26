import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, placeCombatant } from './encounter';
import type { MonsterCombatant, Square } from './encounter';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { deflectOf } from './engine/deflect';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { rechargeAtStart } from './fightMonsterCast';
import { strikesInto } from './fightStrike';
import type { Blow, Choice } from './fightReact';
import type { Strike } from './engine/strikes';
import type { Build, Ruleset } from './types';
import { setTurnSlot } from './play';
import { charOf, fixtureMonster, monsterFixture, monsterOf, viewOf } from './test/fight';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster } from './data/monsters';
import { buildOf, rosterOf } from './test/factories';

/** §247. Something swings at them, and they swing back. */
const dungeon = generateDungeon('x', { rooms: 0, width: 16, height: 8 });
const table = (build: Build, monster: Monster, at: Square = { x: 4, y: 3 }): Roster => {
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 5 });
  enc = addMonster(enc, monster, { rng: () => 0.5 });
  const [c, m] = enc.combatants;
  return updateEncounter(rosterOf(build), placeCombatant(placeCombatant(enc, c.id, { x: 3, y: 3 }), m.id, at));
};
const dice = (...rolls: [number, number][]) => () => {
  const [face, of] = rolls.shift() ?? [1, 1];
  return (face - 0.5) / of;
};
const claw = (over: Partial<Strike> = {}): Strike => ({
  label: 'Claw', toHit: 5, damage: [{ dice: '1d8+1', type: 'slashing' }], range: { reach: 5 }, ...over,
});
const arrow = (over: Partial<Strike> = {}) =>
  claw({ label: 'Arrow', damage: [{ dice: '1d8+1', type: 'piercing' }], range: { ranged: { normal: 80, long: 320 } }, ...over });

const go = (roster: Roster, answers: (string | null)[], rolls: [number, number][], strikes = [claw()], ruleset: Ruleset = '2014', mine = false) => {
  const asked: { blow: Blow; choices: Choice[] }[] = [];
  const told: string[] = [];
  const v = { ...viewOf(roster, ruleset), monsterById: (id: string) => monsterFixture.get(id) ?? of2024(id.replace('2024:', '')) };
  const [hero, foe] = [charOf(v, 'c0'), monsterOf(v)];
  const next = strikesInto(v, {
    sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright', houseRules: DEFAULT_HOUSE_RULES,
    react: (_who, blow, choices) => {
      asked.push({ blow, choices });
      const said = answers.shift() ?? null;
      return said === 'throw' ? `throw-${foe.id}` : said;
    },
    reacted: (line) => void told.push(line),
  }, roster, mine ? { name: 'Hero', id: hero.id } : { name: 'Foe', id: foe.id }, strikes, mine ? foe : hero, undefined, dice(...rolls));
  return {
    next, asked, told, play: next.entries[0].play, foe: monsterOf(viewOf(next)) as MonsterCombatant,
    lost: (foe as MonsterCombatant).hp - (monsterOf(viewOf(next)) as MonsterCombatant).hp,
    log: (activeEncounter(next).log ?? []).map((l) => l.text).join('\n'),
  };
};
const armed = (build: Build, mainHandId: string): Build =>
  ({ ...build, weapons: { ...build.weapons, mainHandId, offHandId: undefined }, defenses: { ...build.defenses, shield: false } });
const scores = { str: 16, dex: 14, con: 14, int: 10, wis: 14, cha: 8 };
const fighter = (ruleset: Ruleset, level = 5, classOptionIds = ['riposte'], subclassId = 'battle-master', weapon = 'longsword') =>
  armed(buildOf({ name: 'Bram', ruleset, raceId: ruleset === '2014' ? 'human' : 'human-2024', classes: [{ classId: 'fighter', level, subclassId }], baseScores: scores, classOptionIds }), weapon);
const ogre = fixtureMonster('ogre');
const goblin = fixtureMonster('goblin');
const of2024 = (id: string) => (fixture2024 as unknown as { records: Monster[] }).records.find((m) => m.id === `2024:${id}`)!;

describe.each(['2014', '2024'] as const)('Riposte (%s)', (ruleset) => {
  it('answers a miss, for the reaction and a die that goes on the damage', () => {
    // Their miss, then our 19, the longsword's d8 or d10 and the d8.
    const { asked, play, log, lost, told } = go(table(fighter(ruleset), ogre), ['riposte'], [[2, 20], [19, 20], [1, 8], [8, 8]], undefined, ruleset);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ blow: { by: 'Ogre', then: 'swung' }, choices: [{ id: 'riposte', label: expect.stringMatching(/^Riposte with .*\(4 left\)$/) }] });
    expect(play.turn.reaction).toBe(true);
    expect(play.resourcesSpent['fighter:superiority-dice']).toBe(1);
    expect(log).toMatch(/Bram ripostes/);
    expect(lost).toBeGreaterThanOrEqual(9);
    expect(told.filter((l) => /: hit/.test(l))).toHaveLength(1);
    expect(told.join(' ')).not.toMatch(/ AC \d/);
  });

  it('is asked once for a volley, and costs nothing when they let it go', () => {
    const { asked, play } = go(table(fighter(ruleset), ogre), [null], [[2, 20], [2, 20]], [claw(), claw()], ruleset);
    expect(asked).toHaveLength(1);
    expect(play.turn.reaction).toBe(false);
    expect(play.resourcesSpent).toEqual({});
  });

  it('§260: comes before the next blow is rolled, and a volley ends with whoever was swinging it', () => {
    const roster = table(fighter(ruleset), ogre);
    const enc = activeEncounter(roster);
    const weak = updateEncounter(roster, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 5 } : c)) });
    const volley = [claw({ label: 'First' }), claw({ label: 'Second' })];
    const { asked, foe, log } = go(weak, ['riposte'], [[2, 20], [19, 20], [8, 8], [8, 8], [19, 20], [8, 8]], volley, ruleset);
    expect(asked).toHaveLength(1);
    expect(foe.hp).toBe(0);
    expect(log).toMatch(/First/);
    expect(log).not.toMatch(/Second/);
  });

  it('§260: can be taken before a later blow of the same volley drops them', () => {
    const roster = table(fighter(ruleset), ogre);
    const low = updatePlay(roster, 'c0', { ...roster.entries[0].play, currentHp: 1 });
    const { asked, play, log } = go(low, ['riposte'], [[2, 20], [19, 20], [1, 8], [1, 8], [19, 20], [8, 8]], [claw(), claw()], ruleset);
    expect(asked).toHaveLength(1);
    expect(log).toMatch(/Bram ripostes/);
    expect(play.currentHp).toBe(0);
  });

  it.each([
    ['a hit', (r: Roster) => r, [claw({ toHit: 40 })]],
    ['a missed shot', (r: Roster) => r, [arrow({ toHit: -20 })]],
    ['no dice left', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, resourcesSpent: { 'fighter:superiority-dice': 4 } }), [claw({ toHit: -20 })]],
    ['a spent reaction', (r: Roster) => updatePlay(r, 'c0', setTurnSlot(r.entries[0].play, 'reaction', true)), [claw({ toHit: -20 })]],
    ['being stunned', (r: Roster) => updatePlay(r, 'c0', { ...r.entries[0].play, conditions: ['stunned'] }), [claw({ toHit: -20 })]],
  ])('is not asked with %s', (_why, change, strikes) => {
    expect(go(change(table(fighter(ruleset), ogre)), ['riposte'], [[10, 20], [10, 20], [1, 8]], strikes, ruleset).asked).toEqual([]);
  });

  it('needs the maneuver, the subclass and something in reach', () => {
    const miss = [claw({ toHit: -20, range: { reach: 10 } })];
    const ask = (build: Build, at?: Square) => go(table(build, ogre, at), [null], [[10, 20]], miss, ruleset).asked.length;
    expect(ask(fighter(ruleset))).toBe(1);
    expect(ask(fighter(ruleset, 5, []))).toBe(0);
    expect(ask(fighter(ruleset, 5, ['riposte'], 'champion'))).toBe(0);
    expect(ask(fighter(ruleset), { x: 5, y: 3 })).toBe(0);
    expect(ask(fighter(ruleset, 5, ['riposte'], 'battle-master', 'glaive'), { x: 5, y: 3 })).toBe(1);
    expect(ask(fighter(ruleset, 5, ['riposte'], 'battle-master', 'longbow'))).toBe(0);
  });
});

describe('Giant Killer', () => {
  const hunter = (ruleset: Ruleset = '2014', level = 5) =>
    armed(buildOf({ name: 'Wren', ruleset, classes: [{ classId: 'ranger', level, subclassId: 'hunter' }], baseScores: scores, classOptionIds: ['giant-killer'] }), 'longsword');
  it.each([[2, 'miss'], [19, 'hit']])('answers something Large, whether a %i made it a %s', (face) => {
    const { asked, play, lost, log } = go(table(hunter(), ogre), ['giant-killer'], face === 2 ? [[2, 20], [19, 20], [4, 10]] : [[19, 20], [1, 8], [19, 20], [4, 10]]);
    expect(asked.flatMap((a) => a.choices.map((c) => c.id))).toEqual(['giant-killer']);
    expect(play.turn.reaction).toBe(true);
    expect(lost).toBeGreaterThan(0);
    expect(log).toMatch(/Giant Killer/);
  });
  it('wants it Large, within 5 feet, in sight, and the 2014 rules', () => {
    const asks = (r: Roster, ruleset: Ruleset = '2014') => go(r, [null], [[2, 20]], [claw({ range: { reach: 10 } })], ruleset).asked.length;
    expect(asks(table(hunter(), ogre))).toBe(1);
    expect(asks(table(hunter(), goblin))).toBe(0);
    expect(asks(table(hunter(), ogre, { x: 5, y: 3 }))).toBe(0);
    expect(asks(table(hunter('2024'), ogre), '2024')).toBe(0);
    const r = table(hunter(), ogre);
    expect(asks(updatePlay(r, 'c0', { ...r.entries[0].play, conditions: ['blinded'] }))).toBe(0);
  });
});

describe('sending back what a monk stopped', () => {
  const monk = (ruleset: Ruleset, level = 5, over: Partial<Build['weapons']> = {}, shield = false): Build => {
    const build = buildOf({ name: 'Kai', ruleset, raceId: ruleset === '2014' ? 'human' : 'human-2024', classes: [{ classId: 'monk', level }], baseScores: { ...scores, dex: 16 } });
    return { ...build, weapons: { ...build.weapons, mainHandId: undefined, offHandId: undefined, ...over } as Build['weapons'], defenses: { ...build.defenses, armorId: 'none', shield } };
  };
  const far = { x: 7, y: 3 };
  /** An arrow that hits for a 1 and is met by a 10. */
  const caught: [number, number][] = [[19, 20], [10, 10], [1, 8]];

  it('2014: throws the arrow back for a point of ki', () => {
    const { asked, play, lost, log } = go(table(monk('2014'), ogre, far), ['deflect-missiles', 'throw'], [...caught, [19, 20], [6, 6]], [arrow()]);
    expect(asked[1]).toMatchObject({ blow: { by: 'Ogre', label: 'Arrow', then: 'caught' }, choices: [{ label: 'Send it at Ogre, 1 ki point (5 left)' }] });
    expect(play.resourcesSpent['monk:ki']).toBe(1);
    expect(play.currentHp).toBeNull();
    expect(lost).toBeGreaterThanOrEqual(9);
    expect(log).toMatch(/Arrow, thrown back/);
  });

  it('2014: not a boulder, not with both hands full, not without ki, and not when some got through', () => {
    const asks = (build: Build, strike = arrow(), rolls = caught, change = (r: Roster) => r) =>
      go(change(table(build, ogre, far)), ['deflect-missiles', null], [...rolls], [strike]).asked.length;
    expect(asks(monk('2014'))).toBe(2);
    expect(asks(monk('2014'), arrow({ label: 'Rock' }))).toBe(1);
    expect(asks(monk('2014', 5, { mainHandId: 'shortsword', offHandId: 'dagger' }))).toBe(1);
    expect(asks(monk('2014'), arrow(), caught, (r) => updatePlay(r, 'c0', { ...r.entries[0].play, resourcesSpent: { 'monk:ki': 5 } }))).toBe(1);
    expect(asks(monk('2014'), arrow({ damage: [{ dice: '1d8+30', type: 'piercing' }] }))).toBe(1);
  });

  it('2024: a Dexterity save, and nothing on a success', () => {
    const at = (save: number) => go(table(monk('2024'), ogre), ['deflect-attacks', 'throw'], [...caught, [4, 8], [4, 8], [save, 20]], [claw()], '2024');
    const burnt = at(1);
    expect(burnt.asked[1].choices[0].label).toBe('Send it at Ogre, 1 Focus Point (5 left)');
    expect(burnt.lost).toBeGreaterThanOrEqual(11);
    expect(burnt.play.resourcesSpent['monk:ki']).toBe(1);
    expect(at(20).lost).toBe(0);
  });
});

describe('a stat block that does it', () => {
  const hero = fighter('2024');
  it('the pirate captain ripostes when its parry works, and once', () => {
    const pirate = of2024('pirate-captain');
    // A hit by one, which three more armour class turns into a miss.
    const near = claw({ label: 'Longsword', toHit: pirate.ac - 9 });
    const { log, foe, play } = go(table(hero, pirate), [], [[10, 20], [19, 20], [3, 8]], [near], '2024', true);
    expect(log).toMatch(/parries: \+3 AC/);
    expect(log).toMatch(/strikes back/);
    expect(log).toMatch(/Rapier/);
    expect(foe.reactionSpent).toBe(true);
    expect(play.currentHp).not.toBeNull();
    // A clean miss parries nothing.
    expect(go(table(hero, pirate), [], [[2, 20]], [near], '2024', true).log).not.toMatch(/strikes back/);
  });

  it('the stone giant takes some off an arrow, and sends back one it stopped', () => {
    const giant = of2024('stone-giant');
    expect(giant.reactions.map((r) => deflectOf(r.desc))).toEqual([{ less: '1d10+6', dc: 17, dice: '1d10+6', type: 'force' }]);
    const shot = (dice = '1d8+1') => go(table(hero, giant, { x: 9, y: 3 }), [], [[19, 20], [10, 10], [1, 8], [5, 10], [1, 20]], [arrow({ toHit: 30, damage: [{ dice, type: 'piercing' }] })], '2024', true);
    const back = shot();
    expect(back.lost).toBe(0);
    expect(back.foe).toMatchObject({ reactionSpent: true, recharge: { 'Deflect Missile': false } });
    expect(back.log).toMatch(/sends it back at Bram/);
    expect(back.play.currentHp).not.toBeNull();
    const through = shot('1d8+30');
    expect(through.lost).toBe(31 - 16);
    expect(through.log).not.toMatch(/sends it back/);
    // It comes back on its die, like a breath does.
    const v = { ...viewOf(back.next, '2024'), monsterById: () => giant };
    const again = rechargeAtStart(v, back.next, back.foe.id, () => 0.99);
    expect(monsterOf(viewOf(again))).toMatchObject({ recharge: { 'Deflect Missile': true } });
    // Its hands are no use against a sword.
    expect(go(table(hero, giant), [], [[19, 20], [1, 8]], [claw({ toHit: 30 })], '2024', true).log).not.toMatch(/deflects/);
  });
});
