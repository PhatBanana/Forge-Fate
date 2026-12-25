import { describe, expect, it } from 'vitest';
import { facesOf, turn } from './diceShapes';
import type { Solid } from './diceShapes';
import { diceOf, SHOWN, throwAt } from './diceThrow';

const solids: Solid[] = [4, 6, 8, 10, 12, 20];
const of = (sides: number, values: number[]) => ({
  parts: [{ from: null, by: 'DM', what: '', total: 0, dice: values.map((value) => ({ sides, value })) }],
});
const die = (solid: Solid, face: number) => ({ solid, face, labels: [] });

describe('§217: dice across the board', () => {
  it.each(solids)('a d%i ends with the rolled face the easiest to read, from any height', (solid) => {
    for (const pitch of [0.3, 0.7, 1, 1.5]) {
      const eye = [0, Math.sin(pitch), Math.cos(pitch)];
      facesOf(solid).forEach((_, face) => {
        const { turned } = throwAt('roll', 0, 1, die(solid, face), pitch, 1);
        const seen = facesOf(solid).map((f) => turn(turned, f.normal).reduce((sum, v, i) => sum + v * eye[i], 0));
        expect(seen.indexOf(Math.max(...seen))).toBe(face);
        expect(seen[face]).toBeGreaterThan(0.75);
        // And its number is not upside down.
        const up = turn(turned, facesOf(solid)[face].up);
        expect(up[1] * Math.cos(pitch) - up[2] * Math.sin(pitch)).toBeGreaterThan(0.75);
      });
    }
  });

  it('lies on its opposite face when seen from above', () => {
    for (const solid of solids.filter((s) => s !== 4)) {
      const { turned } = throwAt('roll', 0, 1, die(solid, 2), 1.4, 1);
      expect(turn(turned, facesOf(solid)[2].normal)[1]).toBeCloseTo(1, 6);
    }
  });

  it('never goes through the table, and stops touching it', () => {
    for (const solid of solids) {
      for (let t = 0; t <= 1; t += 0.05) {
        const { at, turned } = throwAt('roll', 1, 3, die(solid, 1), 1, t);
        const low = Math.min(...facesOf(solid).flatMap((f) => f.corners.map((c) => turn(turned, c)[1])));
        expect(at[1] + low).toBeGreaterThan(-1e-9);
      }
      const { at, turned } = throwAt('roll', 1, 3, die(solid, 1), 1, 1);
      const low = Math.min(...facesOf(solid).flatMap((f) => f.corners.map((c) => turn(turned, c)[1])));
      expect(at[1] + low).toBeCloseTo(0, 6);
    }
  });

  it('leaves no two dice in one place', () => {
    const ends = Array.from({ length: SHOWN }, (_, i) => throwAt('many', i, SHOWN, die(20, i), 1, 1).at);
    ends.forEach((a, i) =>
      ends.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeGreaterThan(2)),
    );
  });

  it('throws the same roll the same way on every screen', () => {
    const at = () => throwAt('abc', 0, 2, die(6, 3), 1, 0.4);
    expect(at()).toEqual(at());
    expect(throwAt('abd', 0, 2, die(6, 3), 1, 0.4)).not.toEqual(at());
  });

  it('makes a hundred out of two dice and counts what it leaves out', () => {
    const faces = (value: number) => diceOf(of(100, [value])).dice.map((d) => d.labels[d.face]);
    expect(faces(47)).toEqual(['40', '7']);
    expect(faces(100)).toEqual(['00', '0']);
    expect(diceOf(of(6, Array(20).fill(3)))).toMatchObject({ more: 12, dice: { length: 8 } });
  });
});
