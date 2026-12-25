import { cross, facesOf, spin, times, turn } from './diceShapes';
import type { Face, Matrix, Solid, Vec } from './diceShapes';
import type { Throw, ThrownDie } from './tableTalk';

/**
 * §217: one roll as dice in the air. Shared by the card, which draws them flat
 * (§172), and the 3D board, which throws them across the table. The faces were
 * decided before any of this, so both only ever deliver them.
 */

export const TUMBLE_MS = 1200;
/** More than this and the rest are a number, not a picture. */
export const SHOWN = 8;

export interface Pictured {
  solid: Solid;
  /** Which face was rolled. */
  face: number;
  labels: string[];
  /** Rolled and not counted (§226). */
  out?: true;
  secret?: true;
}

const marks = (n: number, from: (i: number) => number | string) =>
  Array.from({ length: n }, (_, i) => String(from(i)));

/** A d100 is thrown the way it is at a table: a tens die and a units die. */
function pictured({ sides, value }: ThrownDie): Pictured[] {
  if (sides === 100) {
    const past = value % 100;
    return [
      { solid: 10, face: Math.floor(past / 10), labels: marks(10, (i) => `${i}0`) },
      { solid: 10, face: past % 10, labels: marks(10, (i) => i) },
    ];
  }
  return [{ solid: sides as Solid, face: value - 1, labels: marks(sides, (i) => i + 1) }];
}

/** The dice worth drawing, and how many were left out. */
export function diceOf({ parts }: Pick<Throw, 'parts'>): { dice: Pictured[]; more: number } {
  const all = parts.flatMap(({ dice, secret }) =>
    dice.flatMap((die) =>
      pictured(die).map((one) => ({ ...one, ...(die.out ? { out: true as const } : {}), ...(secret ? { secret } : {}) })),
    ),
  );
  return { dice: all.slice(0, SHOWN), more: Math.max(0, all.length - SHOWN) };
}

/** A number out of the roll's id, so every screen throws it the same way. */
export function seed(text: string): number {
  let n = 2166136261;
  for (const ch of text) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

/** A six and a nine are the same mark until one is underlined. */
export const underlined = (solid: Solid, label: string) => solid > 6 && (label === '6' || label === '9');

// ------------------------------------------------------- across the board

/**
 * How far a rolled face may lean away from the eye before the face beside it
 * is the one that looks rolled. The more faces, the less.
 */
const LEAN: Record<Solid, number> = { 4: 0.6, 6: 0.6, 8: 0.45, 10: 0.45, 12: 0.4, 20: 0.22 };

/**
 * Lie on the table with the rolled face on top. The table is flat, +Y is up
 * and the eye is towards +Z, `pitch` above it.
 *
 * A four-sided die has no top, so its number is on the side turned to the eye.
 * Seen from low down the others tip forward: a face nobody can read is worse
 * than a die nobody could balance.
 */
export function lying(solid: Solid, face: Face, pitch: number): Matrix {
  const flat = solid === 4 ? Math.asin(1 / 3) : Math.PI / 2;
  const up = Math.max(pitch - LEAN[solid], Math.min(pitch + LEAN[solid], flat));
  return times(spin([1, 0, 0], -up), [cross(face.up, face.normal), face.up, face.normal]);
}

export interface Placed {
  /** Of the die's middle, in its own radii, from the middle of the throw. */
  at: Vec;
  turned: Matrix;
}

const ROW = 4;
const GAP = 2.35;

/** Where die `i` of `count` is and how it is turned, `t` of the way (0 to 1). */
export function throwAt(id: string, i: number, count: number, die: Pictured, pitch: number, t: number): Placed {
  const n = seed(`${id}:${i}`);
  const luck = (shift: number) => ((n >>> shift) % 101) / 50 - 1;
  const row = Math.floor(i / ROW);
  const across = Math.min(ROW, count - row * ROW);
  const rows = Math.ceil(count / ROW);
  const x = ((i % ROW) - (across - 1) / 2) * GAP + luck(3) * 0.12;
  const z = (row - (rows - 1) / 2) * GAP + luck(7) * 0.12;

  // One hand throws them all, from the same side on every screen.
  const hand = seed(id) % 2 ? 1 : -1;
  const left = (1 - t) ** 2;
  const from: Vec = [hand * (9 + luck(11)), 0, 5 + luck(14)];
  const axis: Vec = [from[2] + luck(5), luck(9) * 2, -from[0]];
  const rest = times(spin([0, 1, 0], luck(17) * 0.2), lying(die.solid, facesOf(die.solid)[die.face], pitch));
  const turned = times(spin(axis, -left * (11 + luck(19) * 3)), rest);

  const low = Math.min(...facesOf(die.solid).flatMap((f) => f.corners.map((c) => turn(turned, c)[1])));
  const hop = Math.abs(Math.cos(t * Math.PI * 2.5)) * (1 - t) ** 1.5 * (3.2 + luck(21) * 0.5);
  return { at: [x + from[0] * left, hop - low, z + from[2] * left], turned };
}
