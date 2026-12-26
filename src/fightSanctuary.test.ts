import { describe, expect, it } from 'vitest';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from './encounter';
import type { Combatant, Square } from './encounter';
import { dungeonFrom } from './engine/dungeon';
import { settleAfflictions } from './fightAfflictions';
import { sheltered } from './fightClassHits';
import { defencesOf } from './fightFacts';
import { arrive } from './fightSpells';
import { layCast } from './fightLays';
import { saveOddsFor } from './fightSaves';
import { strikesInto } from './fightStrike';
import { loadHouseRules } from './houseRules';
import { takeAct, turnFor } from './seatActs';
import { isActAsk, readTurn } from './seatTurn';
import type { Deed } from './seatTurn';
import { activeEncounter, updateEncounter, updatePlay } from './storage';
import type { Roster } from './storage';
import { buildOf, fighter, rosterOf } from './test/factories';
import { fixtureMonster, viewOf } from './test/fight';
import type { Ruleset } from './types';
import { hydrateZones } from './zones';

/** §269. The druid at 5,5 is up, a fighter is at 6,5 and one monster at 20,5. */
const field = {
  visible: null,
  sight: {
    dungeon: dungeonFrom('x', 'small', 0, { rooms: [{ id: 1, x: 1, y: 1, w: 34, h: 25 }], corridors: [], doors: [], traps: [] }),
    terrain: {}, elevation: {},
  },
  houseRules: loadHouseRules(),
  litAt: () => 'bright' as const,
};
function table(ruleset: Ruleset, foe = 'wolf', level = 14, subclassId = 'land'): Roster {
  const druid = buildOf({ name: 'Fern', ruleset, classes: [{ classId: 'druid', level, subclassId }], weapons: { magicBonus: {} } });
  let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 50 });
  enc = addCharacter(enc, 'c1', { initiative: 5 });
  enc = addMonster(enc, fixtureMonster(foe), { rng: () => 0.5 });
  const at = [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 20, y: 5 }];
  enc.combatants.forEach((c, i) => { enc = placeCombatant(enc, c.id, at[i]); });
  const roster = updateEncounter(rosterOf(druid, { ...fighter(), ruleset }), nextTurn(enc).encounter);
  return updatePlay(roster, 'c0', { ...roster.entries[0].play, landCircle: 'polar' });
}
const see = (r: Roster) => viewOf(r, r.entries[0].build.ruleset);
const who = (r: Roster, i: number) => activeEncounter(r).combatants[i];
const pc = (r: Roster, id: string) => activeEncounter(r).combatants.find((c) => c.kind === 'character' && c.rosterId === id)!;
const beast = (r: Roster) => activeEncounter(r).combatants.find((c) => c.kind === 'monster')!;
const log = (r: Roster) => (activeEncounter(r).log ?? []).map((l) => l.text).join('\n');
const swing = (r: Roster, at: Combatant, roll: number, n = 1, more = {}) =>
  strikesInto(see(r), field, r, { name: 'It', id: beast(r).id },
    Array.from({ length: n }, () => ({ label: 'Bite', toHit: 30, damage: [{ dice: '5', type: 'piercing' as const }] })), at, more, () => roll);
const lost = (before: Roster, after: Roster, i: number) => {
  const hp = (r: Roster) => r.entries[i].play.currentHp;
  return hp(after) !== hp(before);
};

