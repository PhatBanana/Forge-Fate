/**
 * §172: the solids behind the table's dice - real polyhedra, turned by
 * arithmetic and drawn as flat faces. Pure, so the one promise that matters
 * (the number rolled ends up facing the viewer) can be checked without a
 * screen.
 */

export type Vec = [number, number, number];
/** Three rows. */
export type Matrix = [Vec, Vec, Vec];

export interface Face {
  corners: Vec[];
  centre: Vec;
  normal: Vec;
  /** The way the number's head points, in the face's own plane. */
  up: Vec;
}

export type Solid = 4 | 6 | 8 | 10 | 12 | 20;

const PHI = (1 + Math.sqrt(5)) / 2;

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec): Vec => scale(a, 1 / Math.hypot(...a));

const signs = [1, -1];
/** (0, ±a, ±b) and its two rotations. */
const cycles = (a: number, b: number): Vec[] =>
  signs.flatMap((s) =>
    signs.flatMap((t): Vec[] => [
      [0, s * a, t * b],
      [s * a, t * b, 0],
      [t * b, 0, s * a],
    ]),
  );
const cube: Vec[] = signs.flatMap((x) => signs.flatMap((y) => signs.map((z): Vec => [x, y, z])));
const axes: Vec[] = signs.flatMap((s): Vec[] => [[s, 0, 0], [0, s, 0], [0, 0, s]]);
const tetra: Vec[] = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];

/** The corners of each solid, and which way each face looks. */
const PLATONIC: Record<Exclude<Solid, 10>, { corners: Vec[]; normals: Vec[] }> = {
  4: { corners: tetra, normals: tetra.map((v) => scale(v, -1)) },
  6: { corners: cube, normals: axes },
  8: { corners: axes, normals: cube },
  12: { corners: [...cube, ...cycles(1 / PHI, PHI)], normals: cycles(PHI, 1) },
  20: { corners: cycles(1, PHI), normals: [...cube, ...cycles(PHI, 1 / PHI)] },
};

function faceOf(corners: Vec[], outward: Vec, toward: 'corner' | 'edge'): Face {
  const centre = scale(corners.reduce(add), 1 / corners.length);
  const normal = unit(outward);
  const aim = toward === 'edge' ? scale(add(corners[0], corners[1]), 0.5) : corners[0];
  return { corners, centre, normal, up: unit(sub(aim, centre)) };
}

/** The corners in order round the face, so they draw as one outline. */
function ringed(corners: Vec[], normal: Vec): Vec[] {
  const centre = scale(corners.reduce(add), 1 / corners.length);
  const u = unit(sub(corners[0], centre));
  const v = cross(unit(normal), u);
  const angle = (p: Vec) => Math.atan2(dot(sub(p, centre), v), dot(sub(p, centre), u));
  return [...corners].sort((a, b) => angle(a) - angle(b));
}

function platonic(sides: Exclude<Solid, 10>): Face[] {
  const { corners, normals } = PLATONIC[sides];
  const radius = Math.hypot(...corners[0]);
  const points = corners.map((c) => scale(c, 1 / radius));
  return normals.map((normal) => {
    const most = Math.max(...points.map((p) => dot(p, normal)));
    const on = points.filter((p) => dot(p, normal) > most - 1e-6);
    // A cube's face sits square when its head points at an edge.
    return faceOf(ringed(on, normal), normal, sides === 6 ? 'edge' : 'corner');
  });
}

/** The ten-sided die: two points and a zig-zag of ten round the middle. */
function trapezohedron(): Face[] {
  const c = Math.cos(Math.PI / 5);
  const lift = 0.105;
  // Where the points must stand for every kite to be flat.
  const apex = (lift * (1 + c)) / (1 - c);
  const ring = Array.from({ length: 10 }, (_, k): Vec => [
    Math.cos((k * Math.PI) / 5),
    Math.sin((k * Math.PI) / 5),
    k % 2 ? -lift : lift,
  ]);
  return Array.from({ length: 10 }, (_, k) => {
    const point: Vec = [0, 0, k % 2 ? -apex : apex];
    const corners = [point, ring[k], ring[(k + 1) % 10], ring[(k + 2) % 10]];
    const flat = cross(sub(corners[2], corners[0]), sub(corners[3], corners[1]));
    // §217: ringed the same way round as every other solid's, or a renderer
    // takes the outside of the face for its inside.
    if (dot(flat, corners[2]) < 0) return faceOf([point, ...corners.slice(1).reverse()], scale(flat, -1), 'corner');
    return faceOf(corners, flat, 'corner');
  });
}

const made = new Map<Solid, Face[]>();
export function facesOf(sides: Solid): Face[] {
  let faces = made.get(sides);
  if (!faces) made.set(sides, (faces = sides === 10 ? trapezohedron() : platonic(sides)));
  return faces;
}

export const turn = (m: Matrix, v: Vec): Vec => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];

export function times(a: Matrix, b: Matrix): Matrix {
  const column = (i: number): Vec => [b[0][i], b[1][i], b[2][i]];
  return a.map((row) => [0, 1, 2].map((i) => dot(row, column(i)))) as Matrix;
}

/** A turn of `angle` about `axis` (Rodrigues). */
export function spin(axis: Vec, angle: number): Matrix {
  const [x, y, z] = unit(axis);
  const [c, s, k] = [Math.cos(angle), Math.sin(angle), 1 - Math.cos(angle)];
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
}

/** Stand the die so this face looks straight out with its number upright,
    then lean it a little so its other faces show. */
export function resting(face: Face): Matrix {
  const square: Matrix = [cross(face.up, face.normal), face.up, face.normal];
  return times(times(spin([1, 0, 0], -0.22), spin([0, 1, 0], 0.18)), square);
}
