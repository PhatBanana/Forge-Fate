import { describe, expect, it } from 'vitest';
import type { Square } from '../encounter';
import type { Dungeon } from './dungeon';
import { dungeonFrom, hydrateLayout, layoutOf } from './dungeon';
import {
  gatesBeside, hydrateEdges, knownStretches, lockGate, shutSides, sidesOf, stretchesOf, swingGate, turnSides, wallOnLine,
} from './edges';
import { planTurn } from './enemyTurn';
import { threatened } from './foresight';
import { routeTo, walkMap } from './path';
import { lineOfSight } from './sight';
import { dropStorey } from './storeys';
import { dungeonOn } from '../mapStorey';

const at = (x: number, y: number): Square => ({ x, y });
const field = (parts: Partial<Dungeon>): Dungeon => ({
  seed: 's', width: 12, height: 10, rooms: [], corridors: [], doors: [], traps: [], ...parts,
});
const ctx = (parts: Partial<Dungeon>) => ({ dungeon: field(parts), terrain: {}, elevation: {} });

/** A wall right across the map between columns 4 and 5, with a door at row 3. */
const SPLIT = { walls: [{ x: 5, y: 0, w: 0, h: 3 }, { x: 5, y: 4, w: 0, h: 6 }] };
const DOOR = { x: 5, y: 3, w: 0, h: 1 };

describe('stretches', () => {
  it('come apart into sides and join up again', () => {
    const all = [{ x: 2, y: 1, w: 3, h: 0 }, { x: 2, y: 1, w: 0, h: 4 }];
    expect(all.flatMap(sidesOf)).toHaveLength(7);
    const joined = stretchesOf(all.flatMap(sidesOf));
    expect(joined).toHaveLength(2);
    expect(joined).toEqual(expect.arrayContaining(all));
  });

  it('are told only where a square beside them is known', () => {
    const wall = [{ x: 5, y: 0, w: 0, h: 10 }];
    expect(knownStretches(wall, (s) => s.x === 4 && s.y >= 2 && s.y <= 4)).toEqual([{ x: 5, y: 2, w: 0, h: 3 }]);
    expect(knownStretches(wall, (s) => s.x === 2)).toEqual([]);
  });

  it('survive being saved, and nonsense does not', () => {
    const layout = { ...layoutOf(field({ ...SPLIT, gates: [{ ...DOOR, open: true }] })) };
    expect(hydrateLayout(JSON.parse(JSON.stringify(layout)))).toMatchObject({ ...SPLIT, gates: [{ ...DOOR, open: true }] });
    const bad = [null, 'x', { x: 1, y: 1, w: 1, h: 1 }, { x: 1, y: 1, w: 0, h: 0 }, { x: 1.5, y: 1, w: 1, h: 0 }, { x: 0, y: 0, w: 1e9, h: 0 }];
    const kept = hydrateLayout({ ...layout, walls: bad, gates: bad })!;
    expect(kept.walls).toBeUndefined();
    expect(kept.gates).toBeUndefined();
    expect(dungeonFrom('s', 'small', 0, layout).walls).toEqual(SPLIT.walls);
  });

  it('go with their storey', () => {
    const two = field({ storeys: 2, walls: [{ x: 5, y: 0, w: 0, h: 3 }, { x: 1002, y: 1, w: 4, h: 0 }] });
    expect(dungeonOn(two, 0).walls).toEqual([{ x: 5, y: 0, w: 0, h: 3 }]);
    expect(dungeonOn(two, 1).walls).toEqual([{ x: 2, y: 1, w: 4, h: 0 }]);
    expect(dropStorey(layoutOf(two)).walls).toEqual([{ x: 5, y: 0, w: 0, h: 3 }]);
  });
});

describe('sight past a wall', () => {
  it('is cut by the wall and by a shut door, and not by an open one', () => {
    expect(lineOfSight(ctx(SPLIT), at(2, 7), at(8, 7)).visible).toBe(false);
    expect(lineOfSight(ctx(SPLIT), at(4, 7), at(5, 7)).visible).toBe(false);
    expect(lineOfSight(ctx({ ...SPLIT, gates: [DOOR] }), at(2, 3), at(8, 3)).visible).toBe(false);
    expect(lineOfSight(ctx({ ...SPLIT, gates: [{ ...DOOR, open: true }] }), at(2, 3), at(8, 3)).visible).toBe(true);
  });

  it('is the same both ways, from every square to every other', () => {
    const sides = shutSides(field({ walls: [{ x: 3, y: 2, w: 4, h: 0 }, { x: 6, y: 2, w: 0, h: 3 }, { x: 2, y: 6, w: 1, h: 0 }] }));
    const all = Array.from({ length: 81 }, (_, i) => at(i % 9, Math.floor(i / 9)));
    for (const a of all) for (const b of all) {
      expect([a, b, wallOnLine(sides, a, b) === null]).toEqual([a, b, wallOnLine(sides, b, a) === null]);
    }
  });

  it('does not leak through the corner where two walls meet', () => {
    // Walls on the north and east of 4,4: out of the corner is no way out.
    const corner = shutSides(field({ walls: [{ x: 3, y: 4, w: 2, h: 0 }, { x: 5, y: 4, w: 0, h: 2 }] }));
    expect(wallOnLine(corner, at(4, 4), at(5, 3))).not.toBeNull();
    // Past the end of one wall there is a way round.
    const end = shutSides(field({ walls: [{ x: 3, y: 4, w: 2, h: 0 }] }));
    expect(wallOnLine(end, at(4, 4), at(5, 3))).toBeNull();
  });

  it('gives cover to whoever stands at the end of one', () => {
    // A wall along the east side of 4,4 only, shot at from the north-east.
    const c = ctx({ walls: [{ x: 5, y: 4, w: 0, h: 1 }] });
    expect(lineOfSight(c, at(6, 0), at(4, 4))).toMatchObject({ visible: true, cover: 'half' });
    expect(lineOfSight(c, at(1, 4), at(4, 4))).toMatchObject({ visible: true, cover: 'none' });
  });
});

