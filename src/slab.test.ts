// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { DungeonMapFields } from './dungeons';
import { dungeonFrom, hydrateLayout } from './engine/dungeon';
import { springTraps, trapsOn } from './engine/furniture';
import { walkMap } from './engine/path';
import { walkable } from './engine/sight';
import { STOREY } from './engine/storeys';
import { buildOf, floorsFor, joined, laySlab, roleOf, sizesOf, slabSaid } from './slab';
import type { SlabMap } from './slab';
import { addCatalogue, guessed, loadCatalogue, readIndex, readSlab } from './slabText';
import type { Catalogue, Piece } from './slabText';
import { slabText } from './slabWrite';
import { hydrateTerrain, keyOf, squareOf } from './terrain';

it('handles many pieces in a single column without copying each prefix', () => {
  const pieces = Array.from({ length: 30000 }, (_, i) => ({ id: 'stack', x: 0, y: i / 100, z: 0, turn: 0 }));
  expect(guessed(pieces).stack).toBeDefined();
});

const KNOWN: Catalogue = {
  floor: ['stone floor', '', 1, 1, 0.5, 1, 0, 0, 0],
  grass: ['grass', '', 1, 2, 0.5, 2, 0, 0, 0],
  wall: ['stone wall', '', 1, 1, 2, 0.5, 0, 0, 0],
  corner: ['stone wall corner', '', 1, 1, 2, 1, 0, 0, 0, 3],
  stairs: ['wood stairs', '', 1, 1, 2, 1, 0, 0, 0],
  roof: ['roof', '', 1, 2, 1, 2, 0, 0, 0],
  door: ['oak door', '', 0, 1, 2, 0.2, 0, 1, 0],
  table: ['long table', '', 0, 2, 1, 0.8, 0, 0.5, 0],
  torch: ['wall torch', '', 0, 0.2, 0.4, 0.2, 0, 0, 0],
};
const put = (id: string, x: number, z: number, y = 0, turn = 0): Piece => ({ id, x, y, z, turn });
const spread = (id: string, w: number, d: number, y = 0, by = 1) =>
  Array.from({ length: w * d }, (_, i) => put(id, (i % w) * by, Math.floor(i / w) * by, y));
const build = (pieces: Piece[], known = KNOWN) => buildOf(pieces, known)!;
const draft = (parts: Partial<DungeonMapFields> = {}): DungeonMapFields => ({ mapSize: 'small', mapSeed: 's', mapRooms: 6, terrain: {}, ...parts }) as DungeonMapFields;

describe('reading a slab (§222)', () => {
  const id = '01234567-89ab-cdef-0123-456789abcdef'.replace(/-/g, '');

  it('gives back every piece, where it is and how it is turned', async () => {
    const pieces = [put(id, 0, 3.5, 12.25, 23), put(id, 2621.43, 2621.43, 2621.43, 6), put('f'.repeat(32), 1.5, 2, 0.5, 18)];
    expect(await readSlab(await slabText(pieces))).toEqual(pieces);
  });

  it('takes it in the backquotes and line breaks it is shared with', async () => {
    const text = await slabText([put(id, 1, 2)]);
    expect(await readSlab(`\`\`\`${text.slice(0, 20)}\n${text.slice(20)}\`\`\`\n`)).toHaveLength(1);
  });

  it('turns down what is not one', async () => {
    const good = await slabText([put(id, 1, 2)]);
    for (const text of ['', 'hello', 'aGVsbG8=', good.slice(0, 30), await slabText([]), await slabText([put(id, 1, 2)], 1)]) {
      expect(await readSlab(text)).toBeNull();
    }
  });
});

