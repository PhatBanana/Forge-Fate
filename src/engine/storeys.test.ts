import { describe, expect, it } from 'vitest';
import {
  STOREY,
  addStorey,
  dropStorey,
  nudge,
  onMap,
  onto,
  placeName,
  squaresOf,
  stairsFrom,
  storeyOf,
  toggleStairs,
} from './storeys';
import { MAP_SIZES, addRoom, dungeonFrom, generateDungeon, hydrateLayout, layoutOf } from './dungeon';
import type { DungeonLayout } from './dungeon';
import { lineOfSight, walkable } from './sight';
import type { SightContext } from './sight';
import { routeTo, walkMap } from './path';
import { visibleFrom } from './fog';
import { planDeployment } from './deploy';

const up = (x: number, y: number, storey = 1) => ({ x: storey * STOREY + x, y });

/** Two storeys: a room on each, and stairs at 4,4 in both. */
const LAYOUT: DungeonLayout = {
  rooms: [
    { id: 1, x: 1, y: 1, w: 6, h: 6 },
    { id: 2, ...up(3, 3), w: 6, h: 6 },
  ],
  corridors: [],
  doors: [],
  traps: [],
  storeys: 2,
  flights: [{ x: 4, y: 4 }],
};
const ctx = (layout: DungeonLayout = LAYOUT, more: Partial<SightContext> = {}): SightContext => ({
  dungeon: dungeonFrom('x', 'small', 0, layout),
  terrain: {},
  elevation: {},
  ...more,
});

describe('squares with a storey in them', () => {
  it('knows which storey, and the same square on another', () => {
    expect(storeyOf({ x: 63 })).toBe(0);
    expect(storeyOf(up(63, 0, 3))).toBe(3);
    expect(onto(up(5, 6, 2), 0)).toEqual({ x: 5, y: 6 });
    expect(placeName({ x: 4, y: 2 })).toBe('column 5, row 3');
    expect(placeName(up(4, 2))).toBe('column 5, row 3, floor 2');
  });

  it('stops at the edge of each', () => {
    const size = { width: 36, height: 27, storeys: 2 };
    expect(onMap(size, up(35, 26))).toBe(true);
    expect(onMap(size, up(36, 0))).toBe(false);
    expect(onMap(size, up(-1, 0))).toBe(false);
    expect(onMap(size, up(0, 0, 2))).toBe(false);
    expect(nudge(size, up(35, 0), [1, 0])).toEqual(up(35, 0));
    expect(nudge(size, up(0, 0), [-1, -1])).toEqual(up(0, 0));
    expect([...squaresOf(size)]).toHaveLength(36 * 27 * 2);
  });
});

describe('the rules between storeys', () => {
  it('a room on one storey is not a room on another', () => {
    expect(walkable(ctx(), { x: 1, y: 1 })).toBe(true);
    expect(walkable(ctx(), up(1, 1))).toBe(false);
    expect(walkable(ctx(), up(8, 8))).toBe(true);
    expect(walkable(ctx(), { x: 8, y: 8 })).toBe(false);
  });

  it('a storey with nothing drawn on it is open ground', () => {
    const open = ctx({ ...LAYOUT, rooms: [LAYOUT.rooms[0]] });
    expect(walkable(open, up(20, 20))).toBe(true);
    expect(walkable(open, { x: 20, y: 20 })).toBe(false);
  });

  it('nobody sees through a floor, not even down the stairs', () => {
    expect(lineOfSight(ctx(), { x: 4, y: 4 }, up(4, 4)).visible).toBe(false);
    const seen = visibleFrom(ctx(), [{ at: { x: 4, y: 4 } }], 36, 27);
    expect([...seen].every((key) => Number(key.split(',')[0]) < STOREY)).toBe(true);
    expect(visibleFrom(ctx(), [{ at: up(4, 4) }], 36, 27).has('1008,8')).toBe(true);
  });

  it('the stairs are one step, both ways, and the only way', () => {
    const walk = walkMap(ctx(), { x: 2, y: 4 }, 30);
    expect(walk.cost.get('4,4')).toBe(10);
    expect(walk.cost.get('1004,4')).toBe(15);
    expect(routeTo(walk, { x: 2, y: 4 }, up(6, 4))).toEqual([
      { x: 2, y: 4 }, { x: 3, y: 4 }, { x: 4, y: 4 }, up(4, 4), up(5, 4), up(6, 4),
    ]);
    expect(walkMap(ctx(), up(6, 4), 30).cost.get('2,4')).toBe(25);
    const sealed = walkMap(ctx({ ...LAYOUT, flights: [] }), { x: 2, y: 4 }, 3000);
    expect([...sealed.cost.keys()].some((key) => key.startsWith('100'))).toBe(false);
  });

  it('stairs are not a climb, and something on the landing blocks them', () => {
    expect(walkMap(ctx(LAYOUT, { elevation: { '1004,4': 3 } }), { x: 4, y: 4 }, 30).cost.get('1004,4')).toBe(5);
    expect(walkMap(ctx(LAYOUT, { terrain: { '1004,4': 'wall' } }), { x: 4, y: 4 }, 30).cost.has('1004,4')).toBe(false);
  });

  it('everybody starts on the first storey, and the monsters fill it first', () => {
    const at = planDeployment(
      dungeonFrom('x', 'small', 0, { ...LAYOUT, rooms: [...LAYOUT.rooms, { id: 3, x: 20, y: 10, w: 2, h: 1 }] }),
      () => true,
      ['a'],
      ['m1', 'm2', 'm3'],
    );
    expect(at.get('a')).toEqual({ x: 1, y: 1 });
    expect(storeyOf(at.get('m1')!)).toBe(0);
    expect([...at.values()].filter((s) => storeyOf(s) === 1)).toHaveLength(1);
    const blank = planDeployment(dungeonFrom('x', 'small', 0, { ...LAYOUT, rooms: [LAYOUT.rooms[1]] }), () => true, ['a'], ['m']);
    expect([...blank.values()].map(storeyOf)).toEqual([0, 0]);
  });
});

