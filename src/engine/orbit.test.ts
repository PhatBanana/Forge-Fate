import { describe, expect, it } from 'vitest';
import {
  DIST_MIN, FOV, PITCH_MAX, boundsOf, clampOrbit, eyeOf, facingOf, fitOrbit, panOrbit, pickPost, pickSquare, turnTowards,
} from './orbit';
import type { Orbit, Vec3 } from './orbit';

const towards = (from: Vec3, to: Vec3): Vec3 => {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const n = Math.hypot(d.x, d.y, d.z);
  return { x: d.x / n, y: d.y / n, z: d.z / n };
};
const flat = () => 0;
const board = { x0: 0, y0: 0, x1: 30, y1: 20 };

describe('the camera', () => {
  it('starts south of the board looking north, like the plan', () => {
    const eye = eyeOf(fitOrbit(board, 1.5));
    expect(eye.x).toBeCloseTo(15);
    expect(eye.z).toBeGreaterThan(20);
    expect(eye.y).toBeGreaterThan(5);
  });

  it('fits the whole board on the screen, whatever its shape', () => {
    for (const [on, aspect] of [[board, 1.6], [board, 0.5], [{ x0: 4, y0: 2, x1: 10, y1: 40 }, 1.6]] as const) {
      const orbit = fitOrbit(on, aspect);
      const eye = eyeOf(orbit);
      const look = towards(eye, { x: orbit.x, y: 0, z: orbit.z });
      const up = { y: Math.cos(orbit.pitch), z: -Math.sin(orbit.pitch) };
      for (const x of [on.x0, on.x1]) {
        for (const z of [on.y0, on.y1]) {
          const d = { x: x - eye.x, y: -eye.y, z: z - eye.z };
          const deep = d.x * look.x + d.y * look.y + d.z * look.z;
          const half = Math.tan(FOV / 2) * deep;
          expect(Math.abs(d.x)).toBeLessThanOrEqual(half * aspect);
          expect(Math.abs(d.y * up.y + d.z * up.z)).toBeLessThanOrEqual(half);
        }
      }
    }
  });

  it('pans the way the viewer sees it, at any facing', () => {
    const north: Orbit = { x: 5, z: 5, yaw: 0, pitch: 1, dist: 10 };
    expect(panOrbit(north, 1, 0)).toMatchObject({ x: 6, z: 5 });
    expect(panOrbit(north, 0, 1)).toMatchObject({ x: 5, z: 4 });
    // From the east, right on the screen is north on the map.
    const west = panOrbit({ ...north, yaw: Math.PI / 2 }, 1, 0);
    expect(west.x).toBeCloseTo(5);
    expect(west.z).toBeCloseTo(4);
  });

  it('stays over the board and above the floor', () => {
    expect(clampOrbit({ x: 99, z: -5, yaw: 9, pitch: 3, dist: 0 }, board)).toEqual({
      x: 30, z: 0, yaw: 9, pitch: PITCH_MAX, dist: DIST_MIN,
    });
  });

  it('turns the short way round', () => {
    expect(turnTowards(0.1, 2 * Math.PI - 0.1)).toBeCloseTo(-0.1);
    expect(turnTowards(3, -3)).toBeCloseTo(2 * Math.PI - 3);
  });

  it('measures a board of no squares without breaking', () => {
    expect(Number.isFinite(fitOrbit(boundsOf([]), 1).dist)).toBe(true);
    expect(boundsOf([{ x: 3, y: 4 }, { x: 1, y: 9 }])).toEqual({ x0: 1, y0: 4, x1: 4, y1: 10 });
  });
});

describe('the square under the pointer', () => {
  it('is the one aimed at, from every side', () => {
    for (let yaw = 0; yaw < 6.2; yaw += 0.7) {
      const eye = eyeOf({ x: 15, z: 10, yaw, pitch: 0.8, dist: 40 });
      for (const at of [{ x: 0, y: 0 }, { x: 29, y: 19 }, { x: 12, y: 7 }]) {
        const ray = towards(eye, { x: at.x + 0.5, y: 0, z: at.y + 0.5 });
        expect(pickSquare(eye, ray, 30, 20, flat)?.at).toEqual(at);
      }
    }
  });

  it('is the tall one in front, not the floor behind it', () => {
    const tall = (x: number, y: number) => (x === 10 && y === 10 ? 3 : 0);
    const eye = { x: 10.5, y: 5, z: 18 };
    expect(pickSquare(eye, towards(eye, { x: 10.5, y: 0, z: 9.5 }), 30, 20, tall)?.at).toEqual({ x: 10, y: 10 });
    expect(pickSquare(eye, towards(eye, { x: 10.5, y: 3, z: 10.5 }), 30, 20, tall)?.at).toEqual({ x: 10, y: 10 });
  });

  it('is found at the bottom of a pit', () => {
    const pit = (x: number) => (x === 4 ? -1 : 0);
    const eye = { x: 4.5, y: 20, z: 10.4 };
    expect(pickSquare(eye, towards(eye, { x: 4.5, y: -1, z: 10.5 }), 30, 20, pit)?.at).toEqual({ x: 4, y: 10 });
  });

  it('is nothing off the edge or up in the sky', () => {
    const eye = { x: 15, y: 10, z: 30 };
    expect(pickSquare(eye, towards(eye, { x: 80, y: 0, z: 10 }), 30, 20, flat)).toBeNull();
    expect(pickSquare(eye, towards(eye, { x: 15, y: 40, z: 0 }), 30, 20, flat)).toBeNull();
  });
});

describe('the miniature under the pointer', () => {
  const foot = { x: 5.5, y: 0, z: 5.5 };
  it('is hit on the side, on the head and from straight above', () => {
    const side = { x: 5.5, y: 0.5, z: 15 };
    expect(pickPost(side, { x: 0, y: 0, z: -1 }, foot, 0.4, 1)).toBeCloseTo(9.1);
    const high = { x: 5.5, y: 10, z: 8 };
    expect(pickPost(high, towards(high, { x: 5.5, y: 1, z: 5.5 }), foot, 0.4, 1)).not.toBeNull();
    expect(pickPost({ x: 5.6, y: 10, z: 5.5 }, { x: 0, y: -1, z: 0 }, foot, 0.4, 1)).toBeCloseTo(9);
  });
  it('is missed over its head and beside it', () => {
    const side = { x: 5.5, y: 1.5, z: 15 };
    expect(pickPost(side, { x: 0, y: 0, z: -1 }, foot, 0.4, 1)).toBeNull();
    expect(pickPost({ ...side, x: 7, y: 0.5 }, { x: 0, y: 0, z: -1 }, foot, 0.4, 1)).toBeNull();
  });
});

it('a miniature looks at the nearest enemy still standing', () => {
  const me = { at: { x: 5, y: 5 }, kind: 'character' };
  const facing = facingOf(me, [
    me,
    { at: { x: 5, y: 6 }, kind: 'character' },
    { at: { x: 4, y: 5 }, kind: 'monster', down: true },
    { at: { x: 9, y: 5 }, kind: 'monster' },
  ]);
  expect(facing).toBeCloseTo(Math.PI / 2);
  expect(facingOf(me, [me])).toBe(0);
});