describe('the index.json', () => {
  beforeEach(() => localStorage.clear());
  const box = { m_Center: { x: 0, y: 1, z: 0 }, m_Extent: { x: 0.5, y: 1, z: 0.125 } };

  it('keeps the name, the tags and the size, and adds pack to pack', () => {
    const one = readIndex(`\uFEFF${JSON.stringify({ Tiles: [{ Id: 'AB-CD', Name: 'Wall', GroupTag: 'Castle', Tags: ['Stone'], ColliderBoundsBound: box }] })}`);
    expect(one).toEqual({ abcd: ['wall | castle', 'stone', 1, 1, 2, 0.25, 0, 1, 0] });
    expect(addCatalogue(one!)).toBe(1);
    expect(addCatalogue(readIndex(JSON.stringify({ Props: [{ Id: 'ef', Name: 'Chair', ColliderBoundsBound: box }] }))!)).toBe(2);
    expect(Object.keys(loadCatalogue())).toEqual(['abcd', 'ef']);
  });

  it('works out which edges of a tile have a wall from its models (§223)', () => {
    const half = { x: 1, y: 1.25, z: 1 };
    const model = (AssetName: string, x: number, z: number) => ({ LoaderData: { AssetName }, Position: { x, y: 0, z } });
    const sides = (Name: string, Assets: unknown[]) =>
      readIndex(JSON.stringify({ Tiles: [{ Id: 'a', Name, ColliderBoundsBound: { m_Center: half, m_Extent: half }, Assets }] }))!.a[9];
    expect(sides('Hall wall/floor', [model('hall_wall', 1, 0.25), model('hall_floor', 0.25, 1)])).toBe(1);
    expect(sides('Hall wall/floor', [model('hall_wall', 1.75, 1), model('hall_wall', 0.25, 0.25)])).toBe(8);
    expect(sides('Hall corner', [model('hall_all', 1, 1)])).toBe(3);
    expect(sides('Hall_floor', [model('hall_floor', 1, 0.25)])).toBeUndefined();
  });

  it('turns down what is not one', () => {
    for (const text of ['', 'null', '[]', '{}', '{"Tiles":[{"Id":4}]}', '{"Tiles":[null]}']) expect(readIndex(text)).toBeNull();
  });
});

