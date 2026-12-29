import {
  BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, SphereGeometry, TorusGeometry,
} from 'three';
import type { TerrainKind, TerrainMap } from '../terrain';
import { STEP_H } from '../engine/orbit';
import { SIDES } from './ground';
import type { Ground } from './ground';
import { piece, together } from './scenery';

/**
 * §175: the building kit in three dimensions.
 *
 * Each is one square across, built facing south (its back to the north edge),
 * and `facingFor` turns it to suit where it stands. A DM laying out a library
 * should be painting bookcases, not rotating them.
 */

const OAK = 0x8a5c33;
const DARK = 0x5f3d20;
const PALE = 0xb08350;
const IRON = 0x3f4047;
const BRASS = 0xc9a24a;
const STONE = 0xa1968a;

const block = (w: number, h: number, d: number, x: number, y: number, z: number, colour: number, turn = 0) =>
  piece(new BoxGeometry(w, h, d), colour, { at: [x, y, z], turn: [0, turn, 0] });
const round = (r: number, h: number, x: number, y: number, z: number, colour: number, top = r) =>
  piece(new CylinderGeometry(top, r, h, 14), colour, { at: [x, y, z] });

const legs = (w: number, d: number, h: number, colour: number) =>
  [[-w, -d], [w, -d], [-w, d], [w, d]].map(([x, z]) => block(0.08, h, 0.08, x, h / 2, z, colour));

const cask = (x: number, z: number) => [
  round(0.2, 0.26, x, 0.13, z, OAK, 0.25),
  round(0.25, 0.26, x, 0.39, z, OAK, 0.2),
  round(0.262, 0.045, x, 0.26, z, IRON),
  round(0.222, 0.035, x, 0.06, z, IRON),
  round(0.222, 0.035, x, 0.46, z, IRON),
  round(0.17, 0.02, x, 0.525, z, PALE),
];

const crate = (s: number, x: number, y: number, z: number, turn: number) => [
  block(s, s, s, x, y + s / 2, z, PALE, turn),
  block(s + 0.03, 0.05, s + 0.03, x, y + 0.03, z, DARK, turn),
  block(s + 0.03, 0.05, s + 0.03, x, y + s - 0.02, z, DARK, turn),
];

const BOOKS = [0x8c2f2a, 0x2f5a7d, 0x3f6b3b, 0xa8802f, 0x5c3a6d, 0x7a4a2a, 0x38505a];

