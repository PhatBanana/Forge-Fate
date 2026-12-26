import type { Square } from '../encounter';
import { corridorSquares } from './dungeon';
import type { Dungeon } from './dungeon';
import { shutSides, squaresOfSide } from './edges';
import { STOREY, onMap, storeyOf } from './storeys';
import { TERRAIN_BY_KIND, squareOf } from '../terrain';
import type { ElevationMap, TerrainMap } from '../terrain';

/**
 * §225: the map as numbers, for the two sums that ask about every square of
 * it: who can see what, and what it costs to walk there.
 *
 * Everything else in the app names a square by its text key, which is the
 * right shape for saving and sending. Sight on the largest map asks about
 * squares by the million, and making a string for each was most of the time
 * the end of a turn took. So the map is read once into arrays, and kept until
 * the dungeon, the paint or the heights are a different object.
 */
export interface SightContext {
  dungeon: Dungeon;
  terrain: TerrainMap;
  elevation: ElevationMap;
}

/** What is underfoot, as bits, for `path.ts`. */
export const DIFFICULT = 1;
export const SWIM = 2;
export const STAIRS = 4;
export const SHUT = 8;

export interface Field {
  width: number;
  height: number;
  storeys: number;
  /** Each square's text key, for handing answers back. */
  keys: string[];
  /** Open by the drawing, or by anything painted there but a wall. */
  open: Uint8Array;
  /** How high each square's ground is. */
  ground: Float64Array;
  /** How high it reaches with what stands on it. Infinity is rock or a wall. */
  top: Float64Array;
  foot: Uint8Array;
  /** Which squares have something shut along their north, and their west. Null with no such sides. */
  north: Uint8Array | null;
  west: Uint8Array | null;
  /** What each pair of eyes has a clear line to, by where they stand. */
  seen: Map<number, Uint8Array>;
}

/** Where a square is in the arrays, or -1 when it is off the map. */
export const indexIn = (map: { width: number; height: number; storeys?: number }, at: Square): number => {
  if (!onMap(map, at)) return -1;
  const storey = storeyOf(at);
  return (storey * map.height + at.y) * map.width + at.x - storey * STOREY;
};

/** What follows from the dungeon alone, so a stroke of the brush does not redo it. */
interface Plan {
  drawn: Uint8Array;
  keys: string[];
  north: Uint8Array | null;
  west: Uint8Array | null;
}
const plans = new WeakMap<Dungeon, Plan>();

function planOf(dungeon: Dungeon): Plan {
  const kept = plans.get(dungeon);
  if (kept) return kept;
  const { width, height, storeys = 1, rooms, corridors, flights } = dungeon;
  const size = width * height * storeys;
  const drawn = new Uint8Array(size);
  // §178: a storey nothing was drawn on has nothing to be inside of.
  const used = new Set(rooms.map(storeyOf));
  for (let n = 0; n < storeys; n++) if (!used.has(n)) drawn.fill(1, n * width * height, (n + 1) * width * height);
  const open = (at: Square) => {
    const i = indexIn(dungeon, at);
    if (i >= 0) drawn[i] = 1;
  };
  for (const r of rooms) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) open({ x, y });
  }
  for (const c of corridors) corridorSquares(c).forEach(open);
  // §178: a landing is floor, whatever was or was not built around it.
  for (const f of flights ?? []) [f, { x: f.x + STOREY, y: f.y }].forEach(open);

  const keys: string[] = [];
  for (let n = 0; n < storeys; n++) {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) keys.push(`${n * STOREY + x},${y}`);
  }

  const shut = shutSides(dungeon);
  let north: Uint8Array | null = null;
  let west: Uint8Array | null = null;
  if (shut.size) {
    north = new Uint8Array(size);
    west = new Uint8Array(size);
    for (const side of shut) {
      const [before, at] = squaresOfSide(side);
      const i = indexIn(dungeon, at);
      if (i >= 0) (before.x === at.x ? north : west)[i] = 1;
    }
  }
  const plan = { drawn, keys, north, west };
  plans.set(dungeon, plan);
  return plan;
}

const fields = new WeakMap<Dungeon, { terrain: TerrainMap; elevation: ElevationMap; field: Field }>();

