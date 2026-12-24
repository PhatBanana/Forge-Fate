import { describe, expect, it } from 'vitest';
import { FURNITURE, facingFor, flame } from './furniture';
import { SCENERY } from './scenery';
import { layGround } from './ground';
import { MARKS } from '../terrainMarks';
import { TERRAIN } from '../terrain';
import type { ElevationMap, TerrainMap } from '../terrain';
import { dungeonFrom } from '../engine/dungeon';

const place = (terrain: TerrainMap, elevation: ElevationMap = {}, rooms = true) =>
  layGround({
    dungeon: dungeonFrom('s', 'small', 0, {
      rooms: rooms ? [{ id: 1, x: 2, y: 2, w: 6, h: 6 }] : [], corridors: [], doors: [],
    }),
    terrain, elevation,
  });

describe('the building kit in 3D', () => {
  it('builds everything a DM can paint, and nothing is left undrawn on the plan', () => {
    const surfaces = ['wall', 'water', 'floor', 'planks', 'grass', 'earth'];
    const drawnByHand = ['wall', 'water', 'floor', 'pillar', 'rock', 'tree', 'rubble'];
    for (const { kind } of TERRAIN) {
      expect(kind in FURNITURE || kind in SCENERY || surfaces.includes(kind), kind).toBe(true);
      expect(!!MARKS[kind] || drawnByHand.includes(kind), kind).toBe(true);
    }
  });

  it('keeps each thing on its square, on the floor, and cheap to draw', () => {
    for (const [kind, build] of Object.entries(FURNITURE)) {
      const shape = build();
      shape.computeBoundingBox();
      const { min, max } = shape.boundingBox!;
      expect(min.y, kind).toBeGreaterThan(-0.06);
      expect(min.y, kind).toBeLessThan(0.06);
      for (const far of [-min.x, -min.z, max.x, max.z]) expect(far, kind).toBeLessThan(0.72);
      const { count } = shape.getAttribute('position');
      expect(count / 3, kind).toBeLessThan(1600);
      expect(Array.from(shape.getAttribute('position').array).every(Number.isFinite), kind).toBe(true);
    }
    expect(flame().getAttribute('position').count).toBeGreaterThan(0);
  });

  it('stands a bookcase against the wall it is next to', () => {
    const at = (x: number, y: number, terrain: TerrainMap = {}) => facingFor('bookcase', x, y, terrain, place(terrain));
    expect(at(4, 2)).toBe(0);
    expect(at(7, 4)).toBe(1);
    expect(at(4, 7)).toBe(2);
    expect(at(2, 4)).toBe(3);
    expect(at(4, 4, { '4,5': 'wall' })).toBe(2);
    expect(at(4, 4)).toBe(0);
  });

  it('runs stairs up to the higher ground', () => {
    const elevation = { '5,4': 1, '4,3': -1 };
    expect(facingFor('stairs', 4, 4, {}, place({}, elevation))).toBe(1);
    expect(facingFor('stairs', 4, 4, {}, place({}))).toBe(0);
  });

  it('turns a fence to join its neighbours', () => {
    const upright: TerrainMap = { '4,4': 'fence', '4,5': 'fence' };
    const across: TerrainMap = { '4,4': 'fence', '5,4': 'fence' };
    expect(facingFor('fence', 4, 4, upright, place(upright, {}, false))).toBe(1);
    expect(facingFor('fence', 4, 4, across, place(across, {}, false))).toBe(0);
  });
});
