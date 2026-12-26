import { expect, it } from 'vitest';
import type { DungeonMapFields } from './dungeons';
import type { DungeonLayout } from './engine/dungeon';
import { sidesOf } from './engine/edges';
import { LIGHT_KINDS } from './engine/light';
import { STOREY } from './engine/storeys';
import { joined, roleOf } from './slab';
import { readIndex, readSlab } from './slabText';
import type { Asset, Catalogue } from './slabText';
import { slabsOf, slabsSaid } from './slabWrite';
import { squareOf } from './terrain';

/*
  §272. Every map here is written as a slab and read back by the reader that
  §222 and §223 tried on real TaleSpire builds.
*/
const ids: Record<string, string> = {};
const KNOWN: Catalogue = {};
const has = (title: string, tile: 0 | 1, w: number, h: number, d: number, tags = '') => {
  const id = (Object.keys(ids).length + 1).toString(16).padStart(32, '0');
  ids[title] = id;
  // A tile is measured from its corner, and a prop from the middle of its foot.
  KNOWN[id] = [title, tags, tile, w, h, d, tile ? w / 2 : 0, h / 2, tile ? d / 2 : 0];
};
has('dungeon floor', 1, 1, 0.5, 1);
has('broken dungeon floor', 1, 1, 0.5, 1);
has('stone floor large', 1, 2, 0.5, 2);
has('tavern floor', 1, 1, 0.5, 1);
has('grass', 1, 1, 0.5, 1);
has('dungeon wall', 1, 1, 2, 0.5);
has('dungeon wall corner', 1, 1, 2, 1);
has('dungeon stairs', 1, 1, 1, 1);
has('dungeon door', 0, 1, 2, 0.3);
has('dungeon door double', 0, 2, 2, 0.3);
has('table', 0, 0.9, 0.9, 0.9);
has('long table', 0, 1.9, 0.9, 0.9);
has('barrel', 0, 0.7, 1, 0.7);
has('chest', 0, 0.8, 0.6, 0.5);
has('pine tree', 0, 2, 5, 2);
has('torch', 0, 0.2, 0.6, 0.2);
has('candle', 0, 0.2, 0.3, 0.2);

const room = (id: number, x: number, y: number, w: number, h: number) => ({ id, x, y, w, h });
const mapOf = (layout: Partial<DungeonLayout>, rest: Partial<DungeonMapFields> = {}): DungeonMapFields => ({
  mapSeed: 's', mapSize: 'small', mapRooms: 0, layout: { rooms: [], corridors: [], doors: [], ...layout }, ...rest,
});
const without = (...titles: string[]) =>
  Object.fromEntries(Object.entries(KNOWN).filter(([, [title]]) => !titles.includes(title)));

const back = async (map: DungeonMapFields, known = KNOWN, most?: number) => {
  const made = (await slabsOf(map, known, most))!;
  const parts = await Promise.all(made.slabs.map(async (slab) => ({ ...slab, pieces: (await readSlab(slab.text))! })));
  return { made, parts, all: parts.flatMap((p) => p.pieces), map: joined(parts, known)! };
};
const used = (all: { id: string }[]) => new Set(all.map((p) => KNOWN[p.id][0]));

it('brings the rooms, the way between them and what is on the ground back the same', async () => {
  // The corner of the whole is the wall round it, one square out from the first room.
  const { map } = await back(
    mapOf(
      { rooms: [room(1, 1, 1, 4, 4), room(2, 8, 1, 3, 3)], corridors: [{ points: [{ x: 4, y: 2 }, { x: 8, y: 2 }, { x: 8, y: 2 }] }] },
      { terrain: { '1,1': 'planks', '2,1': 'grass', '3,3': 'barrel', '9,2': 'chest', '1,3': 'table', '1,4': 'table', '8,1': 'wall' } },
    ),
  );
  expect(map.floors).toHaveLength(1);
  const { terrain, walls, elevation } = map.floors[0];
  expect(Object.keys(terrain)).toHaveLength(16 + 3 + 9 - 1);
  expect(terrain).toMatchObject({ '1,1': 'planks', '2,1': 'grass', '3,3': 'barrel', '9,2': 'chest', '1,3': 'table', '1,4': 'table', '6,2': 'floor' });
  expect(terrain['8,1']).toBeUndefined();
  // Rock is a place with no floor. No wall is left standing in the open.
  expect(walls).toEqual([]);
  expect(elevation).toEqual({});
});

it('stands a wall along every side that is rock, and none across the way in', async () => {
  const { all } = await back(mapOf({ rooms: [room(1, 1, 1, 3, 2)], corridors: [{ points: [{ x: 3, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 1 }] }] }));
  // Round the room 10 sides less the way out, and round three squares of corridor 7.
  expect(all.filter((p) => KNOWN[p.id][0] === 'dungeon wall')).toHaveLength(9 + 7);
});