describe('2014: a beast has to pass a save to attack them', () => {
  it('misses without a roll when it fails, and is asked again next time', () => {
    const r = table('2014');
    const told: string[] = [];
    const out = swing(r, pc(r, 'c0'), 0.05, 2, { tell: (line: string) => told.push(line) });
    expect(lost(r, out, 0)).toBe(false);
    expect(log(out).match(/Nature's Sanctuary/g)).toHaveLength(2);
    expect(told.join()).toContain('turns away');
    expect(told.join()).not.toMatch(/DC|\d/);
    expect(activeEncounter(out).usedOnce ?? []).toEqual([]);
  });
  it('counts as a miss, so a Riposte may answer it', () => {
    const start = table('2014');
    const build = { ...start.entries[0].build, classes: [{ classId: 'druid' as const, level: 14, subclassId: 'land' }, { classId: 'fighter' as const, level: 3, subclassId: 'battle-master' }], classOptionIds: ['riposte'], weapons: { mainHandId: 'longsword', magicBonus: {} } };
    const near = placeCombatant(activeEncounter(start), beast(start).id, { x: 5, y: 6 });
    const r = updateEncounter({ ...start, entries: [{ ...start.entries[0], build }, start.entries[1]] }, near);
    const asked: string[] = [];
    strikesInto(see(r), { ...field, react: (_who, _blow, choices) => { asked.push(...choices.map((c) => c.id)); return null; } }, r,
      { name: 'It', id: beast(r).id }, [{ label: 'Bite', toHit: 30, damage: [{ dice: '5', type: 'piercing' }] }], pc(r, 'c0'), undefined, () => 0.05);
    expect(asked).toEqual(['riposte']);
  });
  it('attacks as usual once it passes, and is never asked again', () => {
    const r = table('2014');
    const out = swing(r, pc(r, 'c0'), 0.95, 2);
    expect(lost(r, out, 0)).toBe(true);
    expect(log(out).match(/Nature's Sanctuary/g)).toHaveLength(1);
    expect(log(swing(out, pc(out, 'c0'), 0.05)).match(/Nature's Sanctuary/g)).toHaveLength(1);
  });
  it.each([
    ['an ogre is neither', table('2014', 'ogre'), 'c0'],
    ['a friend is not covered', table('2014'), 'c1'],
    ['level 13 is too low', table('2014', 'wolf', 13), 'c0'],
    ['another circle has none', table('2014', 'wolf', 14, 'moon'), 'c0'],
    ['2024 has the cube', table('2024'), 'c0'],
  ])('%s', (_, r, id) => {
    expect(log(swing(r, pc(r, id), 0.05))).not.toContain('Sanctuary');
  });
});

describe('2024: the trees', () => {
  const deed = (r: Roster, id: Deed) => turnFor(see(r), field)!.deeds.find((d) => d.id === id);
  const ask = (r: Roster, id: Deed, at?: Square, over = {}) => {
    const act = { type: 'deed' as const, deed: id, ...(id === 'move-sanctuary' ? { bonus: true as const } : {}), ...(at ? { at } : {}) };
    expect(isActAsk({ rosterId: 'c0', id: 'a', turn: 'k', act })).toBe(true);
    return takeAct(see(r), { ...field, ...over }, { rosterId: 'c0', act }, () => 0.5);
  };
  const put = (r: Roster, id: Deed, at: Square) => {
    const out = ask(r, id, at);
    if ('why' in out) throw new Error(out.why);
    return out.roster;
  };
  const cube = (r: Roster) => (activeEncounter(r).zones ?? []).filter((z) => z.sanctuary);

  it('takes the action and a Wild Shape, and lasts a minute', () => {
    const r = table('2024');
    const turn = turnFor(see(r), field);
    expect(readTurn(JSON.parse(JSON.stringify(turn)))).toEqual(turn);
    expect(deed(r, 'move-sanctuary')).toBeUndefined();
    const out = put(r, 'sanctuary', { x: 5, y: 5 });
    expect(cube(out)).toMatchObject([{ at: { x: 5, y: 5 }, shape: 'cube', feet: 15, rounds: 10 }]);
    expect(out.entries[0].play.turn.action).toBe(true);
    expect(Object.values(out.entries[0].play.resourcesSpent)).toContain(1);
    expect(deed(out, 'sanctuary')).toBeUndefined();
    expect(hydrateZones(JSON.parse(JSON.stringify(cube(out))))![0].sanctuary).toEqual(cube(out)[0].sanctuary);
    expect(hydrateZones([{ ...cube(out)[0], sanctuary: { by: 7 } }])![0].sanctuary).toBeUndefined();
  });

  it('is offered to nobody else', () => {
    for (const r of [table('2014'), table('2024', 'wolf', 13), table('2024', 'wolf', 14, 'moon')]) expect(deed(r, 'sanctuary')).toBeUndefined();
  });

  it('gives their side half cover, on attacks and Dexterity saves, and their friends the resistance', () => {
    const r = put(table('2024'), 'sanctuary', { x: 5, y: 5 });
    const v = see(r);
    const [druid, friend, wolf] = [pc(r, 'c0'), pc(r, 'c1'), beast(r)];
    expect(sheltered(v, wolf, druid, 'none')).toBe('half');
    expect(sheltered(v, undefined, friend, 'none')).toBe('half');
    expect(sheltered(v, wolf, friend, 'three-quarters')).toBe('three-quarters');
    expect(defencesOf(v, friend).resist).toContain('cold');
    expect(defencesOf(v, druid).resist).toEqual(['cold']);
    const mod = (ability: 'dex' | 'wis', c = friend, more = {}) => saveOddsFor(v, r, c, ability, { spell: true, ...more })!.bonus;
    const bare = table('2024');
    const plain = (ability: 'dex' | 'wis') => saveOddsFor(see(bare), bare, pc(bare, 'c1'), ability, { spell: true })!.bonus;
    expect(mod('dex')).toBe(plain('dex') + 2);
    expect(mod('dex', friend, { pastCover: true })).toBe(plain('dex'));
    expect(mod('dex', friend, { cover: 'three-quarters' })).toBe(plain('dex') + 5);
    expect(mod('wis')).toBe(plain('wis'));
  });

  it('is no help against a spell that gives cover no benefit', () => {
    const r = put(table('2024'), 'sanctuary', { x: 5, y: 5 });
    const flame = (over: object) => log(arrive(see(r), r, {
      by: { name: 'It', id: beast(r).id }, label: 'Flame', spell: true,
      effect: { kind: 'save', ability: 'dex', dc: 15, half: false, rolls: [{ dice: '1d8', type: 'radiant' }], many: false, ...over },
    }, [pc(r, 'c1').id], () => 0.5));
    expect(flame({})).toContain('half cover +2');
    expect(flame({ ignoresCover: true })).not.toContain('cover +');
  });

  it('is nothing to somebody outside it, or to an enemy inside it', () => {
    const r = put(table('2024'), 'sanctuary', { x: 19, y: 4 });
    const v = see(r);
    expect(sheltered(v, undefined, pc(r, 'c1'), 'none')).toBe('none');
    expect(sheltered(v, undefined, beast(r), 'none')).toBe('none');
    expect(defencesOf(v, pc(r, 'c1')).resist ?? []).not.toContain('cold');
  });

  it('moves up to 60 feet for the bonus action, and keeps its time', () => {
    const r = put(table('2024'), 'sanctuary', { x: 5, y: 5 });
    expect(ask(r, 'move-sanctuary', { x: 18, y: 5 })).toHaveProperty('why');
    const older = updateEncounter(r, { ...activeEncounter(r), zones: cube(r).map((z) => ({ ...z, rounds: 4 })) });
    const out = put(older, 'move-sanctuary', { x: 17, y: 5 });
    expect(cube(out)).toMatchObject([{ at: { x: 17, y: 5 }, rounds: 4 }]);
    const moving = turnFor(see(r), field)!;
    const bad = { ...moving, deeds: moving.deeds.map((d) => (d.area ? { ...d, area: { ...d.area, from: { at: 'x', feet: 60 } } } : d)) };
    expect(readTurn(bad)!.deeds.map((d) => d.id)).not.toContain('move-sanctuary');
    expect(readTurn(JSON.parse(JSON.stringify(moving)))).toEqual(moving);
    expect(out.entries[0].play.turn.bonusAction).toBe(true);
    expect(deed(out, 'move-sanctuary')).toBeUndefined();
  });

  it('is refused off the range, unplaced, or on ground they do not know', () => {
    const r = table('2024');
    expect(ask(r, 'sanctuary')).toHaveProperty('why');
    expect(ask(r, 'sanctuary', { x: 30, y: 5 })).toHaveProperty('why');
    expect(ask(r, 'sanctuary', { x: 8, y: 5 }, { visible: new Set(['5,5']) })).toHaveProperty('why');
  });

  it('a second one takes the place of the first', () => {
    const r = put(table('2024'), 'sanctuary', { x: 5, y: 5 });
    const { play } = r.entries[0];
    const again = updatePlay(r, 'c0', { ...play, turn: { ...play.turn, action: false } });
    expect(cube(put(again, 'sanctuary', { x: 9, y: 9 }))).toMatchObject([{ at: { x: 9, y: 9 } }]);
  });

  it('goes when the druid cannot act, falls, or leaves the fight', () => {
    const r = put(table('2024'), 'sanctuary', { x: 5, y: 5 });
    const settle = (next: Roster) => cube(settleAfflictions(see(r), r, next, () => 0.5)).length;
    const { play } = r.entries[0];
    expect(settle(r)).toBe(1);
    expect(settle(updatePlay(r, 'c0', { ...play, conditions: ['stunned'] }))).toBe(0);
    expect(settle(updatePlay(r, 'c0', { ...play, currentHp: 0 }))).toBe(0);
    const enc = activeEncounter(r);
    expect(settle(updateEncounter(r, { ...enc, combatants: enc.combatants.filter((c) => c.id !== pc(r, 'c0').id) }))).toBe(0);
  });

  it("the DM's button lays the same cube and spends the same things", () => {
    const r = table('2024');
    const out = layCast(see(r), r, who(r, 0).id, "Nature's Sanctuary", { kind: 'zone', lays: 'sanctuary', feet: 15 }, { at: { x: 5, y: 5 }, angle: 0 }, [], () => 0.5, undefined, field);
    expect(cube(out)).toHaveLength(1);
    expect(out.entries[0].play.turn.action).toBe(true);
  });
});
