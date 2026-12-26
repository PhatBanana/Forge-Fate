import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import { activeEncounter, hydrateRoster, updateEncounter } from './storage';
import type { Roster } from './storage';
import { generateDungeon } from './engine/dungeon';
import { riderOf, sureHoldOf } from './engine/monsterHolds';
import { saveAttackOf } from './engine/saveAttack';
import { asSwing } from './engine/swallow';
import { strikeOf } from './engine/strikes';
import type { Strike } from './engine/strikes';
import { settleAfflictions, turnEdge } from './fightAfflictions';
import { conditionsOf, hpNowOf, sealedOff, swallowerOf } from './fightFacts';
import { arrive } from './fightSpells';
import { strikesInto } from './fightStrike';
import { tearFree } from './fightGrapple';
import { biteZone } from './fightZones';
import { DEFAULT_HOUSE_RULES } from './houseRules';
import { fixtureMonster, viewOf } from './test/fight';
import { fighter, rosterOf, wizard } from './test/factories';
import fixture2014 from './data/srd/srd-2014-monsters.json';
import fixture2024 from './data/srd/srd-2024-monsters.json';
import type { Monster, MonsterAbility } from './data/monsters';

/** §239: swallowed, and engulfed. */
const dungeon = generateDungeon('x', { rooms: 0, width: 30, height: 16 });
const field = { sight: { dungeon, terrain: {}, elevation: {} }, litAt: () => 'bright' as const, houseRules: DEFAULT_HOUSE_RULES };
const newer = (fixture2024 as unknown as { records: Monster[] }).records;
const older = (fixture2014 as unknown as { records: Monster[] }).records;
const block = (id: string): Monster => newer.find((m) => m.id === id) ?? fixtureMonster(id);
const action = (id: string, name: string): MonsterAbility => {
  const m = block(id);
  return asSwing(m, [...m.actions, ...(m.bonusActions ?? [])].find((a) => a.name === name)!);
};
const see = (r: Roster) => ({ ...viewOf(r), monsterById: block });
const face = (n: number) => () => (n - 0.5) / 20;
const hits = () => { let n = 0; return () => (n++ ? 0.01 : 0.92); };

const table = (monster: string): Roster => {
  let enc = addMonster(emptyEncounter(), block(monster), { rng: () => 0.5 });
  for (const id of ['c0', 'c1']) enc = addCharacter(enc, id, { initiative: 5 });
  enc.combatants.forEach((c, i) => {
    enc = placeCombatant(enc, c.id, { x: 5 + i, y: 8 });
  });
  return updateEncounter(rosterOf(fighter(20), wizard()), nextTurn(enc).encounter);
};
const who = (r: Roster, i: number) => activeEncounter(r).combatants.filter((c) => (i ? c.kind === 'character' && c.rosterId === `c${i - 1}` : c.kind === 'monster'))[0];
const hp = (r: Roster, i = 1) => hpNowOf(see(r), who(r, i));
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const settle = (a: Roster, b: Roster) => settleAfflictions(see(a), a, b, face(1));
const swing = (r: Roster, from: number, on: number, strike: Strike, rng = () => 0.92) =>
  settle(r, strikesInto(see(r), field, r, { name: `N${from}`, id: who(r, from).id }, [strike], who(r, on), undefined, rng));
const struck = (monster: string, name: string, on = 1, start = table(monster)) => swing(start, 0, on, strikeOf(action(monster, name))!, hits());
const lands = (monster: string, name: string, on = 1, start = table(monster), rng = face(1)) =>
  settle(start, arrive(see(start), start, {
    by: { name: 'It', id: who(start, 0).id }, label: name, effect: saveAttackOf(action(monster, name))!.effect,
    spell: false,
  }, [who(start, on).id], rng));
const edge = (r: Roster, at: 'start' | 'end', i = 1, rng = face(1)) => settle(r, turnEdge(see(r), r, who(r, i).id, at, rng));
const inside = (r: Roster, i = 1) => swallowerOf(see(r), who(r, i).id) === who(r, 0).id;
const cut = (dice: string): Strike => ({ label: 'Knife', toHit: 30, damage: [{ dice, type: 'slashing' }] });

