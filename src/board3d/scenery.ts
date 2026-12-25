import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute,
  IcosahedronGeometry, Matrix4,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeRng } from '../engine/dungeon';
import { EDGE_W } from './ground';

/** §171: the things standing on the ground, built from a few solids each. */

type Placed = { at?: [number, number, number]; turn?: [number, number, number]; size?: [number, number, number] };

/** A solid in one colour, moved into place and ready to be merged. */
export function piece(solid: BufferGeometry, colour: number, { at, turn, size }: Placed = {}): BufferGeometry {
  const geometry = solid.index ? solid.toNonIndexed() : solid;
  if (size) geometry.scale(...size);
  if (turn) {
    geometry.applyMatrix4(new Matrix4().makeRotationX(turn[0]));
    geometry.applyMatrix4(new Matrix4().makeRotationY(turn[1]));
    geometry.applyMatrix4(new Matrix4().makeRotationZ(turn[2]));
  }
  if (at) geometry.translate(...at);
  const tint = new Color(colour);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([tint.r, tint.g, tint.b], i * 3);
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

export function together(parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts) ?? new BufferGeometry();
}

/** Push every corner in or out a little, the same way at the same corner. */
function roughen(geometry: BufferGeometry, by: number, seed: number): BufferGeometry {
  const at = geometry.getAttribute('position');
  const moved = new Map<string, number>();
  const rng = makeRng(seed);
  for (let i = 0; i < at.count; i++) {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => v.toFixed(3)).join();
    const by1 = moved.get(key) ?? 1 + (rng() - 0.5) * by;
    moved.set(key, by1);
    at.setXYZ(i, at.getX(i) * by1, at.getY(i) * by1, at.getZ(i) * by1);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const pillar = () =>
  together([
    piece(new BoxGeometry(0.78, 0.14, 0.78), 0x8d8478, { at: [0, 0.07, 0] }),
    piece(new CylinderGeometry(0.3, 0.34, 0.12, 14), 0xa79c8d, { at: [0, 0.2, 0] }),
    piece(new CylinderGeometry(0.25, 0.28, 1.05, 12), 0xb5aa9a, { at: [0, 0.78, 0] }),
    piece(new CylinderGeometry(0.34, 0.26, 0.12, 14), 0xa79c8d, { at: [0, 1.34, 0] }),
    piece(new BoxGeometry(0.74, 0.12, 0.74), 0x9a9082, { at: [0, 1.45, 0] }),
  ]);

const rock = () =>
  together([
    piece(roughen(new IcosahedronGeometry(0.42, 1), 0.34, 5), 0x8a857c, { size: [1.08, 0.95, 0.95], at: [0, 0.27, 0] }),
    piece(roughen(new IcosahedronGeometry(0.17, 0), 0.3, 8), 0x7b766d, { at: [0.31, 0.1, 0.26] }),
    piece(roughen(new IcosahedronGeometry(0.12, 0), 0.3, 9), 0x958f85, { at: [-0.33, 0.07, 0.22] }),
  ]);

const tree = () =>
  together([
    piece(new CylinderGeometry(0.07, 0.13, 0.62, 7), 0x5d4128, { at: [0, 0.31, 0] }),
    piece(roughen(new ConeGeometry(0.52, 0.66, 9, 2), 0.14, 2), 0x3f5f2c, { at: [0, 0.78, 0] }),
    piece(roughen(new ConeGeometry(0.42, 0.6, 9, 2), 0.14, 3), 0x4a6e33, { at: [0.02, 1.12, 0.01], turn: [0, 0.6, 0] }),
    piece(roughen(new ConeGeometry(0.29, 0.54, 8, 2), 0.14, 4), 0x588040, { at: [0, 1.45, 0], turn: [0, 1.1, 0] }),
  ]);

const rubble = () => {
  const rng = makeRng(77);
  return together(
    Array.from({ length: 11 }, (_, i) => {
      const s = 0.06 + rng() * 0.1;
      return piece(new DodecahedronGeometry(s, 0), i % 3 ? 0x8f877b : 0x6f685e, {
        turn: [rng() * 3, rng() * 3, rng() * 3],
        at: [(rng() - 0.5) * 0.74, s * 0.55, (rng() - 0.5) * 0.74],
      });
    }),
  );
};

export const SCENERY = { pillar, rock, tree, rubble };
export type Scenery = keyof typeof SCENERY;

/** A doorway in the north side of a square, centred on that edge. */
export function doorway(leafs: 'open' | 'shut' | 'barred'): BufferGeometry {
  const stone = 0xa1968a;
  const oak = 0x7a5230;
  const iron = 0x3b3b42;
  const wide = 0.7;
  const parts = [
    piece(new BoxGeometry(0.17, 1.12, EDGE_W + 0.12), stone, { at: [-0.43, 0.56, 0] }),
    piece(new BoxGeometry(0.17, 1.12, EDGE_W + 0.12), stone, { at: [0.43, 0.56, 0] }),
    piece(new BoxGeometry(1.1, 0.18, EDGE_W + 0.16), 0xb0a598, { at: [0, 1.2, 0] }),
  ];
  const leaf = [
    piece(new BoxGeometry(wide, 1.08, 0.07), oak, { at: [wide / 2, 0.56, 0] }),
    piece(new BoxGeometry(wide, 0.07, 0.09), iron, { at: [wide / 2, 0.3, 0] }),
    piece(new BoxGeometry(wide, 0.07, 0.09), iron, { at: [wide / 2, 0.86, 0] }),
    piece(new IcosahedronGeometry(0.045, 1), 0xc9a24a, { at: [wide * 0.86, 0.56, 0.05] }),
  ];
  if (leafs === 'barred') {
    leaf.push(
      piece(new BoxGeometry(0.98, 0.1, 0.16), 0x59595f, { at: [wide / 2, 0.58, 0.05] }),
      piece(new BoxGeometry(0.18, 0.2, 0.2), 0xc9a24a, { at: [wide / 2, 0.56, 0.08] }),
    );
  }
  const door = together(leaf);
  // Hung on the left post.
  if (leafs === 'open') door.applyMatrix4(new Matrix4().makeRotationY(-1.25));
  door.translate(-wide / 2, 0, 0);
  return together([...parts, door]);
}
