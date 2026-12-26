import { describe, expect, it } from 'vitest';
import type { DungeonMapFields } from './dungeons';
import { layForeign, readForeign, saidOf, tooLarge } from './uvtt';

const PNG = 'iVBORw0KGgo=';
const file = (parts: Record<string, unknown> = {}, size = { x: 20, y: 15 }) =>
  JSON.stringify({ format: 0.3, resolution: { map_origin: { x: 0, y: 0 }, map_size: size, pixels_per_grid: 70 }, ...parts });
const read = (parts: Record<string, unknown> = {}, size?: { x: number; y: number }) => readForeign(file(parts, size))!;
const p = (x: number, y: number) => ({ x, y });

describe('reading a Universal VTT map (§219)', () => {
  it('turns down what is not one', () => {
    for (const text of ['', 'null', '[]', '{}', '{"resolution":{}}', '{"resolution":{"map_size":{"x":0,"y":4}}}', '{"resolution":{"map_size":{"x":"9","y":4}}}']) {
      expect(readForeign(text)).toBeNull();
    }
  });

  it('puts a wall on a grid line where it was drawn', () => {
    expect(read({ line_of_sight: [[p(2, 1), p(2, 4)]] }).walls).toEqual([{ x: 2, y: 1, w: 0, h: 3 }]);
    expect(read({ line_of_sight: [[p(2, 1), p(5, 1)]] }).walls).toEqual([{ x: 2, y: 1, w: 3, h: 0 }]);
  });

  it('keeps a room closed, whatever the angle of its walls', () => {
    // A diamond. Walk out from its middle: every way must meet a wall.
    const { walls } = read({ line_of_sight: [[p(8, 2), p(13, 7), p(8, 12), p(3, 7), p(8, 2)]] });
    const shut = new Set<string>();
    for (const w of walls) {
      for (let i = 0; i < w.w + w.h; i++) {
        shut.add(w.w ? `${w.x + i},${w.y - 1}|${w.x + i},${w.y}` : `${w.x - 1},${w.y + i}|${w.x},${w.y + i}`);
      }
    }
    const seen = new Set(['8,7']);
    const queue = [p(8, 7)];
    for (let at = queue.pop(); at; at = queue.pop()) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const to = p(at.x + dx, at.y + dy);
        const [a, b] = dx + dy > 0 ? [at, to] : [to, at];
        if (to.x < 0 || to.y < 0 || to.x > 19 || to.y > 14) continue;
        if (shut.has(`${a.x},${a.y}|${b.x},${b.y}`) || seen.has(`${to.x},${to.y}`)) continue;
        seen.add(`${to.x},${to.y}`);
        queue.push(to);
      }
    }
    expect(seen.has('0,0')).toBe(false);
    expect(seen.size).toBeGreaterThan(30);
  });

  it('measures from the origin the file gives', () => {
    const text = JSON.stringify({
      resolution: { map_origin: p(10, 5), map_size: p(20, 15) },
      line_of_sight: [[p(12, 6), p(12, 9)]],
      lights: [{ position: p(13.5, 6.5), range: 4 }],
    });
    expect(readForeign(text)).toMatchObject({ walls: [{ x: 2, y: 1, w: 0, h: 3 }], lights: [{ at: p(3, 1) }] });
  });

  it('takes a door out of the wall it is in, open or shut', () => {
    const map = read({
      line_of_sight: [[p(5, 0), p(5, 10)]],
      portals: [
        { bounds: [p(5, 3), p(5, 4)], closed: true },
        { bounds: [p(5, 7), p(5, 8)], closed: false },
      ],
    });
    expect(map.gates).toEqual([{ x: 5, y: 3, w: 0, h: 1 }, { x: 5, y: 7, w: 0, h: 1, open: true }]);
    expect(map.walls).toEqual([
      { x: 5, y: 0, w: 0, h: 3 },
      { x: 5, y: 4, w: 0, h: 3 },
      { x: 5, y: 8, w: 0, h: 2 },
    ]);
  });

  it('finds the side a narrow door sits on', () => {
    expect(read({ portals: [{ bounds: [p(5, 3.6), p(5, 3.9)], closed: true }] }).gates).toEqual([{ x: 5, y: 3, w: 0, h: 1 }]);
  });

  it('halves a light between bright and dim, and drops one off the map', () => {
    const { lights } = read({ lights: [{ position: p(4.5, 6.5), range: 8 }, { position: p(90, 1), range: 8 }, { position: p(1, 1) }] });
    expect(lights).toEqual([{ label: 'Light', at: p(4, 6), bright: 20, dim: 20 }]);
  });

  it('has the picture out when it is one', async () => {
    expect(read({ image: PNG }).picture?.type).toBe('image/png');
    expect(read({ image: `data:image/png;base64,${PNG}` }).picture?.type).toBe('image/png');
    expect(read({ image: '***' }).picture).toBeNull();
    expect(read({ image: btoa('<svg onload=x>') }).picture).toBeNull();
  });

  it('says what it left off', () => {
    const big = read({ line_of_sight: [[p(140, 1), p(140, 9)]], objects_line_of_sight: [[p(1, 1), p(2, 2)]] }, { x: 150, y: 20 });
    expect(big.walls).toEqual([]);
    expect(tooLarge(big)).toBe(true);
    expect(saidOf(big)).toMatch(/150 by 20 squares.*left off.*Furniture/);
  });
});

describe('laying it on a floor', () => {
  const map = read({ line_of_sight: [[p(2, 1), p(2, 4)]], lights: [{ position: p(4.5, 6.5), range: 8 }] });
  const plain: DungeonMapFields = { mapSeed: 's', mapSize: 'large', mapRooms: 9 };

  it('takes the place of the generated rooms', () => {
    expect(layForeign(plain, map, 0, 'small')).toMatchObject({
      mapSize: 'small', mapRooms: 0, layout: { rooms: [], walls: [{ x: 2, y: 1, w: 0, h: 3 }] }, lights: [{ at: p(4, 6) }],
    });
  });

  it('changes one floor and leaves the others, and rooms drawn by hand', () => {
    const room = { id: 1, x: 1, y: 1, w: 4, h: 4 };
    const old = { x: 9, y: 0, w: 0, h: 2 };
    const upstairs = { ...old, x: 1009 };
    const draft: DungeonMapFields = {
      ...plain,
      art: [0, 1000].map(x => ({ id: String(x), x, y: 0, w: 8, h: 8 })),
      layout: { rooms: [room], corridors: [], doors: [], storeys: 2, walls: [old, upstairs] },
      lights: [{ label: 'Lamp', at: p(3, 3), bright: 5, dim: 5 }, { label: 'Lamp', at: p(1003, 3), bright: 5, dim: 5 }],
    };
    const next = layForeign(draft, map, 1, 'small');
    expect(next.art).toEqual([draft.art![0]]);
    expect(next.mapSize).toBe('large');
    expect(next.layout).toMatchObject({ rooms: [room], walls: [old, { x: 1002, y: 1, w: 0, h: 3 }] });
    expect(next.lights!.map((l) => l.at)).toEqual([p(3, 3), p(1004, 6)]);
  });
});
