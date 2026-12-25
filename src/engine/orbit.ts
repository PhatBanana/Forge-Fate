import type { Square } from '../encounter';

/**
 * §171: the 3D board's camera and pointer, as arithmetic.
 *
 * No three.js in here, so all of it runs in a node test: where the eye is,
 * how a drag moves it, and which square a ray through a pixel lands on.
 *
 * World units are squares. X runs east as the map's x does, Z runs south as
 * the map's y does, Y is up.
 */

/** Looking at a point on the ground from a direction and a distance. */
export interface Orbit {
  x: number;
  z: number;
  /** Radians. Nought looks north, so the first view matches the plan. */
  yaw: number;
  /** Radians above the horizon. */
  pitch: number;
  dist: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** The ground worth looking at, in squares. */
export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** How tall one step of elevation stands. */
export const STEP_H = 0.5;
/** The camera's vertical field of view, in radians. */
export const FOV = (38 * Math.PI) / 180;
export const PITCH_MIN = 0.3;
export const PITCH_MAX = 1.5;
export const DIST_MIN = 4;
/** Enough for the large map. A larger one lets the eye back off further. */
export const DIST_MAX = 130;

const between = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));

export function boundsOf(cells: Square[]): Bounds {
  if (!cells.length) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  const out = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const { x, y } of cells) {
    out.x0 = Math.min(out.x0, x);
    out.y0 = Math.min(out.y0, y);
    out.x1 = Math.max(out.x1, x + 1);
    out.y1 = Math.max(out.y1, y + 1);
  }
  return out;
}

/** Kept over the board, above the floor, and not so far off it is a dot. */
export function clampOrbit(orbit: Orbit, on: Bounds): Orbit {
  return {
    x: between(on.x0, orbit.x, on.x1),
    z: between(on.y0, orbit.z, on.y1),
    yaw: orbit.yaw,
    pitch: between(PITCH_MIN, orbit.pitch, PITCH_MAX),
    dist: between(DIST_MIN, orbit.dist, DIST_MAX * Math.max(1, (on.x1 - on.x0) / 64)),
  };
}

/** The whole board on the screen, from the north-up side. */
export function fitOrbit(on: Bounds, aspect: number, yaw = 0): Orbit {
  const pitch = 0.95;
  const turned = Math.abs(Math.sin(yaw));
  const w = on.x1 - on.x0;
  const d = on.y1 - on.y0;
  const across = w * (1 - turned) + d * turned;
  const deep = d * (1 - turned) + w * turned;
  const half = Math.tan(FOV / 2);
  const dist = Math.max(across / (2 * half * aspect), (deep * Math.sin(pitch)) / (2 * half));
  // The near edge is closer to the eye than the middle, so it needs more room.
  const near = (deep / 2) * Math.cos(pitch);
  return clampOrbit(
    { x: (on.x0 + on.x1) / 2, z: (on.y0 + on.y1) / 2, yaw, pitch, dist: dist * 1.06 + near },
    on,
  );
}

export function eyeOf(orbit: Orbit): Vec3 {
  const flat = Math.cos(orbit.pitch) * orbit.dist;
  return {
    x: orbit.x + Math.sin(orbit.yaw) * flat,
    y: Math.sin(orbit.pitch) * orbit.dist,
    z: orbit.z + Math.cos(orbit.yaw) * flat,
  };
}

/** Slide over the ground: `right` and `up` are as the viewer sees them. */
export const panOrbit = (orbit: Orbit, right: number, up: number): Orbit => ({
  ...orbit,
  x: orbit.x + right * Math.cos(orbit.yaw) - up * Math.sin(orbit.yaw),
  z: orbit.z - right * Math.sin(orbit.yaw) - up * Math.cos(orbit.yaw),
});

/** How many squares one pixel covers at the point being looked at. */
export const squaresPerPixel = (orbit: Orbit, height: number): number =>
  (2 * Math.tan(FOV / 2) * orbit.dist) / Math.max(1, height);

/** The shorter way round to a facing, so a turn never goes the long way. */
export function turnTowards(from: number, to: number): number {
  const gap = (to - from) % (2 * Math.PI);
  if (gap > Math.PI) return from + gap - 2 * Math.PI;
  if (gap < -Math.PI) return from + gap + 2 * Math.PI;
  return from + gap;
}

