import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import type { Dungeon } from '../engine/dungeon';
import { groundCells } from '../engine/ground';
import { sidesOf, squaresOfSide } from '../engine/edges';
import { STEP_H } from '../engine/orbit';
import { elevationAt, keyOf } from '../terrain';
import type { ElevationMap, TerrainKind, TerrainMap } from '../terrain';
import type { Square } from '../encounter';
import { SPAN } from './textures';
import type { Surface } from './textures';

/**
 * §171: the ground of the 3D board, as triangles.
 *
 * Which squares exist is `groundCells`, so ground the party has not found is
 * absent: not dark, not behind a wall, never built.
 */

/**
 * How much lighter or darker one square is than the next, within 4%. A hash of
 * the square and not a random, or the ground would shimmer on every rebuild.
 */
function cellJitter(x: number, y: number): number {
  let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
  h = (Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0) % 1000;
  return 0.96 + (h / 1000) * 0.08;
}

/** A painted wall stands this far above its square. */
export const WALL_H = 1.1;
/** A room's own walls: high enough to be a wall, low enough to see over. */
export const EDGE_H = 1;
export const EDGE_W = 0.16;
/** A wall between two squares. Low, because it has something to see on both sides. */
export const LOW_H = 0.62;
/** What is left of a room's wall when the camera looks over it. */
export const CURB_H = 0.14;
/** Water lies this far under the lip of its square. */
export const WATER_DROP = 0.12;

/** North, east, south, west: the order every per-side table here uses. */
export const SIDES = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
] as const;

/** How the party knows a square, as a brightness and a tint. */
export type Shade = (key: string) => Color;

export interface GroundInput {
  dungeon: Dungeon;
  terrain: TerrainMap;
  elevation: ElevationMap;
  known?: ReadonlySet<string>;
  /** §175: whether a picture lies on this square. */
  pictured?: (x: number, y: number) => boolean;
}

/** A stretch of room wall: the square it belongs to and which side of it. */
export interface Edge {
  at: Square;
  side: 0 | 1 | 2 | 3;
}

export interface Doorway extends Edge {
  locked: boolean;
}

/** §219: a wall or a door on the line between two squares. */
export interface Between {
  /** Where its middle is, and the higher of the two floors it stands on. */
  x: number;
  y: number;
  floor: number;
  /** It runs east to west. */
  level: boolean;
  /** The squares beside it that are on the board. */
  beside: Square[];
}

export interface Ground {
  cells: Square[];
  /** Whether there is ground here that the party knows of. */
  has: (key: string) => boolean;
  /** The top of whatever fills the square, walls included. For the pointer. */
  topAt: (x: number, y: number) => number;
  /** Where something standing on the square has its feet. */
  floorAt: (at: Square) => number;
  edges: Edge[];
  doorways: Doorway[];
  between: { walls: Between[]; gates: (Between & { open: boolean })[] };
}

export function layGround({ dungeon, terrain, elevation, known }: GroundInput): Ground {
  const all = new Set(groundCells(dungeon, terrain).map(keyOf));
  const cells = groundCells(dungeon, terrain, known);
  const here = new Set(cells.map(keyOf));
  const floorAt = (at: Square) => elevationAt(elevation, at) * STEP_H;
  const topAt = (x: number, y: number) => {
    const key = `${x},${y}`;
    if (!here.has(key)) return 0;
    return (elevation[key] ?? 0) * STEP_H + (terrain[key] === 'wall' ? WALL_H : 0);
  };

  /*
    Walls go up only where the map really ends. An edge that is open because
    the party has not looked past it yet gets none: a wall there would be a
    claim about a place nobody has seen.
  */
  const edges: Edge[] = [];
  if (dungeon.rooms.length) {
    for (const at of cells) {
      if (terrain[keyOf(at)] === 'wall') continue;
      SIDES.forEach(({ dx, dy }, side) => {
        if (!all.has(`${at.x + dx},${at.y + dy}`)) edges.push({ at, side: side as Edge['side'] });
      });
    }
  }

  const roomOf = (x: number, y: number) =>
    dungeon.rooms.find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h);
  const doorways: Doorway[] = [];
  for (const door of dungeon.doors) {
    if (!here.has(keyOf(door))) continue;
    const mine = roomOf(door.x, door.y);
    const open = SIDES.map(({ dx, dy }) => {
      const key = `${door.x + dx},${door.y + dy}`;
      return all.has(key) && (!mine || roomOf(door.x + dx, door.y + dy) !== mine);
    });
    const side = open.indexOf(true);
    if (side >= 0) {
      doorways.push({ at: { x: door.x, y: door.y }, side: side as Edge['side'], locked: !!door.locked });
    }
  }

  /* Where the map ends there is a room's own wall already. */
  const standing = (side: string): Between[] => {
    const pair = squaresOfSide(side);
    const beside = pair.filter((at) => here.has(keyOf(at)));
    if (!beside.length || !pair.every((at) => all.has(keyOf(at)))) return [];
    const { x, y } = pair[1];
    const level = pair[0].x === x;
    return [{ x: level ? x + 0.5 : x, y: level ? y : y + 0.5, floor: Math.max(...beside.map(floorAt)), level, beside }];
  };
  const between = {
    walls: (dungeon.walls ?? []).flatMap(sidesOf).flatMap(standing),
    gates: (dungeon.gates ?? []).flatMap((gate) =>
      sidesOf(gate).flatMap(standing).map((one) => ({ ...one, open: !!gate.open })),
    ),
  };
  return { cells, has: (key) => here.has(key), topAt, floorAt, edges, doorways, between };
}