it('hangs doors where a square, or the line between two, has one', async () => {
  const { map, all } = await back(
    mapOf({
      rooms: [room(1, 1, 1, 4, 5), room(2, 8, 1, 6, 5)],
      corridors: [{ points: [{ x: 4, y: 2 }, { x: 8, y: 2 }, { x: 8, y: 2 }] }],
      doors: [{ x: 4, y: 2 }],
      walls: [{ x: 11, y: 1, w: 0, h: 2 }, { x: 11, y: 5, w: 0, h: 1 }],
      gates: [{ x: 11, y: 3, w: 0, h: 2, open: true }],
    }),
  );
  const { gates, walls } = map.floors[0];
  expect(gates.flatMap(sidesOf).sort()).toEqual(['11,3,w', '11,4,w', '5,2,w']);
  expect(walls.flatMap(sidesOf).sort()).toEqual(['11,1,w', '11,2,w', '11,5,w']);
  expect(used(all)).toContain('dungeon door double');
});

it('keeps the ground at its heights, and fills in under it', async () => {
  const { map, all } = await back(mapOf({ rooms: [room(1, 1, 1, 5, 4)] }, { elevation: { '2,2': 2, '3,2': 1, '5,4': -1 } }));
  expect(map.floors[0].elevation).toEqual({ '2,2': 2, '3,2': 1, '5,4': -1 });
  // The hill of two is four half steps higher, so no light shows under it.
  const under = all.filter((p) => KNOWN[p.id][0] === 'dungeon floor' && p.x === 1.5 && p.z === 2.5);
  expect(under.map((p) => p.y).sort()).toEqual([1, 1.5, 2, 2.5, 3]);
});

it('takes the stairs up to the next floor', async () => {
  const up = (x: number) => x + STOREY;
  const { map } = await back(
    mapOf(
      { rooms: [room(1, 1, 1, 5, 4), room(2, up(1), 1, 5, 4)], storeys: 2, flights: [{ x: 2, y: 2 }] },
      { terrain: { '4,4': 'barrel', [`${up(4)},4`]: 'chest' }, elevation: { '1,1': 1 } },
    ),
  );
  expect(map.floors).toHaveLength(2);
  expect(map.floors[0].flights).toEqual([{ x: 2, y: 2 }]);
  // The square of the stairs itself is read at the height of the top one.
  expect(map.floors[0].elevation).toEqual({ '1,1': 1, '2,2': 3 });
  expect(map.floors[0].terrain['4,4']).toBe('barrel');
  expect(map.floors[1].terrain['4,4']).toBe('chest');
  expect(Object.keys(map.floors[1].terrain)).toHaveLength(20);
});

it('puts a floor that starts higher up as high as it was', async () => {
  // A tower at one end of a yard, so the half with its upper floor has nothing at the bottom.
  const up = (x: number) => x + STOREY;
  const map = mapOf({ rooms: [room(1, 1, 1, 8, 8), room(2, up(25), 1, 8, 8)], storeys: 2 });
  const one = await back(map);
  const many = await back(map, KNOWN, one.made.slabs[0].text.length - 1);
  expect(many.made.slabs.map((slab) => slab.up)).toEqual([0, 2.5]);
  expect(many.map).toEqual(one.map);
});

it('keeps ground laid outside a room, and the stairs up from it', async () => {
  const up = (x: number) => x + STOREY;
  const planks = [1, 2, 3].flatMap((y) => [`${up(1)},${y}`, `${up(2)},${y}`]).filter((key) => key !== `${up(2)},2`);
  const { map } = await back(
    mapOf(
      { rooms: [room(1, 1, 1, 6, 3), room(2, up(3), 1, 4, 3)], storeys: 2, flights: [{ x: 2, y: 2 }] },
      { terrain: Object.fromEntries(planks.map((key) => [key, 'planks'])) },
    ),
  );
  expect(Object.keys(map.floors[1].terrain)).toHaveLength(18);
  expect(map.floors[0].flights).toEqual([{ x: 2, y: 2 }]);
});

it('turns a stair the way it goes up', async () => {
  // Unturned a stair rises towards the least x, and TaleSpire turns clockwise.
  for (const [key, turn] of [['2,3', 0], ['3,2', 6], ['4,3', 12], ['3,4', 18]] as const) {
    const { all } = await back(mapOf({ rooms: [room(1, 1, 1, 5, 5)] }, { terrain: { '3,3': 'stairs' }, elevation: { [key]: 1 } }));
    expect(all.filter((p) => KNOWN[p.id][0] === 'dungeon stairs').map((p) => p.turn)).toEqual([turn]);
  }
});