export function fieldOf({ dungeon, terrain, elevation }: SightContext): Field {
  const kept = fields.get(dungeon);
  if (kept && kept.terrain === terrain && kept.elevation === elevation) return kept.field;
  const { width, height, storeys = 1 } = dungeon;
  const { drawn, keys, north, west } = planOf(dungeon);
  const size = drawn.length;
  const open = drawn.slice();
  const ground = new Float64Array(size);
  const top = new Float64Array(size);
  const foot = new Uint8Array(size);
  for (const key in elevation) {
    const i = indexIn(dungeon, squareOf(key));
    if (i >= 0) ground[i] = elevation[key] ?? 0;
  }
  for (const key in terrain) {
    const i = indexIn(dungeon, squareOf(key));
    const kind = terrain[key];
    if (i < 0 || !kind) continue;
    const info = TERRAIN_BY_KIND[kind];
    // §272: planks, grass or a barrel are painted on ground as much as floor is,
    // and the board has always drawn them so. Only a wall leaves rock as rock.
    if (kind !== 'wall') open[i] = 1;
    top[i] = kind === 'wall' ? Infinity : info.blocksSight ? 1 : 0;
    foot[i] =
      (info.blocksMovement ? SHUT : 0) |
      (info.difficult ? DIFFICULT : 0) |
      (info.swim ? SWIM : 0) |
      (kind === 'stairs' ? STAIRS : 0);
  }
  for (let i = 0; i < size; i++) {
    if (open[i]) top[i] += ground[i];
    else {
      top[i] = Infinity;
      foot[i] = SHUT;
    }
  }
  const field = { width, height, storeys, keys, open, ground, top, foot, north, west, seen: new Map() };
  fields.set(dungeon, { terrain, elevation, field });
  return field;
}

/**
 * Whether nothing shut lies between two squares that touch, by where they are
 * in the arrays. Past a corner either way round will do, provided `mayPass`
 * says the square on that way can be used.
 */
export function openStep(
  { north, west, width }: Field,
  from: number,
  dx: number,
  dy: number,
  mayPass?: (i: number) => boolean,
): boolean {
  const across = (i: number) => !west || !west[dx > 0 ? i + 1 : i];
  const down = (i: number) => !north || !north[dy > 0 ? i + width : i];
  if (!dy) return across(from);
  if (!dx) return down(from);
  const beside = from + dx;
  const along = from + dy * width;
  return (
    ((!mayPass || mayPass(beside)) && across(from) && down(beside)) ||
    ((!mayPass || mayPass(along)) && down(from) && across(along))
  );
}

/** Whether a wall or a shut door is on the line. The same whole numbers as `wallOnLine`. */
export function wallBetween(field: Field, from: number, dx: number, dy: number): boolean {
  if (!field.north) return false;
  const [sx, sy] = [Math.sign(dx), Math.sign(dy)];
  const [w, h] = [Math.abs(dx), Math.abs(dy)];
  let at = from;
  for (let i = 0, j = 0; i < w || j < h; ) {
    const across = i < w ? (2 * i + 1) * h : Infinity;
    const down = j < h ? (2 * j + 1) * w : Infinity;
    const x = across <= down ? sx : 0;
    const y = down <= across ? sy : 0;
    if (x) i++;
    if (y) j++;
    if (!openStep(field, at, x, y)) return true;
    at += x + y * field.width;
  }
  return false;
}

/** Eyes are half a step above the ground stood on. */
export const EYE = 0.5;

/**
 * The square that cuts the sight line between two squares of one storey, or
 * -1 when none does. Sampled four times a square: see `sight.ts` for why, and
 * for what the heights mean.
 */
export function cutBetween(field: Field, from: number, to: number): number {
  const { width, ground, top } = field;
  const x0 = from % width;
  const dx = (to % width) - x0;
  const y0 = (from - x0) / width;
  const dy = (to - (to % width)) / width - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 4;
  const eye = ground[from] + EYE;
  const rise = ground[to] - ground[from];
  let last = from;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const at = Math.round(y0 + dy * t) * width + Math.round(x0 + dx * t);
    // Keep the first crossing: the earliest t is where the line met the square.
    // A straight line never comes back to one it has left.
    if (at === last || at === to) continue;
    last = at;
    // Strictly above: grazing the top of a ridge passes. This is what lets an
    // archer a step up clear the mid-field rock while the same rock still
    // hides whoever is crouched directly behind it.
    if (top[at] > eye + rise * t) return at;
  }
  return -1;
}

/** Somebody walking about looks from many squares; the last few are plenty. */
const LOOKS = 64;

/** Every square of a storey with a clear line from one of them, whatever the light. */
export function looksFrom(field: Field, from: number): Uint8Array {
  const kept = field.seen.get(from);
  if (kept) return kept;
  const { width, height, seen } = field;
  const start = from - (from % (width * height));
  const out = new Uint8Array(width * height);
  const x0 = from % width;
  const y0 = (from - start - x0) / width;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (!wallBetween(field, from, x - x0, y - y0) && cutBetween(field, from, start + i) < 0) out[i] = 1;
    }
  }
  if (seen.size >= LOOKS) seen.delete(seen.keys().next().value!);
  seen.set(from, out);
  return out;
}

