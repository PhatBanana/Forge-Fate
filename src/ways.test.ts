import { describe, expect, it } from 'vitest';
import { addWay, placeWay, removeWay, waysHere } from './ways';
import { addScene, enterScene, leaveScene, removeScene, scenesOf } from './scenes';
import { addCharacter, emptyEncounter, placeCombatant } from './encounter';
import { squaresBeside } from './engine/deploy';
import { dungeonFrom } from './engine/dungeon';
import { activeEncounter, hydrateRoster, updateEncounter } from './storage';
import type { Roster } from './storage';
import { fighter, rosterOf } from './test/factories';

const table = () => {
  let up = addCharacter({ ...emptyEncounter(), mapSeed: 'HALL' }, 'c0');
  up = placeCombatant(up, 'c0', { x: 2, y: 2 });
  const { roster, id } = addScene(updateEncounter(rosterOf(fighter()), up), 'The cellar', { ...emptyEncounter(), mapSeed: 'CELLAR' });
  return { roster: addWay(roster, id, { x: 5, y: 5 }), id, home: scenesOf(roster).here };
};
const places = (roster: Roster) => waysHere(roster).map(({ to, at }) => [to.name, at]);

describe('§190: ways out', () => {
  it('is one way with an end on each map', () => {
    const { roster, id } = table();
    expect(places(roster)).toEqual([['The cellar', { x: 5, y: 5 }]]);
    const below = enterScene(roster, id);
    expect(places(below)).toEqual([['The first map', null]]);
    const both = placeWay(below, waysHere(below)[0].id, { x: 9, y: 1 });
    expect(places(both)).toEqual([['The first map', { x: 9, y: 1 }]]);
    expect(places(enterScene(both, scenesOf(roster).here))).toEqual([['The cellar', { x: 5, y: 5 }]]);
  });

  it('has no place on a map that has been replaced, and has it back when that is undone', () => {
    const { roster } = table();
    const other = updateEncounter(roster, { ...activeEncounter(roster), mapSeed: 'ELSEWHERE' });
    expect(places(other)).toEqual([['The cellar', null]]);
    expect(places(updateEncounter(other, activeEncounter(roster)))).toEqual(places(roster));
  });

  it('goes with either scene, and by itself', () => {
    const { roster, id } = table();
    expect(removeScene(roster, id).ways).toEqual([]);
    expect(removeWay(roster, waysHere(roster)[0].id).ways).toEqual([]);
  });

  it('does not put them back where they stood last time', () => {
    const { roster, id, home } = table();
    const down = leaveScene(roster);
    const below = enterScene(down.roster, id, down.gone);
    const up = leaveScene(below);
    const at = (byWay: boolean) => activeEncounter(enterScene(up.roster, home, up.gone, byWay)).combatants[0].at;
    expect(at(false)).toEqual({ x: 2, y: 2 });
    expect(at(true)).toBeUndefined();
  });

  it('comes back from storage, less what does not hold together', () => {
    const { roster, id, home } = table();
    const kept = JSON.parse(JSON.stringify(roster));
    expect(hydrateRoster(kept)!.ways).toEqual(roster.ways);
    const bad = [null, {}, { id: 'a', ends: [{ scene: id }] }, { id: 'b', ends: [{ scene: id }, { scene: 'gone' }] }, { id: 'c', ends: [{ scene: id }, { scene: id }] }];
    expect(hydrateRoster({ ...kept, ways: bad })).not.toHaveProperty('ways');
    const odd = [{ id: 'd', ends: [{ scene: id }, { scene: home, at: { x: 'one' }, ground: 'g' }] }];
    expect(hydrateRoster({ ...kept, ways: odd })!.ways).toEqual([{ id: 'd', ends: [{ scene: id }, { scene: home }] }]);
  });
});

describe('squaresBeside', () => {
  it('is the nearest ground on foot, not through a wall, and not what is taken', () => {
    const dungeon = dungeonFrom('x', 'small', 0, {
      rooms: [{ id: 1, x: 1, y: 1, w: 3, h: 3 }, { id: 2, x: 5, y: 1, w: 3, h: 3 }],
      corridors: [],
      doors: [],
    });
    const found = squaresBeside({ dungeon, terrain: {}, elevation: {} } as never, { x: 3, y: 2 }, new Set(['2,2']));
    expect(found).toHaveLength(7);
    expect(found.every(({ x }) => x < 4)).toBe(true);
    expect(found.slice(0, 4).every(({ x }) => x >= 2)).toBe(true);
    expect(found).not.toContainEqual({ x: 3, y: 2 });
  });
});