export const FURNITURE: Partial<Record<TerrainKind, () => BufferGeometry>> = {
  // Four treads from this floor to the next, rising towards the north.
  stairs: () =>
    together([0, 1, 2, 3].map((i) => {
      const h = ((i + 1) / 4) * STEP_H;
      return block(0.98, h, 0.25, 0, h / 2, 0.375 - i * 0.25, i % 2 ? STONE : 0xb0a598);
    })),
  table: () =>
    together([
      block(0.94, 0.07, 0.66, 0, 0.43, 0, OAK), block(0.86, 0.06, 0.05, 0, 0.36, 0.26, DARK),
      block(0.86, 0.06, 0.05, 0, 0.36, -0.26, DARK), ...legs(0.38, 0.25, 0.4, DARK),
      round(0.05, 0.1, 0.22, 0.51, 0.08, BRASS), round(0.11, 0.02, -0.16, 0.475, -0.06, 0xd8cfbf),
    ]),
  bench: () =>
    together([block(0.94, 0.06, 0.28, 0, 0.27, 0, OAK), ...legs(0.38, 0.09, 0.25, DARK)]),
  chest: () =>
    together([
      block(0.62, 0.26, 0.4, 0, 0.13, -0.12, OAK),
      piece(new CylinderGeometry(0.2, 0.2, 0.62, 14, 1, false, 0, Math.PI), DARK, {
        turn: [0, 0, Math.PI / 2], at: [0, 0.26, -0.12],
      }),
      block(0.05, 0.28, 0.42, -0.2, 0.14, -0.12, IRON), block(0.05, 0.28, 0.42, 0.2, 0.14, -0.12, IRON),
      block(0.1, 0.12, 0.04, 0, 0.24, 0.09, BRASS),
    ]),
  barrel: () => together([...cask(-0.17, -0.14), ...cask(0.2, 0.16)]),
  crates: () => together([...crate(0.46, -0.2, 0, -0.18, 0.08), ...crate(0.36, 0.24, 0, 0.16, -0.25), ...crate(0.3, -0.16, 0.46, -0.16, 0.4)]),
  bed: () =>
    together([
      block(0.68, 0.16, 0.94, 0, 0.16, 0, DARK), block(0.62, 0.12, 0.88, 0, 0.29, 0, 0xe4dac6),
      block(0.66, 0.1, 0.56, 0, 0.33, 0.17, 0x8e3b35), block(0.44, 0.09, 0.2, 0, 0.38, -0.31, 0xf3ecdc),
      block(0.72, 0.62, 0.07, 0, 0.31, -0.46, OAK), block(0.72, 0.36, 0.06, 0, 0.18, 0.46, OAK),
    ]),
  bookcase: () => {
    const parts = [
      block(0.96, 1.2, 0.05, 0, 0.6, -0.44, DARK), block(0.05, 1.2, 0.3, -0.46, 0.6, -0.31, OAK),
      block(0.05, 1.2, 0.3, 0.46, 0.6, -0.31, OAK),
    ];
    for (let shelf = 0; shelf < 4; shelf++) {
      parts.push(block(0.92, 0.04, 0.3, 0, 0.04 + shelf * 0.38, -0.31, OAK));
      if (shelf === 3) continue;
      for (let i = 0, x = -0.41; x < 0.38; i++) {
        const w = 0.06 + ((i * 7 + shelf * 5) % 4) * 0.014;
        const h = 0.2 + ((i * 5 + shelf * 3) % 5) * 0.022;
        if ((i + shelf * 2) % 9 !== 7) {
          parts.push(block(w - 0.008, h, 0.2, x + w / 2, 0.06 + shelf * 0.38 + h / 2, -0.31, BOOKS[(i * 3 + shelf) % 7]));
        }
        x += w;
      }
    }
    return together(parts);
  },
  altar: () =>
    together([
      block(0.96, 0.08, 0.62, 0, 0.04, 0, 0x8d8478), block(0.82, 0.42, 0.46, 0, 0.29, 0, STONE),
      block(0.96, 0.08, 0.62, 0, 0.54, 0, 0xb5aa9a), block(0.34, 0.015, 0.66, 0, 0.586, 0, 0x7b2d33),
      round(0.03, 0.14, -0.36, 0.65, -0.12, 0xf0e6cf), round(0.03, 0.18, 0.36, 0.67, -0.12, 0xf0e6cf),
      round(0.05, 0.1, 0, 0.64, 0, BRASS, 0.08),
    ]),
  statue: () =>
    together([
      block(0.74, 0.2, 0.74, 0, 0.1, 0, 0x7f776b), block(0.58, 0.14, 0.58, 0, 0.27, 0, 0x8d8478),
      piece(new CylinderGeometry(0.13, 0.24, 0.66, 10), STONE, { at: [0, 0.67, 0] }),
      piece(new CylinderGeometry(0.2, 0.14, 0.3, 10), STONE, { at: [0, 1.08, 0] }),
      piece(new SphereGeometry(0.12, 12, 9), STONE, { at: [0, 1.36, 0] }),
      piece(new CylinderGeometry(0.05, 0.05, 0.42, 8), STONE, { at: [-0.2, 0.98, 0.08], turn: [0.4, 0, -0.2] }),
      piece(new CylinderGeometry(0.05, 0.05, 0.4, 8), STONE, { at: [0.17, 0.94, 0.16], turn: [0.9, 0, 0.3] }),
      block(0.05, 0.86, 0.02, 0.12, 0.75, 0.3, 0xb5aa9a), block(0.24, 0.05, 0.04, 0.12, 1.02, 0.3, 0xb5aa9a),
    ]),
  brazier: () =>
    together([
      ...[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return piece(new CylinderGeometry(0.025, 0.03, 0.52, 6), IRON, {
          at: [Math.sin(a) * 0.17, 0.25, Math.cos(a) * 0.17], turn: [-Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25],
        });
      }),
      round(0.14, 0.16, 0, 0.52, 0, IRON, 0.28),
      piece(new TorusGeometry(0.28, 0.03, 6, 18), IRON, { turn: [Math.PI / 2, 0, 0], at: [0, 0.6, 0] }),
      round(0.25, 0.03, 0, 0.6, 0, 0x5a1f10),
    ]),
  well: () => {
    const parts = [round(0.3, 0.02, 0, 0.25, 0, 0x2e5563)];
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 11; i++) {
        const a = ((i + (row % 2) / 2) / 11) * Math.PI * 2;
        parts.push(block(0.22, 0.14, 0.14, Math.sin(a) * 0.38, 0.07 + row * 0.145, Math.cos(a) * 0.38, (i + row) % 3 ? STONE : 0x8d8478, a));
      }
    }
    parts.push(
      block(0.07, 1, 0.07, -0.42, 0.7, 0, DARK), block(0.07, 1, 0.07, 0.42, 0.7, 0, DARK),
      piece(new CylinderGeometry(0.04, 0.04, 0.84, 8), OAK, { turn: [0, 0, Math.PI / 2], at: [0, 1, 0] }),
      piece(new BoxGeometry(1.02, 0.05, 0.42), 0x7a3b2c, { turn: [0.6, 0, 0], at: [0, 1.28, 0.16] }),
      piece(new BoxGeometry(1.02, 0.05, 0.42), 0x7a3b2c, { turn: [-0.6, 0, 0], at: [0, 1.28, -0.16] }),
      round(0.07, 0.13, 0.05, 0.72, 0, PALE, 0.09), block(0.015, 0.25, 0.015, 0.05, 0.9, 0, 0xd8cfbf),
    );
    return together(parts);
  },
  cart: () => {
    const wheel = (x: number) => [
      piece(new TorusGeometry(0.24, 0.035, 6, 18), DARK, { turn: [0, Math.PI / 2, 0], at: [x, 0.26, -0.05] }),
      piece(new CylinderGeometry(0.05, 0.05, 0.08, 8), IRON, { turn: [0, 0, Math.PI / 2], at: [x, 0.26, -0.05] }),
      block(0.03, 0.44, 0.04, x, 0.26, -0.05, OAK), block(0.03, 0.04, 0.44, x, 0.26, -0.05, OAK),
    ];
    return together([
      block(0.56, 0.05, 0.76, 0, 0.34, -0.08, PALE), block(0.04, 0.22, 0.76, -0.28, 0.45, -0.08, OAK),
      block(0.04, 0.22, 0.76, 0.28, 0.45, -0.08, OAK), block(0.56, 0.22, 0.04, 0, 0.45, -0.45, OAK),
      block(0.05, 0.05, 0.46, -0.2, 0.32, 0.46, DARK), block(0.05, 0.05, 0.46, 0.2, 0.32, 0.46, DARK),
      ...wheel(-0.35), ...wheel(0.35),
      piece(new SphereGeometry(0.17, 9, 7), 0xb9a06a, { at: [-0.09, 0.46, -0.22], size: [1, 0.85, 1] }),
      piece(new SphereGeometry(0.16, 9, 7), 0xa58c58, { at: [0.12, 0.46, 0], size: [1, 0.85, 1] }),
    ]);
  },
  // Runs east to west, the full width, so a row of them joins up.
  fence: () =>
    together([
      block(1, 0.07, 0.04, 0, 0.24, 0, OAK), block(1, 0.07, 0.04, 0, 0.48, 0, OAK),
      ...[-0.42, -0.14, 0.14, 0.42].flatMap((x) => [
        block(0.1, 0.6, 0.05, x, 0.3, 0.035, PALE),
        piece(new ConeGeometry(0.07, 0.1, 4), PALE, { turn: [0, Math.PI / 4, 0], at: [x, 0.65, 0.035] }),
      ]),
    ]),
  web: () =>
    together([
      ...[0, 1, 2, 3].map((i) => block(0.94, 0.012, 0.013, 0, 0.036, 0, 0xdad9d2, i * Math.PI / 4)),
      ...[0.13, 0.26, 0.4].map((r) =>
        piece(new TorusGeometry(r, 0.007, 4, 8), 0xe4ded1, { at: [0, 0.036, 0], turn: [-Math.PI / 2, 0, 0] })),
    ]),
  bush: () =>
    together([
      [-0.2, 0.2, 0.08, 0.26, 0x55743a], [0.2, 0.19, 0.12, 0.24, 0x4a6732], [0.02, 0.26, -0.18, 0.28, 0x5f8042],
      [0.05, 0.42, 0.02, 0.2, 0x6b8d4b],
    ].map(([x, y, z, r, c]) => piece(new IcosahedronGeometry(r, 1), c, { at: [x, y, z], size: [1, 0.9, 1] }))),
};