/**
 * The square a ray lands on.
 *
 * Walked cell by cell across the grid rather than thrown at the mesh: a board
 * is a field of boxes, so the first box the ray is inside is exactly the one
 * under the pointer, and it costs a few dozen comparisons per mouse move
 * instead of thirty thousand triangles. `heightAt` answers nought for ground
 * that is not there, so a pointer over the dark still names a square, as it
 * does on the plan.
 */
export function pickSquare(
  eye: Vec3,
  ray: Vec3,
  width: number,
  height: number,
  heightAt: (x: number, y: number) => number,
): { at: Square; t: number } | null {
  // Where the ray is over the board at all.
  let t0 = 0;
  let t1 = Infinity;
  for (const [from, by, size] of [
    [eye.x, ray.x, width],
    [eye.z, ray.z, height],
  ]) {
    if (Math.abs(by) < 1e-9) {
      if (from < 0 || from >= size) return null;
      continue;
    }
    const a = -from / by;
    const b = (size - from) / by;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (t0 >= t1) return null;

  const start = t0 + 1e-6;
  let x = between(0, Math.floor(eye.x + ray.x * start), width - 1);
  let y = between(0, Math.floor(eye.z + ray.z * start), height - 1);
  let t = t0;
  for (let guard = 0; guard < width + height + 4; guard++) {
    const nextX = ray.x > 0 ? (x + 1 - eye.x) / ray.x : ray.x < 0 ? (x - eye.x) / ray.x : Infinity;
    const nextY = ray.z > 0 ? (y + 1 - eye.z) / ray.z : ray.z < 0 ? (y - eye.z) / ray.z : Infinity;
    const out = Math.min(nextX, nextY);
    const top = heightAt(x, y);
    // In through the side, or down onto the top before leaving.
    if (eye.y + ray.y * t <= top) return { at: { x, y }, t };
    if (ray.y < 0) {
      const landing = (top - eye.y) / ray.y;
      if (landing <= out) return { at: { x, y }, t: landing };
    }
    if (nextX < nextY) x += Math.sign(ray.x);
    else y += Math.sign(ray.z);
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    t = out;
  }
  return null;
}

/** Where a ray meets an upright cylinder, or null. Tokens are picked this
    way: a generous post is easier to hit than a thin elbow. */
export function pickPost(
  eye: Vec3,
  ray: Vec3,
  foot: Vec3,
  radius: number,
  tall: number,
): number | null {
  const ox = eye.x - foot.x;
  const oz = eye.z - foot.z;
  const a = ray.x * ray.x + ray.z * ray.z;
  const b = ox * ray.x + oz * ray.z;
  const c = ox * ox + oz * oz - radius * radius;
  if (a < 1e-9) return c <= 0 ? (foot.y + tall - eye.y) / ray.y : null;
  const root = b * b - a * c;
  if (root < 0) return null;
  const enter = (-b - Math.sqrt(root)) / a;
  const leave = (-b + Math.sqrt(root)) / a;
  const y = eye.y + ray.y * enter;
  if (enter > 0 && y >= foot.y && y <= foot.y + tall) return enter;
  // In over the rim: from above, the top is most of what there is to hit.
  if (Math.abs(ray.y) > 1e-9) {
    const top = (foot.y + tall - eye.y) / ray.y;
    if (top > 0 && top >= enter && top <= leave) return top;
  }
  return null;
}

/** Which way a miniature looks: at the nearest one on the other side. */
export function facingOf(
  token: { at: Square; kind: string },
  others: { at: Square; kind: string; down?: boolean }[],
): number {
  let best: Square | null = null;
  let far = Infinity;
  for (const other of others) {
    if (other.kind === token.kind || other.down) continue;
    const gap = Math.hypot(other.at.x - token.at.x, other.at.y - token.at.y);
    if (gap > 0 && gap < far) {
      far = gap;
      best = other.at;
    }
  }
  return best ? Math.atan2(best.x - token.at.x, best.y - token.at.y) : 0;
}
