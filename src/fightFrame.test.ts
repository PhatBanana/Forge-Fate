import { describe, expect, it } from 'vitest';
import { cameraOn, fightGround } from './fightFrame';
import { WHOLE_MAP, isVisible } from './engine/camera';
import { isoProjection } from './engine/iso';
import type { Token } from './components/DungeonMap';
import type { Dungeon } from './engine/dungeon';

const dungeon = {
  seed: 's', width: 48, height: 36, corridors: [], doors: [], traps: [],
  rooms: [{ id: 1, x: 2, y: 2, w: 8, h: 6 }, { id: 2, x: 36, y: 26, w: 8, h: 8 }],
} as unknown as Dungeon;
const token = (id: string, kind: Token['kind'], x: number, y: number, down = false): Token => ({
  id, kind, at: { x, y }, label: id, title: id, down,
});
const wren = token('w', 'character', 4, 4);

describe('§186: what a fight is framed on', () => {
  it('is the party, their room and whoever is near, with a square to spare', () => {
    expect(fightGround({ dungeon, tokens: [wren, token('g', 'monster', 12, 5)] })).toEqual({ x0: 1, y0: 1, x1: 14, y1: 9 });
  });

  it('leaves out the far end of the dungeon and the dead', () => {
    const near = fightGround({ dungeon, tokens: [wren] });
    expect(fightGround({ dungeon, tokens: [wren, token('ogre', 'monster', 40, 30), token('g', 'monster', 14, 4, true)] })).toEqual(near);
  });

  it('has whoever is up in it, however far off', () => {
    const ogre = { ...token('ogre', 'monster', 40, 30), active: true };
    expect(fightGround({ dungeon, tokens: [wren, ogre] })).toEqual({ x0: 1, y0: 1, x1: 42, y1: 32 });
  });

  it('is the monsters where no character is placed, and nothing on an empty map', () => {
    expect(fightGround({ dungeon, tokens: [token('ogre', 'monster', 40, 30)] })).toEqual({ x0: 35, y0: 25, x1: 45, y1: 35 });
    expect(fightGround({ dungeon, tokens: [] })).toBeNull();
    expect(cameraOn(null, { dungeon }, false, 0)).toEqual(WHOLE_MAP);
  });

  it('has everybody in it, in the plan and in the tactical view from every side', () => {
    const tokens = [wren, token('g', 'monster', 13, 9)];
    const ground = fightGround({ dungeon, tokens });
    const plan = cameraOn(ground, { dungeon }, false, 0);
    expect(plan.scale).toBeGreaterThan(2);
    for (const { at } of tokens) {
      expect(isVisible(plan, { x0: 0, y0: 0, w: 48, h: 36 }, { x: at.x + 0.5, y: at.y + 0.5 })).toBe(true);
      for (const facing of [0, 1, 2, 3]) {
        const camera = cameraOn(ground, { dungeon }, true, facing);
        const { frame, centreOf } = isoProjection(dungeon, {}, {}, facing);
        expect(camera.scale).toBeGreaterThan(1.2);
        expect(isVisible(camera, frame, centreOf(at))).toBe(true);
      }
    }
  });
});