describe('reading it', () => {
  it.each([
    ['behir', { upTo: 'Medium', holds: 1, within: { spit: { at: 30, dc: 14 } } }, '6d6', 'start'],
    ['remorhaz', { upTo: 'Medium', within: { spit: { at: 30, dc: 15 } } }, '6d6', 'start'],
    ['tarrasque', { upTo: 'Large', within: { spit: { at: 60, dc: 20 } } }, '16d6', 'start'],
    ['giant-toad', { upTo: 'Medium', holds: 1, within: {} }, '3d6', 'start'],
    ['giant-frog', { upTo: 'Small', holds: 1, within: {} }, '2d4', 'start'],
  ])('makes a 2014 %s swallow with its Bite', (id, hold, dice, at) => {
    const bite = block(id).actions.find((a) => a.name === 'Bite')!;
    const read = action(id, 'Swallow');
    expect(read).toMatchObject({ toHit: bite.toHit, damage: bite.damage });
    expect(riderOf(read)!.hold).toMatchObject({
      ...hold, gripped: true, conditions: ['blinded', 'restrained'], harms: { dice, type: 'acid', at, mine: true },
    });
  });

  it('leaves every other ability as it is written', () => {
    const changed = [...older, ...newer].flatMap((m) => m.actions.filter((a) => asSwing(m, a) !== a).map((a) => `${m.name} ${a.name}`));
    expect(changed.sort()).toEqual(['Behir Swallow', 'Giant Frog Swallow', 'Giant Toad Swallow', 'Remorhaz Swallow', 'Tarrasque Swallow']);
  });

  it('knows the few that ask for no roll at all', () => {
    const sure = [...older, ...newer].flatMap((m) =>
      [...m.actions, ...(m.bonusActions ?? []), ...(m.reactions ?? []), ...(m.legendary ?? [])].filter((a) => sureHoldOf(a)).map((a) => `${m.id} ${a.name}`));
    expect(sure.sort()).toEqual(['2024:giant-frog Swallow', '2024:giant-toad Swallow', 'shambling-mound Engulf']);
    expect(sureHoldOf(action('2024:giant-frog', 'Swallow'))).toMatchObject({ lasts: 'your next turn ends', harms: { at: 'end', mine: true, last: true } });
    expect(sureHoldOf(action('shambling-mound', 'Engulf'))).toMatchObject({ holds: 1, gripped: true, harms: { save: { ability: 'con' } } });
  });
});

describe('going down', () => {
  it('needs a grip first', () => {
    const r = lands('2024:behir', 'Swallow');
    expect(inside(r)).toBe(false);
    expect(log(r)).toMatch(/not grappled by/);
  });

  it('ends the grapple, and leaves them blinded, restrained and shut in', () => {
    const held = lands('2024:behir', 'Constrict');
    expect(conditionsOf(see(held), who(held, 1))).toContain('grappled');
    const r = lands('2024:behir', 'Swallow', 1, held);
    expect(inside(r)).toBe(true);
    const now = conditionsOf(see(r), who(r, 1));
    expect(now).toEqual(expect.arrayContaining(['blinded', 'restrained']));
    expect(now).not.toContain('grappled');
    const [it_, them, other] = [0, 1, 2].map((i) => who(r, i).id);
    expect([sealedOff(see(r), other, them), sealedOff(see(r), them, other), sealedOff(see(r), it_, them), sealedOff(see(r), them, it_), sealedOff(see(r), it_, other)])
      .toEqual([true, true, true, false, false]);
  });

  it('is a Bite in 2014, with the damage and the swallow in one hit', () => {
    const held = struck('giant-toad', 'Bite');
    const r = struck('giant-toad', 'Swallow', 1, held);
    expect(hp(r)).toBeLessThan(hp(held));
    expect(inside(r)).toBe(true);
    const cold = struck('giant-toad', 'Swallow');
    expect(inside(cold)).toBe(false);
    expect(log(cold)).toMatch(/not grappled/);
  });

  it('has room for one in a toad', () => {
    let r = struck('giant-toad', 'Swallow', 1, struck('giant-toad', 'Bite'));
    r = struck('giant-toad', 'Swallow', 2, struck('giant-toad', 'Bite', 2, r));
    expect(inside(r, 1)).toBe(true);
    expect(inside(r, 2)).toBe(false);
  });
});