/** The flame of a brazier, drawn unlit on top of it. */
export const flame = () =>
  together([
    piece(new ConeGeometry(0.17, 0.42, 7), 0xff8a2b, { at: [0, 0.8, 0] }),
    piece(new ConeGeometry(0.1, 0.34, 6), 0xffd35c, { at: [0.05, 0.76, 0.06] }),
    piece(new ConeGeometry(0.08, 0.26, 6), 0xff6a1f, { at: [-0.1, 0.73, -0.03] }),
  ]);

/**
 * Which way a thing faces, in quarter turns clockwise from its back being
 * to the north. Stairs rise towards the higher ground beside them, a fence
 * runs along with its neighbours, and furniture stands with its back to the
 * nearest wall.
 */
export function facingFor(kind: TerrainKind, x: number, y: number, terrain: TerrainMap, ground: Ground): number {
  const beside = SIDES.map(({ dx, dy }) => `${x + dx},${y + dy}`);
  const is = (side: number, ...kinds: TerrainKind[]) => kinds.includes(terrain[beside[side]]);
  if (kind === 'fence') return (is(0, 'fence', 'wall') || is(2, 'fence', 'wall')) && !is(1, 'fence') && !is(3, 'fence') ? 1 : 0;
  if (kind === 'stairs') {
    const here = ground.floorAt({ x, y });
    const up = SIDES.map(({ dx, dy }, side) =>
      ground.has(beside[side]) ? ground.floorAt({ x: x + dx, y: y + dy }) - here : -Infinity,
    );
    const most = Math.max(...up);
    return most > 0 ? up.indexOf(most) : 0;
  }
  const walled = ground.edges.filter((e) => e.at.x === x && e.at.y === y).map((e) => e.side as number);
  const back = [0, 1, 2, 3].find((side) => walled.includes(side) || is(side, 'wall'));
  return back ?? 0;
}