describe('a build whose pieces are known', () => {
  it('counts rows from the far end, as the map does', () => {
    const { across, down, floors } = build([...spread('floor', 4, 3), put('table', 1, 2.5, 0.5)]);
    expect([across, down]).toEqual([4, 3]);
    // Two squares long, centred on x 1, in the row furthest from the start.
    expect(floors[0].terrain).toMatchObject({ '0,0': 'table', '1,0': 'table', '2,0': 'floor', '0,2': 'floor' });
  });

  it('stands walls between squares, whichever way they are turned', () => {
    const [floor] = build([...spread('floor', 4, 4), put('wall', 1, 1.75, 0.5), put('wall', 1.75, 0, 0.5, 6)]).floors;
    expect(floor.walls).toHaveLength(2);
    expect(floor.walls).toEqual(expect.arrayContaining([{ x: 1, y: 2, w: 1, h: 0 }, { x: 2, y: 3, w: 0, h: 1 }]));
  });

  it('puts a door in place of the wall it is in', () => {
    const [floor] = build([...spread('floor', 4, 4), put('wall', 1.75, 0, 0.5, 6), put('wall', 1.75, 1, 0.5, 6), put('door', 2, 0.5, 0.5, 6)]).floors;
    expect(floor.gates).toEqual([{ x: 2, y: 3, w: 0, h: 1 }]);
    expect(floor.walls).toEqual([{ x: 2, y: 2, w: 0, h: 1 }]);
  });

  it('keeps heights, water-level to hill, as steps from the usual one', () => {
    const [floor] = build([...spread('floor', 5, 2, 3), put('floor', 5, 0, 5), put('floor', 5, 1, 2)]).floors;
    expect(floor.elevation).toEqual({ '5,1': 2, '5,0': -1 });
  });

  it('does not take a doorstep for a hill, or a table for a longer one', () => {
    const [floor] = build([...spread('floor', 6, 2), ...spread('floor', 2, 1, 0.5), put('table', 4.5, 1.5, 0.5)]).floors;
    expect(floor.elevation).toEqual({});
    expect(Object.values(floor.terrain).filter((kind) => kind === 'table')).toHaveLength(2);
  });

  it('takes a wall and floor in one tile apart, however it is turned (§223)', () => {
    const known: Catalogue = { ...KNOWN, both: ['hall wall/floor', '', 1, 2, 2.5, 2, 0, 0, 0, 1] };
    const walls = (turn: number) => {
      const [floor] = build([...spread('floor', 6, 6).filter((p) => !(p.x >= 2 && p.x < 4 && p.z >= 2 && p.z < 4)), put('both', 2, 2, 0, turn)], known).floors;
      expect(Object.values(floor.terrain).filter((kind) => kind === 'floor')).toHaveLength(36);
      return floor.walls;
    };
    // Turned clockwise from above, its wall goes from the near edge to the left one.
    expect(walls(0)).toEqual([{ x: 2, y: 4, w: 2, h: 0 }]);
    expect(walls(6)).toEqual([{ x: 2, y: 2, w: 0, h: 2 }]);
    expect(walls(12)).toEqual([{ x: 2, y: 2, w: 2, h: 0 }]);
  });

  it('goes by the name before the tags, and stands nobody on the furniture (§223)', () => {
    const known: Catalogue = {
      ...KNOWN,
      mossy: ['old slab', 'stone | moss', 1, 1, 0.5, 1, 0, 0, 0],
      heap: ['coal heap', 'fence | door', 0, 1, 1, 0.5, 0, 0.5, 0],
      stall: ['market stall', '', 1, 1, 2, 1, 0, 0, 0],
      lamp: ['street lantern', '', 1, 1, 2, 1, 0, 0, 0],
      arch: ['hall archway | wall', '', 1, 2, 2, 0.5, 0, 0, 0],
    };
    const [floor] = build([...spread('mossy', 6, 4), put('heap', 1.5, 1.5, 0.5), put('stall', 3, 1, 0.5), put('lamp', 5, 3, 0.5), put('arch', 0, 2.75, 0.5)], known).floors;
    expect(floor.gates).toEqual([]);
    expect(floor.walls).toEqual([]);
    expect(floor.elevation).toEqual({});
    expect(floor.terrain).toMatchObject({ '1,2': 'floor', '3,2': 'table', '5,0': 'floor' });
    expect(floor.lights.map((l) => l.at)).toEqual([{ x: 5, y: 0 }]);
  });

  it('makes a second floor, stairs to it and a landing at their head', () => {
    const upper = spread('floor', 4, 4, 2).filter((p) => p.x || p.z);
    const map = build([...spread('floor', 4, 4), put('stairs', 0, 0, 0.5), ...upper, put('torch', 2.5, 2.5, 3.5), put('roof', 0, 0, 5)]);
    expect(map.floors).toHaveLength(2);
    expect(map.floors[0].flights).toEqual([{ x: 0, y: 3 }]);
    expect(map.floors[1].terrain['0,3']).toBe('floor');
    expect(map.floors.map((f) => f.lights.map((l) => l.at))).toEqual([[], [{ x: 2, y: 1 }]]);
  });

  describe('what nothing here is (§273)', () => {
    const known: Catalogue = {
      ...KNOWN,
      chair: ['oak chair', '', 0, 0.5, 1, 0.5, 0, 0.5, 0],
      footstool: ['tiny stool', '', 0, 0.45, 0.2, 0.45, 0, 0.1, 0],
      cauldron: ['iron cauldron', '', 1, 1, 0.5, 1, 0, 0, 0],
      taxi: ['old taxi', '', 0, 2, 1.5, 1, 0, 0.75, 0],
      pots: ['hanging pottery', '', 0, 1, 1, 1, 0, 0.5, 0],
      tent: ['canvas tent 02', '', 0, 1, 1.5, 1, 0, 0.75, 0],
      idol: ['wicker idol', '', 0, 1, 1, 1, 0, 0.5, 0],
      mat: ['reed mat thing', '', 0, 1, 0.1, 1, 0, 0.05, 0],
      nameless: [' | oddments', '', 0, 1, 1, 1, 0, 0.5, 0],
    };
    const on = (...pieces: Piece[]) => build([...spread('floor', 6, 4), ...pieces], known);

    it('becomes the nearest thing that acts the same', () => {
      const { floors, left } = on(put('chair', 0.5, 0.5, 0.5), put('cauldron', 2, 0, 0.5), put('taxi', 4, 1.5, 0.5));
      expect(floors[0].terrain).toMatchObject({ '0,3': 'bench', '2,3': 'barrel', '3,2': 'cart', '4,2': 'cart' });
      // Nobody stands on a cauldron, though it comes as a tile.
      expect(floors[0].elevation).toEqual({});
      expect(left).toEqual([]);
    });

    it('is left out when it is too small to matter, or hangs', () => {
      const { floors, left } = on(put('footstool', 0.5, 0.5, 0.5), put('pots', 2.5, 0.5, 0.5));
      expect(floors[0].terrain).toMatchObject({ '0,3': 'floor', '2,3': 'floor' });
      expect(left).toEqual([]);
    });

    it('gives way to a real one in the same square, whichever was put down first', () => {
      const pair = [put('table', 2, 1.5, 0.5), put('chair', 1.5, 1.5, 0.5)];
      for (const pieces of [pair, [...pair].reverse()]) expect(on(...pieces).floors[0].terrain['1,2']).toBe('table');
    });

    it('is named when nothing is like it, the most first', () => {
      const map = on(put('idol', 0.5, 0.5, 0.5), put('tent', 2.5, 0.5, 0.5), put('tent', 4.5, 0.5, 0.5), put('mat', 0.5, 2.5, 0.5), put('nameless', 4.5, 2.5, 0.5));
      expect(map.left).toEqual([['canvas tent', 2], ['wicker idol', 1], ['something with no name', 1]]);
      expect(slabSaid(map, 1)).toContain('Nothing here is like these, so they were left out: canvas tent (2), wicker idol, something with no name.');
      const many = Array.from({ length: 8 }, (_, i): [string, number] => [`thing ${'abcdefgh'[i]}`, 1]);
      expect(slabSaid({ ...map, left: many }, 1)).toContain('thing f, and 2 more kinds.');
    });
  });

  it('leaves out a stranger and says so', () => {
    const map = build([...spread('floor', 4, 3), put('mod', 1, 1)]);
    expect(map).toMatchObject({ unknown: 1, guess: false });
    expect(slabSaid(map, 1)).toMatch(/12 squares on 1 floor, .* 1 piece not in your index\.json was left out/);
  });

  it('is nothing when there is nowhere to stand', () => {
    expect(buildOf([put('table', 1, 1)], KNOWN)).toBeNull();
  });
});