describe('in there', () => {
  const down = () => lands('2024:behir', 'Swallow', 1, lands('2024:behir', 'Constrict'));

  it('burns at the start of the monster’s turns, not of theirs', () => {
    const r = down();
    expect(hp(edge(r, 'start', 1))).toBe(hp(r));
    expect(hp(edge(r, 'end', 0))).toBe(hp(r));
    expect(hp(edge(r, 'start', 0))).toBe(hp(r) - 6);
  });

  it('keeps the rest of the fight out', () => {
    const r = down();
    const out = swing(r, 2, 1, cut('1d4'));
    expect(hp(out)).toBe(hp(r));
    expect(log(out)).toMatch(/total cover/);
    const fire = { id: 'z', label: 'Fire', at: { x: 5, y: 8 }, shape: 'sphere' as const, feet: 20, angle: 0, tint: 0, effect: { damage: { dice: '2d6', type: 'fire' } } };
    const burn = (i: number) => hp(biteZone(see(r), r, who(r, i).id, fire as never, 'ends their turn in', face(1)), i);
    expect(burn(1)).toBe(hp(r));
    expect(burn(0)).toBeLessThan(hp(r, 0));
  });

  it('comes back up after enough damage in one turn and a failed save', () => {
    const r = down();
    const little = edge(swing(r, 1, 0, cut('1d4+20')), 'end', 1);
    expect(inside(little)).toBe(true);
    // And what was dealt last turn does not count towards this one.
    expect(inside(edge(swing(little, 1, 0, cut('1d4+20')), 'end', 1))).toBe(true);
    const hurt = swing(r, 1, 0, cut('1d4+40'));
    expect(inside(edge(hurt, 'end', 1, face(20)))).toBe(true);
    const free = edge(hurt, 'end', 1);
    expect(inside(free)).toBe(false);
    expect(conditionsOf(see(free), who(free, 1))).toContain('prone');
    expect(conditionsOf(see(free), who(free, 1))).not.toContain('restrained');
  });

  it('does not count what is done from outside', () => {
    expect(inside(edge(swing(down(), 2, 0, cut('1d4+40')), 'end', 2))).toBe(true);
  });

  it('lets go of them when it dies', () => {
    const free = swing(down(), 1, 0, cut('1d4+900'));
    expect(hp(free, 0)).toBe(0);
    expect(inside(free)).toBe(false);
    expect(conditionsOf(see(free), who(free, 1))).toContain('prone');
  });
});

describe('§254: a gelatinous cube', () => {
  it.each([['gelatinous-cube', 'str', '6d6'], ['2024:gelatinous-cube', 'athletics', '3d6']])('%s has them in it on a failed save', (id, tear, dice) => {
    const read = saveAttackOf(action(id, 'Engulf'))!;
    expect(read).toMatchObject({
      range: 5, effect: {
        ability: 'dex', dc: 12, half: id !== 'gelatinous-cube', many: true, rolls: [{ dice: '3d6', type: 'acid' }],
        inflicts: { conditions: ['restrained'], upTo: 'Large', holds: 4, within: { cube: true }, tear, harms: { dice, at: 'start', mine: true } },
      },
    });
    expect(read.area).toBeUndefined();
    const start = table(id);
    const r = lands(id, 'Engulf', 1, start);
    expect(inside(r)).toBe(true);
    expect(hp(r)).toBeLessThan(hp(start));
    expect(log(r)).toMatch(/engulfed, restrained/);
    expect(activeEncounter(hydrateRoster(r)!).afflictions).toEqual(activeEncounter(r).afflictions);
    expect(hp(edge(r, 'start', 1))).toBe(hp(r));
    expect(hp(edge(r, 'start', 0))).toBeLessThan(hp(r));
    // A save keeps them out of it.
    expect(inside(lands(id, 'Engulf', 1, start, face(20)))).toBe(false);
  });

  it('lets them fight their way out, on their feet', () => {
    const r = lands('2024:gelatinous-cube', 'Engulf');
    const stuck = settle(r, tearFree(see(r), r, who(r, 1), face(1)));
    expect(inside(stuck)).toBe(true);
    const free = settle(r, tearFree(see(r), r, who(r, 1), face(20)));
    expect(inside(free)).toBe(false);
    expect(conditionsOf(see(free), who(free, 1))).toEqual([]);
    expect(log(free)).toMatch(/Basher is out of Gelatinous Cube[^.]* — broke free/);
  });
});