describe('building them', () => {
  it('the stairs tool joins to the next storey, from the last to the one before', () => {
    expect(toggleStairs({ ...LAYOUT, storeys: undefined, flights: undefined }, { x: 2, y: 2 }).flights).toBeUndefined();
    expect(toggleStairs(LAYOUT, { x: 2, y: 2 }).flights).toEqual([{ x: 4, y: 4 }, { x: 2, y: 2 }]);
    expect(toggleStairs(LAYOUT, up(5, 5)).flights).toEqual([{ x: 4, y: 4 }, { x: 5, y: 5 }]);
    // Either end takes it away.
    expect(toggleStairs(LAYOUT, up(4, 4)).flights).toEqual([]);
    expect(toggleStairs(LAYOUT, { x: 4, y: 4 }).flights).toEqual([]);
  });

  it('a square in the middle of three can have stairs both ways', () => {
    expect(stairsFrom([{ x: 4, y: 4 }, up(4, 4)], up(4, 4))).toEqual([up(4, 4, 2), { x: 4, y: 4 }]);
  });

  it('a generated storey can always be walked to', () => {
    for (const size of ['small', 'medium', 'large', 'giant'] as const) {
      for (const seed of ['first light', 'abbey', 'k7f3m2q1', 'mill', 'zz']) {
        let layout: DungeonLayout = layoutOf(dungeonFrom(seed, size, 8));
        for (const n of [2, 3]) {
          layout = addStorey(layout, generateDungeon(`${seed}, floor ${n}`, { rooms: 8, ...MAP_SIZES[size] }));
        }
        expect(layout.flights).toHaveLength(2);
        expect(new Set(layout.rooms.map((r) => r.id)).size).toBe(layout.rooms.length);
        const dungeon = dungeonFrom(seed, size, 8, layout);
        const start = { x: layout.rooms[0].x, y: layout.rooms[0].y };
        const { cost } = walkMap({ dungeon, terrain: {}, elevation: {} }, start, 10_000);
        for (const room of layout.rooms.slice(1)) expect(cost.has(`${room.x},${room.y}`)).toBe(true);
      }
    }
  });

  it('a room drawn upstairs stays upstairs', () => {
    const { rooms } = addRoom(LAYOUT, up(30, 20), up(40, 40), MAP_SIZES.small);
    expect(rooms[2]).toEqual({ id: 3, ...up(30, 20), w: 6, h: 7 });
  });

  it('the last storey comes off with everything on it', () => {
    const one = dropStorey(LAYOUT);
    expect(one.storeys).toBe(1);
    expect(one.rooms).toEqual([LAYOUT.rooms[0]]);
    expect(one.flights).toEqual([]);
    expect(dropStorey(one)).toBe(one);
  });

  it('is kept, and a map from before has one', () => {
    expect(hydrateLayout(JSON.parse(JSON.stringify(LAYOUT)))).toMatchObject({ storeys: 2, flights: [{ x: 4, y: 4 }] });
    expect(hydrateLayout({ ...LAYOUT, storeys: 9999, flights: ['x', { x: 1, y: 1 }] })).toMatchObject({
      storeys: 8,
      flights: [{ x: 1, y: 1 }],
    });
    expect(hydrateLayout({ rooms: [], corridors: [], doors: [] })).not.toHaveProperty('storeys');
  });
});