describe('walking past a wall', () => {
  it('goes round by the door, and nowhere when it is shut', () => {
    const open = ctx({ ...SPLIT, gates: [{ ...DOOR, open: true }] });
    const walk = walkMap(open, at(4, 8), Infinity);
    expect(walk.cost.get('5,8')).toBe(50);
    expect(routeTo(walk, at(4, 8), at(5, 8))).toContainEqual(at(4, 3));
    const shut = walkMap(ctx({ ...SPLIT, gates: [DOOR] }), at(4, 8), Infinity);
    expect([...shut.cost.keys()].every((key) => Number(key.split(',')[0]) < 5)).toBe(true);
  });

  it('will not cut a corner the wall fills', () => {
    const c = ctx({ walls: [{ x: 3, y: 4, w: 2, h: 0 }, { x: 5, y: 4, w: 0, h: 2 }] });
    expect(walkMap(c, at(4, 4), Infinity).cost.get('5,3')).toBeGreaterThan(5);
  });

  it('keeps the danger wash on its own side', () => {
    const shut = shutSides(field(SPLIT));
    const wash = threatened([at(4, 8)], 10, (to, from) => wallOnLine(shut, from, to) === null);
    expect(wash.has('3,8')).toBe(true);
    expect(wash.has('5,8')).toBe(false);
  });

  it('stops a monster planning a blow through it', () => {
    const c = ctx(SPLIT);
    const actor = (id: string, side: 'foe' | 'party', x: number) => ({ id, name: id, side, at: at(x, 8), hp: 10, ac: 10, out: false });
    const plan = (clear?: (a: Square, b: Square) => boolean) => planTurn({
      self: actor('gob', 'foe', 4), actors: [actor('gob', 'foe', 4), actor('vex', 'party', 5)],
      options: [[{ label: 'Bite', toHit: 4, damage: [{ dice: '1d6', type: 'piercing' }] } as never]],
      budget: { base: 0, dash: 0 }, priceOf: () => null, candidates: [], clear,
    });
    expect(plan().targetId).toBe('vex');
    expect(plan((a, b) => lineOfSight(c, a, b).visible).targetId).toBeUndefined();
  });
});

describe('the wall tool', () => {
  it('turns a side from nothing to wall to door to nothing', () => {
    const bare = layoutOf(field({}));
    const wall = turnSides(bare, at(4, 3), at(5, 3));
    expect(wall.walls).toEqual([DOOR]);
    const door = turnSides(wall, at(5, 3), at(4, 3));
    expect(door).toMatchObject({ walls: [], gates: [DOOR] });
    expect(turnSides(door, at(4, 3), at(5, 3))).toMatchObject({ walls: [], gates: [] });
    expect(turnSides(bare, at(4, 3), at(6, 3))).toBe(bare);
  });

  it('draws a long wall in one drag, over the line and along it', () => {
    const bare = layoutOf(field({}));
    expect(turnSides(bare, at(4, 3), at(5, 7)).walls).toEqual([{ x: 5, y: 3, w: 0, h: 5 }]);
    expect(turnSides(bare, at(6, 3), at(2, 2)).walls).toEqual([{ x: 2, y: 3, w: 5, h: 0 }]);
  });

  it('cuts a door into the middle of a long wall', () => {
    const cut = turnSides(layoutOf(field({ walls: [{ x: 5, y: 0, w: 0, h: 10 }] })), at(4, 3), at(5, 3));
    expect(cut).toMatchObject({ ...SPLIT, gates: [DOOR] });
  });

  it('opens the door beside a square, and shuts it', () => {
    const map = field({ ...SPLIT, gates: [DOOR] });
    const [gate] = gatesBeside(map.gates, at(4, 3));
    expect(gatesBeside(map.gates, at(3, 3))).toEqual([]);
    const open = swingGate(map, gate);
    expect(open.gates).toEqual([{ ...DOOR, open: true }]);
    expect(swingGate(open, open.gates![0]).gates).toEqual([DOOR]);
  });

  it('§220: locks a door shut, and keeps the lock when it is stored', () => {
    const map = field({ ...SPLIT, gates: [{ ...DOOR, open: true }] });
    const locked = lockGate(map, map.gates![0]);
    expect(locked.gates).toEqual([{ ...DOOR, locked: true }]);
    expect(hydrateEdges(JSON.parse(JSON.stringify(locked))).gates).toEqual([{ ...DOOR, locked: true }]);
    expect(lockGate(locked, locked.gates![0]).gates).toEqual([DOOR]);
    expect(swingGate(locked, locked.gates![0]).gates).toEqual([{ ...DOOR, open: true }]);
  });
});