describe('a build whose pieces are not known', () => {
  it('finds the ground and the walls by where they sit', () => {
    const walls = [0, 1, 2, 3].flatMap((i) => [put('b', i, 2.5, 0.5), put('b', 2.5, i, 0.5, 6)]);
    const map = build([...spread('a', 6, 6), ...walls, put('c', 1.37, 2.81, 0.5, 5)], {});
    expect(map.guess).toBe(true);
    expect(Object.keys(map.floors[0].terrain)).toHaveLength(36);
    expect(map.floors[0].walls.length).toBeGreaterThan(0);
    expect(slabSaid(map, 1)).toMatch(/36 squares of ground.*check them/);
  });

  it('tells a floor over a floor from blocks of cliff', () => {
    const walls = [0, 1, 2, 3, 4, 5].map((i) => put('b', i, 2.5, 0.5));
    const inn = build([...spread('a', 6, 6), ...spread('a', 6, 6, 2.5), ...walls], {});
    expect(inn.floors[0].walls).toEqual([{ x: 0, y: 3, w: 6, h: 0 }]);
    const cliff = build([...spread('a', 6, 2), ...spread('a', 3, 1, 2), ...spread('a', 3, 1, 4)], {});
    expect(cliff.floors[0].elevation).toEqual({ '0,1': 4, '1,1': 4, '2,1': 4 });
  });

  it('fills the gaps that two-square tiles leave, and goes no wider', () => {
    const map = build([...spread('a', 3, 3, 0, 2).filter((_, i) => i % 2), ...spread('b', 3, 3, 0, 2).filter((_, i) => i % 2 === 0)], {});
    const { terrain } = map.floors[0];
    expect(Object.keys(terrain).length).toBeGreaterThanOrEqual(25);
    for (const key of Object.keys(terrain)) expect(key.split(',').map(Number).every((n) => n >= 0 && n < 6)).toBe(true);
  });
});

describe('a build in several slabs (§271)', () => {
  const part = (pieces: Piece[], x = 0, y = 0, up = 0) => ({ pieces, x, y, up });
  const four = spread('floor', 4, 4);

  it('puts each where it is told, counted from the top left', () => {
    const map = joined([part(four), part(spread('grass', 2, 1, 0, 2), 4, 2)], KNOWN)!;
    expect(map).toMatchObject({ across: 8, down: 4 });
    expect(map.floors[0].terrain).toMatchObject({ '3,3': 'floor', '4,2': 'grass', '7,3': 'grass' });
    expect(map.floors[0].terrain['4,1']).toBeUndefined();
    // The last of them does not have to be the one that reaches furthest.
    expect(joined([part(four, 4, 4), part(four)], KNOWN)).toMatchObject({ across: 8, down: 8 });
  });

  it('keeps a wall on the seam, which either slab alone would lose', () => {
    const walled = [...four, ...[0, 1, 2, 3].map((z) => put('wall', 3.5, z, 0.5, 6))];
    expect(build(walled).floors[0].walls).toEqual([]);
    expect(joined([part(walled), part(four, 4)], KNOWN)!.floors[0].walls).toEqual([{ x: 4, y: 0, w: 0, h: 4 }]);
  });

  it('raises a part, on the ground height they share', () => {
    const map = joined([part(four), part(spread('floor', 2, 2), 4, 0, 2)], KNOWN)!;
    expect(map.floors[0].elevation).toEqual({ '4,0': 2, '5,0': 2, '4,1': 2, '5,1': 2 });
  });

  it('measures them, and guesses at them all together', () => {
    expect(sizesOf([four, spread('grass', 3, 1, 0, 2), []], KNOWN)).toEqual([
      { across: 4, down: 4 },
      { across: 6, down: 2 },
      { across: 0, down: 0 },
    ]);
    // One stranger among known pieces is left out. A slab of nothing else is still not guessed at.
    expect(sizesOf([four, [put('mod', 0, 0)]], KNOWN)[1]).toEqual({ across: 0, down: 0 });
    expect(joined([part(four), part([put('mod', 0, 0)], 4)], KNOWN)).toMatchObject({ across: 4, unknown: 1, guess: false });
  });
});