/** §261 */
describe('a 2014 mound’s two slams', () => {
  const slam = strikeOf(action('shambling-mound', 'Slam'))!;
  const both = (start: Roster, rolls: number[], on = 1) => {
    let n = 0;
    // Each d20, and two low dice of damage after one that hits.
    const faces = rolls.flatMap((face) => (face > 10 ? [(face - 0.5) / 20, 0.01, 0.01] : [(face - 0.5) / 20]));
    const rng = () => faces[n++] ?? 0.01;
    return settle(start, strikesInto(see(start), field, start, { name: 'It', id: who(start, 0).id }, [slam, slam], who(start, on), undefined, rng));
  };

  it('take hold of whoever both of them hit, and put them inside', () => {
    const r = both(table('shambling-mound'), [19, 19]);
    expect(conditionsOf(see(r), who(r, 1)).sort()).toEqual(['blinded', 'grappled', 'restrained']);
    expect(log(r)).toMatch(/escape DC 14/);
    // And its own turn is when they start to run out of breath.
    expect(hp(edge(r, 'start', 0))).toBeLessThan(hp(r));
  });

  it('do nothing of the kind when only one lands', () => {
    for (const rolls of [[19, 2], [2, 19]]) {
      const start = table('shambling-mound');
      const r = both(start, rolls);
      expect(hp(r)).toBeLessThan(hp(start));
      expect(conditionsOf(see(r), who(r, 1))).toEqual([]);
    }
  });

  it('leave somebody Large where they are, and say it the once', () => {
    let enc = addMonster(activeEncounter(table('shambling-mound')), block('ogre'), { rng: () => 0.5 });
    const ogre = enc.combatants.find((c) => c.kind === 'monster' && c.monsterId === 'ogre')!;
    enc = placeCombatant(enc, ogre.id, { x: 5, y: 9 });
    const start = updateEncounter(table('shambling-mound'), enc);
    let n = 0;
    const r = settle(start, strikesInto(see(start), field, start, { name: 'It', id: who(start, 0).id }, [slam, slam], ogre, undefined, () => (n++ % 3 ? 0.01 : 0.92)));
    expect(conditionsOf(see(r), activeEncounter(r).combatants.find((c) => c.id === ogre.id)!)).toEqual([]);
    expect(log(r).match(/Ogre — /g)).toHaveLength(1);
  });

  it('have room for one', () => {
    const one = both(table('shambling-mound'), [19, 19]);
    const two = both(one, [19, 19], 2);
    expect(conditionsOf(see(two), who(two, 2))).toEqual(['grappled']);
    expect(conditionsOf(see(two), who(two, 1))).toContain('blinded');
  });
});

it('a 2014 mound’s Engulf is a save against no breath, at the start of its turn', () => {
  const start = table('shambling-mound');
  // Its Multiattack takes hold when both slams land, which the DM does by hand.
  const grip = { ...riderOf(action('2024:giant-toad', 'Bite'))!.hold, holds: 1 };
  const held = settle(start, arrive(see(start), start, {
    by: { name: 'It', id: who(start, 0).id }, label: 'Slam', spell: false,
    effect: { kind: 'save', ability: 'str', dc: 14, half: false, rolls: [], many: false, noSave: true, inflicts: grip },
  }, [who(start, 1).id], face(1)));
  const r = lands('shambling-mound', 'Engulf', 1, held);
  expect(conditionsOf(see(r), who(r, 1))).toEqual(expect.arrayContaining(['blinded', 'restrained']));
  expect(hp(edge(r, 'start', 0, face(20)))).toBe(hp(r));
  expect(hp(edge(r, 'start', 0))).toBeLessThan(hp(r));
});
