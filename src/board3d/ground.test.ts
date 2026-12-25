import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { layGround, meshGround, SIDES, surfaceAt } from './ground';
import type { GroundInput } from './ground';
import { dungeonFrom } from '../engine/dungeon';
import { STEP_H } from '../engine/orbit';

const rooms = (over: Partial<GroundInput> = {}): GroundInput => ({
  dungeon: dungeonFrom('s', 'small', 0, {
    rooms: [{ id: 1, x: 2, y: 2, w: 4, h: 3 }, { id: 2, x: 12, y: 2, w: 3, h: 3 }],
    corridors: [{ points: [{ x: 5, y: 3 }, { x: 8, y: 3 }, { x: 12, y: 3 }] }],
    doors: [{ x: 5, y: 3 }, { x: 12, y: 3, locked: true }],
  }),
  terrain: {},
  elevation: {},
  ...over,
});
const white = () => new Color(1, 1, 1);

describe('the ground of the 3D board', () => {
  it('walls a room where the map ends and leaves the way out open', () => {
    const { edges } = layGround(rooms());
    const at = (x: number, y: number) => edges.filter((e) => e.at.x === x && e.at.y === y).map((e) => e.side);
    expect(at(2, 2)).toEqual([0, 3]);
    expect(at(5, 3)).toEqual([]);
    expect(at(8, 3)).toEqual([0, 2]);
  });

  it('puts each door on the side the corridor leaves by', () => {
    const { doorways } = layGround(rooms());
    expect(doorways).toEqual([
      { at: { x: 5, y: 3 }, side: 1, locked: false },
      { at: { x: 12, y: 3 }, side: 3, locked: true },
    ]);
  });

  it('builds nothing the party has not found, and does not hint at it with a wall', () => {
    const known = new Set(['2,2', '3,2', '4,2', '5,3']);
    const ground = layGround(rooms({ known }));
    expect(ground.cells).toHaveLength(4);
    // 4,2 has more room to the east and south. The party has not seen it, so
    // there is no wall there and no floor either.
    expect(ground.edges.filter((e) => e.at.x === 4).map((e) => e.side)).toEqual([0]);
    expect(ground.doorways).toHaveLength(1);
    for (const mesh of meshGround(rooms({ known }), ground, white).values()) {
      const at = mesh.getAttribute('position');
      for (let i = 0; i < at.count; i++) expect(at.getX(i)).toBeLessThanOrEqual(6);
    }
  });

  it('stands a wall up for the pointer and the feet on the floor', () => {
    const ground = layGround(rooms({ terrain: { '3,3': 'wall' }, elevation: { '3,3': 1, '4,3': 2, '2,3': -1 } }));
    expect(ground.topAt(3, 3)).toBeGreaterThan(1);
    expect(ground.floorAt({ x: 3, y: 3 })).toBe(STEP_H);
    expect(ground.topAt(4, 3)).toBe(2 * STEP_H);
    expect(ground.topAt(2, 3)).toBe(-STEP_H);
    expect(ground.topAt(39, 29)).toBe(0);
  });

  it('has no room walls in open country, and grass under it', () => {
    const open: GroundInput = {
      dungeon: dungeonFrom('s', 'small', 0, { rooms: [], corridors: [], doors: [] }),
      terrain: { '1,1': 'water', '2,2': 'floor', '4,4': 'wall' },
      elevation: {},
    };
    const ground = layGround(open);
    expect(ground.edges).toEqual([]);
    const meshes = meshGround(open, ground, white);
    expect([...meshes.keys()].sort()).toEqual(['cliff', 'grass', 'stone', 'wall', 'water']);
  });

  it('floors a table with whatever is beside it', () => {
    const terrain = { '2,2': 'planks', '3,2': 'table', '5,5': 'table', '1,1': 'earth' } as const;
    expect(surfaceAt(terrain, 3, 2, true)).toBe('wood');
    expect(surfaceAt(terrain, 5, 5, true)).toBe('stone');
    expect(surfaceAt(terrain, 5, 5, false)).toBe('grass');
    expect(surfaceAt(terrain, 1, 1, true)).toBe('earth');
  });

  it('faces every triangle outwards', () => {
    const input = rooms({ terrain: { '3,3': 'wall' }, elevation: { '4,3': 2 } });
    for (const mesh of meshGround(input, layGround(input), white).values()) {
      const p = mesh.getAttribute('position');
      const n = mesh.getAttribute('normal');
      for (let i = 0; i < p.count; i += 3) {
        const v = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
        const a = v[1].map((c, k) => c - v[0][k]);
        const b = v[2].map((c, k) => c - v[0][k]);
        const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        expect(cross[0] * n.getX(i) + cross[1] * n.getY(i) + cross[2] * n.getZ(i)).toBeGreaterThan(0);
      }
    }
    expect(SIDES).toHaveLength(4);
  });
});

describe('walls and doors between squares (§219)', () => {
  const split = (over: Partial<GroundInput> = {}) => {
    const base = rooms(over);
    return layGround({
      ...base,
      dungeon: {
        ...base.dungeon,
        walls: [{ x: 4, y: 2, w: 0, h: 2 }, { x: 2, y: 2, w: 2, h: 0 }],
        gates: [{ x: 4, y: 4, w: 0, h: 1, open: true }],
      },
    }).between;
  };

  it('stand on the line, on the higher floor, and not where the room ends anyway', () => {
    const { walls, gates } = split({ elevation: { '4,3': 2 } });
    expect(walls.map(({ x, y, level }) => [x, y, level])).toEqual([[4, 2.5, false], [4, 3.5, false]]);
    expect(walls.map((w) => w.floor)).toEqual([0, 2 * STEP_H]);
    expect(gates).toMatchObject([{ x: 4, y: 4.5, open: true }]);
  });

  it('show from the side the party knows, and not at all from neither', () => {
    expect(split({ known: new Set(['3,2']) }).walls).toHaveLength(1);
    expect(split({ known: new Set(['12,2']) })).toEqual({ walls: [], gates: [] });
  });
});