it('stands the lights up again, on the table when there is one', async () => {
  const light = (id: string, x: number, y: number) => {
    const { label, bright, dim } = LIGHT_KINDS.find((kind) => kind.id === id)!;
    return { label, bright, dim, at: { x, y } };
  };
  const lights = [light('torch', 1, 1), light('candle', 3, 3)];
  const { map, all } = await back(mapOf({ rooms: [room(1, 1, 1, 5, 4)] }, { lights, terrain: { '3,3': 'table' } }));
  expect(map.floors[0].lights).toEqual(expect.arrayContaining(lights));
  expect(all.find((p) => KNOWN[p.id][0] === 'candle')!.y).toBe(0.5 + 0.9);
});

it('cuts a big map into slabs TaleSpire will take, with where each goes', async () => {
  const map = mapOf(
    { rooms: [room(1, 1, 1, 30, 20)], walls: [{ x: 16, y: 1, w: 0, h: 9 }] },
    { terrain: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`${1 + ((i * 7) % 30)},${1 + ((i * 11) % 20)}`, 'barrel'])), elevation: { '20,5': 2 } },
  );
  const one = await back(map);
  const many = await back(map, KNOWN, one.made.slabs[0].text.length / 3);
  expect(one.made.slabs).toHaveLength(1);
  expect(many.made.slabs.length).toBeGreaterThan(2);
  expect(many.made.pieces).toBe(one.made.pieces);
  expect(many.map).toEqual(one.map);
  for (const { pieces } of many.parts) {
    // TaleSpire puts a slab down by its corner.
    for (const axis of ['x', 'y', 'z'] as const) expect(Math.min(...pieces.map((p) => p[axis]))).toBeLessThan(0.5);
  }
  expect(slabsSaid(many.made, map)).toMatch(/^Made [\d,]+ pieces in \d+ slabs/);
});

it('says what there is no piece for, and lays floor instead', async () => {
  const map = mapOf({ rooms: [{ ...room(1, 1, 1, 3, 3), hidden: true }] }, { terrain: { '1,1': 'water', '2,2': 'barrel' } });
  const { made, map: read } = await back(map, without('barrel', 'broken dungeon floor'));
  expect(made.missing.sort()).toEqual(['barrel', 'water']);
  expect(read.floors[0].terrain).toMatchObject({ '1,1': 'floor', '2,2': 'floor' });
  const said = slabsSaid(made, map);
  expect(said).toContain('nothing that fits for');
  expect(said).toContain('Hidden rooms are in it');
  expect(await slabsOf(map, {})).toBeNull();
});

it('leaves broken bits and withdrawn pieces out when there is a better one', async () => {
  const box = { m_Center: { x: 0.5, y: 0.25, z: 0.5 }, m_Extent: { x: 0.5, y: 0.25, z: 0.5 } };
  const file = readIndex(
    JSON.stringify({ Tiles: [
      { Id: 'a'.repeat(32), Name: 'Dungeon floor', Tags: [], IsDeprecated: true, ColliderBoundsBound: box },
      { Id: 'b'.repeat(32), Name: 'Old stone floor', Tags: [], ColliderBoundsBound: box },
    ] }),
  )!;
  expect(file['a'.repeat(32)][1]).toBe('withdrawn');
  const made = (await slabsOf(mapOf({ rooms: [room(1, 1, 1, 2, 2)] }), file))!;
  expect(new Set((await readSlab(made.slabs[0].text))!.map((p) => p.id))).toEqual(new Set(['b'.repeat(32)]));
  expect(used((await back(mapOf({ rooms: [room(1, 1, 1, 2, 2)] }))).all)).toEqual(new Set(['dungeon floor', 'dungeon wall']));
});

it('only picks a piece for what it would be read as', () => {
  const as = (asset: Asset) => roleOf(asset)?.as;
  expect(as(KNOWN[ids['dungeon wall']])).toBe('uprights');
  expect(roleOf(KNOWN[ids['tavern floor']])).toEqual({ as: 'ground', kind: 'planks' });
  expect(roleOf(KNOWN[ids.torch])).toMatchObject({ as: 'props', light: 'torch' });
});

it('writes a made-up dungeon of two hundred squares and more', async () => {
  const { map, made } = await back({ mapSeed: 'first light', mapSize: 'medium', mapRooms: 8 });
  const squares = Object.keys(map.floors[0].terrain);
  expect(squares.length).toBeGreaterThan(200);
  expect(squares.every((key) => squareOf(key).x >= 0)).toBe(true);
  expect(map.floors[0].gates.length).toBeGreaterThan(0);
  expect(map.floors[0].walls).toEqual([]);
  expect(made.missing).toEqual([]);
});
