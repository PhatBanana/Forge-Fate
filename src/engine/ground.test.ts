import { describe, expect, it } from 'vitest';
import { groundCells } from './ground';
import { generateDungeon } from './dungeon';

const arena = (w = 10, h = 8) => generateDungeon('x', { rooms: 0, width: w, height: h });

describe('what counts as ground', () => {
  it('is every square on a blank arena', () => {
    expect(groundCells(arena(6, 5), {}).length).toBe(30);
  });

  it('is rooms, corridors and painted terrain on a generated map', () => {
    const dungeon = generateDungeon('seed', { rooms: 4, width: 30, height: 20 });
    const bare = groundCells(dungeon, {});
    expect(bare.length).toBeGreaterThan(0);
    expect(bare.length).toBeLessThan(600);
    // Painting a wall out in the void makes that square ground - it stands
    // somewhere - while a paint outside the map is dropped.
    const withWall = groundCells(dungeon, { '0,0': 'wall', '99,99': 'wall' });
    expect(withWall.length).toBeLessThanOrEqual(bare.length + 1);
    expect(withWall.some((s) => s.x === 0 && s.y === 0)).toBe(true);
    expect(withWall.some((s) => s.x === 99)).toBe(false);
  });
});

/*
  §148. The fog decides what exists, not how brightly it is drawn.

  A wash cannot hide anything on a board with height: a wall stands up over
  whatever is painted on the floor beside it. So the filter lives here.
*/
describe('ground the party has not explored', () => {
  it('is not ground at all when an explored set is given', () => {
    const cells = groundCells(arena(4, 4), {}, new Set(['1,1', '2,1']));
    expect(cells.map((c) => `${c.x},${c.y}`).sort()).toEqual(['1,1', '2,1']);
  });

  it('is the whole map when none is - the editor and the printed page', () => {
    expect(groundCells(arena(4, 4), {}).length).toBe(16);
  });

  it('drops painted terrain outside it too, wall included', () => {
    // The case the wash could never answer: a wall two rooms away, standing
    // up out of the dark because terrain was added to the ground set after
    // the rooms were.
    const cells = groundCells(arena(4, 4), { '3,3': 'wall' }, new Set(['0,0']));
    expect(cells.map((c) => `${c.x},${c.y}`)).toEqual(['0,0']);
  });

  it('admits nothing when nothing has been seen', () => {
    expect(groundCells(arena(4, 4), {}, new Set())).toEqual([]);
  });
});