describe('traps and webs from a slab', () => {
  const assets: Catalogue = {
    ...KNOWN,
    bear: ['bear trap 01 | trap', 'bear | trap | floor', 0, 0.71, 0.25, 0.85, 0, 0.13, 0],
    plate: ['pressure plate trap 01', 'trap | pressureplate', 1, 1, 0.25, 1, 0.5, 0.125, 0.5],
    web: ['spiderweb02 | web', 'trap | web | floor | cobweb', 0, 1, 0.15, 2.05, 0, 0.08, 0],
    mounted: ['spiderweb05 | web', 'trap | web | wall', 0, 1.05, 2.02, 0.4, 0, 1.01, 0],
    palisade: ['palisade spikes | palisade', 'spike | trap', 0, 0.9, 1.25, 1.3, 0, 0.625, 0],
  };

  it('arms prop and tile traps and imports rotated webs as difficult ground', () => {
    const ground = spread('floor', 6, 4).filter((piece) => piece.x !== 0 || piece.z !== 1);
    const map = build([...ground, put('plate', 0, 1), put('bear', 1.5, 2.5, 0.5),
      put('bear', 1.5, 2.5, 0.5), put('web', 4, 1.5, 0.5, 6), put('mounted', 5.5, 3.5, 0.5),
      put('palisade', 5.5, 0.5, 0.5)], assets);
    const [floor] = map.floors;
    expect(floor.traps).toEqual([{ x: 0, y: 2, note: 'Pressure plate trap' }, { x: 1, y: 1, note: 'Bear trap' }]);
    expect(floor.terrain['0,2']).toBe('floor');
    expect(floor.terrain['5,3']).toBe('fence');
    expect(Object.keys(floor.terrain).filter((key) => floor.terrain[key] === 'web').sort()).toEqual(['3,2', '4,2']);
    expect(map.hazardsLeft).toEqual([['spiderweb05 (wall-mounted or hanging)', 1]]);
    expect(slabSaid(map, 1)).toContain('The import skipped spiderweb05 (wall-mounted or hanging).');
    expect(slabSaid(map, 1)).toContain('Armed 2 traps. They stay hidden until sprung.');
    expect(slabSaid(map, 1)).toContain('Laid webbing on 2 squares as difficult terrain.');
    expect(roleOf(assets.plate)).toBeNull();

    const laid = laySlab(draft(), map, 0);
    const layout = hydrateLayout(JSON.parse(JSON.stringify(laid.layout)))!;
    const dungeon = dungeonFrom(laid.mapSeed, laid.mapSize, laid.mapRooms, layout);
    const terrain = hydrateTerrain(JSON.parse(JSON.stringify(laid.terrain)))!;
    const route = [{ x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }];
    const armed = trapsOn(dungeon, route);
    expect(armed).toEqual([{ x: 1, y: 1, note: 'Bear trap' }]);
    expect(trapsOn(dungeon, route, springTraps({ sprung: [] }, armed).sprung)).toEqual([]);
    const walk = walkMap({ dungeon, terrain, elevation: laid.elevation ?? {} }, { x: 3, y: 1 }, 20);
    expect(walk.cost.get('3,2')).toBe(10);
    expect(walk.cost.get('2,1')).toBe(5);
  });

  it('attaches hazards to their own floors and shifts them into the saved layout', () => {
    const map = build([
      ...spread('floor', 5, 4), ...spread('floor', 5, 4, 2),
      put('bear', 1.5, 1.5, 0.5), put('bear', 1.5, 1.5, 2.5), put('web', 3.5, 1, 2.5),
      put('web', 0.5, 1.5, 1.2),
    ], assets);
    expect(map.floors.map((floor) => floor.traps.length)).toEqual([1, 1]);
    expect(Object.values(map.floors[0].terrain)).not.toContain('web');
    expect(map.floors[1].terrain).toMatchObject({ '3,2': 'web', '3,3': 'web' });
    expect(map.hazardsLeft).toEqual([['spiderweb02 (no usable floor)', 1]]);
    const laid = laySlab(draft(), map, 0);
    expect(laid.layout!.traps).toEqual([
      { x: 1, y: 2, note: 'Bear trap' },
      { x: STOREY + 1, y: 2, note: 'Bear trap' },
    ]);
    const upperWeb = keyOf({ x: STOREY + 3, y: 2 });
    expect(laid.terrain![upperWeb]).toBe('web');
    const replaced = laySlab(laid, build(spread('floor', 4, 4)), 0);
    expect(replaced.layout!.traps).toEqual([{ x: STOREY + 1, y: 2, note: 'Bear trap' }]);
    expect(replaced.terrain![upperWeb]).toBe('web');
  });
});