const LAID: Partial<Record<TerrainKind, Surface>> = {
  wall: 'wall',
  floor: 'stone',
  stairs: 'stone',
  planks: 'wood',
  grass: 'grass',
  earth: 'earth',
};

/**
 * What a square is floored with. A square holds one kind, so a table painted
 * in a plank room has nowhere to say what is under it: it is the same as next
 * door.
 */
export function surfaceAt(terrain: TerrainMap, x: number, y: number, indoors: boolean): Surface {
  const kind = terrain[`${x},${y}`];
  const laid = kind && LAID[kind];
  if (laid) return laid;
  if (kind && kind !== 'water') {
    for (const { dx, dy } of SIDES) {
      const beside = terrain[`${x + dx},${y + dy}`];
      const next = beside && beside !== 'wall' && beside !== 'stairs' && LAID[beside];
      if (next) return next;
    }
  }
  return indoors ? 'stone' : 'grass';
}

/** Growing lists of vertex data for one material. */
class Sheet {
  position: number[] = [];
  normal: number[] = [];
  uv: number[] = [];
  color: number[] = [];

  /** Four corners, counter-clockwise from outside. */
  quad(corners: number[][], normal: number[], uvs: number[][], tint: Color) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.position.push(...corners[i]);
      this.normal.push(...normal);
      this.uv.push(...uvs[i]);
      this.color.push(tint.r, tint.g, tint.b);
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new Float32BufferAttribute(this.color, 3));
    return geometry;
  }
}

/** One geometry per surface that is actually on the board. */
export function meshGround(input: GroundInput, ground: Ground, shade: Shade): Map<Surface | 'picture', BufferGeometry> {
  const { dungeon, terrain, elevation, pictured } = input;
  const sheets = new Map<Surface | 'picture', Sheet>();
  const sheet = (surface: Surface | 'picture') => {
    const found = sheets.get(surface) ?? new Sheet();
    sheets.set(surface, found);
    return found;
  };
  const here = new Set(ground.cells.map(keyOf));
  const lowest = Math.min(0, ...Object.values(elevation)) * STEP_H - 0.7;
  const topOf = (key: string, x: number, y: number) =>
    ground.topAt(x, y) - (terrain[key] === 'water' ? 0.4 : 0);

  for (const { x, y } of ground.cells) {
    const key = `${x},${y}`;
    const kind = terrain[key];
    const top = topOf(key, x, y);
    const tint = shade(key).clone().multiplyScalar(cellJitter(x, y));
    const cap = surfaceAt(terrain, x, y, dungeon.rooms.length > 0);
    const flat = [[x, y + 1], [x + 1, y + 1], [x + 1, y], [x, y]];
    const uvs = flat.map(([u, v]) => [u / SPAN, -v / SPAN]);
    // A floor somebody painted on purpose covers the picture; a table on a
    // pictured floor stands on the picture.
    if (pictured?.(x, y) && kind !== 'water' && !(kind && LAID[kind])) {
      const on = flat.map(([u, v]) => [u / dungeon.width, 1 - v / dungeon.height]);
      sheet('picture').quad(flat.map(([px, pz]) => [px, top, pz]), [0, 1, 0], on, shade(key));
    } else sheet(cap).quad(flat.map(([px, pz]) => [px, top, pz]), [0, 1, 0], uvs, tint);
    if (kind === 'water') {
      const line = ground.topAt(x, y) - WATER_DROP;
      sheet('water').quad(flat.map(([px, pz]) => [px, line, pz]), [0, 1, 0], uvs, shade(key));
    }

    SIDES.forEach(({ dx, dy }, side) => {
      const next = `${x + dx},${y + dy}`;
      const foot = here.has(next) ? topOf(next, x + dx, y + dy) : lowest;
      if (foot >= top) return;
      const [a, b] = [
        [[x + 1, y], [x, y]],
        [[x + 1, y + 1], [x + 1, y]],
        [[x, y + 1], [x + 1, y + 1]],
        [[x, y], [x, y + 1]],
      ][side];
      const u = side % 2 ? y : x;
      sheet(kind === 'wall' ? 'wall' : 'cliff').quad(
        [[a[0], foot, a[1]], [b[0], foot, b[1]], [b[0], top, b[1]], [a[0], top, a[1]]],
        [dx, 0, dy],
        [[u / SPAN, foot / SPAN], [(u + 1) / SPAN, foot / SPAN], [(u + 1) / SPAN, top / SPAN], [u / SPAN, top / SPAN]],
        tint,
      );
    });
  }
  return new Map([...sheets].map(([surface, built]) => [surface, built.build()]));
}
