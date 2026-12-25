import { describe, expect, it } from 'vitest';
import { cross, dot, facesOf, resting, turn, unit } from './diceShapes';
import type { Solid, Vec } from './diceShapes';

/** §172: corners per face, by solid. */
const SHAPE: Record<Solid, number> = { 4: 3, 6: 4, 8: 3, 10: 4, 12: 5, 20: 3 };
const solids = Object.keys(SHAPE).map(Number) as Solid[];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

describe('the dice', () => {
  it.each(solids)('a d%i has that many flat faces of the right shape', (sides) => {
    const faces = facesOf(sides);
    expect(faces).toHaveLength(sides);
    for (const face of faces) {
      expect(face.corners).toHaveLength(SHAPE[sides]);
      for (const corner of face.corners) {
        expect(dot(sub(corner, face.centre), face.normal)).toBeCloseTo(0, 6);
      }
      // Outward, and the number's head lies in the face.
      expect(dot(face.centre, face.normal)).toBeGreaterThan(0);
      expect(dot(face.up, face.normal)).toBeCloseTo(0, 6);
      // Each edge turns the same way, so the outline does not cross itself.
      const turns = face.corners.map((corner, i) => {
        const next = face.corners[(i + 1) % face.corners.length];
        const after = face.corners[(i + 2) % face.corners.length];
        return Math.sign(dot(cross(sub(next, corner), sub(after, next)), face.normal));
      });
      // All counter-clockwise from outside: §217's board draws only that side.
      expect(new Set(turns)).toEqual(new Set([1]));
    }
    // No two faces look the same way.
    const looks = new Set(faces.map((f) => unit(f.normal).map((v) => v.toFixed(3)).join()));
    expect(looks.size).toBe(sides);
  });

  it.each(solids)('a d%i comes to rest with the rolled face nearest the viewer', (sides) => {
    const faces = facesOf(sides);
    faces.forEach((face, rolled) => {
      const m = resting(face);
      const towards = faces.map((f) => turn(m, f.normal)[2]);
      expect(towards.indexOf(Math.max(...towards))).toBe(rolled);
      // And its number the right way up.
      const [x, y] = turn(m, face.up);
      expect(y).toBeGreaterThan(0.9);
      expect(Math.abs(x)).toBeLessThan(0.2);
    });
  });
});