describe('laying it down', () => {
  const two: SlabMap = build([...spread('floor', 4, 4), put('stairs', 0, 0, 0.5), ...spread('floor', 4, 4, 2.5).filter((p) => p.x || p.z)]);

  it('takes the place of a floor, and adds its own above when that is the last', () => {
    const laid = laySlab(draft(), two, 0);
    expect(floorsFor(draft(), two, 0)).toBe(2);
    expect(laid.layout).toMatchObject({ storeys: 2, flights: [{ x: 0, y: 3 }] });
    expect(laid.layout!.rooms.map((r) => r.id)).toEqual([1, 2]);
    expect(laid.terrain![`${STOREY + 1},1`]).toBe('floor');
    expect(laid.mapRooms).toBe(0);
  });

  it('§272: leaves a wall round the stairwell on the floor it stands on', () => {
    const upper = spread('floor', 4, 4, 2).filter((p) => p.x || p.z);
    const known: Catalogue = { ...KNOWN, step: ['wood stairs', '', 1, 1, 1, 1, 0, 0, 0] };
    const steps = [0.5, 1.5].map((y) => put('step', 0, 0, y));
    const { floors } = build([...spread('floor', 4, 4), ...steps, ...upper, put('wall', 0, 1, 2.5), put('wall', 2, 1, 0.5)], known);
    expect(floors[0].flights).toEqual([{ x: 0, y: 3 }]);
    expect(floors[0].walls).toEqual([{ x: 2, y: 3, w: 1, h: 0 }]);
    expect(floors[1].walls).toEqual([{ x: 0, y: 3, w: 1, h: 0 }]);
  });

  it('§272: can be walked on all over, whatever shape it is and whatever it is made of', () => {
    // An L of grass. Only one arm of it fits in an oblong.
    const laid = laySlab(draft(), build([...spread('grass', 4, 1, 0, 2), ...spread('grass', 1, 4, 0, 2)]), 0);
    const { mapSeed, mapSize, mapRooms, layout, terrain = {} } = laid;
    const dungeon = dungeonFrom(mapSeed, mapSize, mapRooms, layout);
    const squares = Object.keys(terrain).map(squareOf);
    expect(squares).toHaveLength(28);
    expect(squares.filter((at) => !walkable({ dungeon, terrain, elevation: {} }, at))).toEqual([]);
    expect(walkable({ dungeon, terrain, elevation: {} }, { x: 7, y: 0 })).toBe(false);
  });

  it('leaves the floors above it alone when there are some', () => {
    const before = laySlab(draft(), two, 0);
    const after = laySlab(before, build(spread('floor', 3, 3)), 0);
    expect(floorsFor(before, two, 0)).toBe(1);
    expect(after.layout!.storeys).toBe(2);
    expect(after.terrain!['3,3']).toBeUndefined();
    expect(after.terrain![`${STOREY + 1},1`]).toBe('floor');
    // The stairs went with the floor they stood on.
    expect(after.layout!.flights).toEqual([]);
  });

  it('cuts one that is too large, and says so', () => {
    const map = build(spread('grass', 70, 4, 0, 2));
    expect(Object.keys(map.floors[0].terrain).every((key) => Number(key.split(',')[0]) < 128)).toBe(true);
    expect(slabSaid(map, 1)).toMatch(/140 by 8 squares. The part past 128 by 96 is left off/);
  });
});
