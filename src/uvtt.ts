import { MAP_SIZES } from './engine/dungeon';
import type { DungeonLayout, MapSize } from './engine/dungeon';
import { sideBetween, sidesOf, stretchesOf } from './engine/edges';
import type { Gate, Stretch } from './engine/edges';
import { STOREY, storeyOf } from './engine/storeys';
import type { DungeonMapFields, FixedLight } from './dungeons';
import { layPicture } from './mapArt';
import type { MapArt } from './mapArt';

/**
 * §219: a map drawn in another tool, with its walls, doors and lights.
 *
 * Universal VTT is one JSON object to a floor. Dungeondraft writes it as
 * `.dd2vtt` and others as `.uvtt` or `.df2vtt`. No standard says what is in
 * it, so this goes by what the readers and writers of it agree on. Every
 * length is in squares, and may fall anywhere inside one.
 *
 * ## Walls at any angle, on a grid
 *
 * This app has walls on the sides of squares and nowhere else. A side is
 * walled when some wall in the file crosses the line between the middles of
 * its two squares. That is the test because it keeps every room as closed as
 * it was drawn: a wall right round somewhere crosses every such line out of
 * it, whatever its angle.
 */
export interface ForeignMap {
  /** Its size in squares, as the file has it. */
  across: number;
  down: number;
  walls: Stretch[];
  gates: Gate[];
  lights: FixedLight[];
  /** The picture inside it, when there is one. */
  picture: File | null;
  /** Furniture outlines, which are left out. */
  outlines: number;
}

interface Point {
  x: number;
  y: number;
}

const LARGEST = MAP_SIZES.giant;
const MOST_LIGHTS = 200;

const isPoint = (p: unknown): p is Point => {
  const { x, y } = (p ?? {}) as Point;
  return Number.isFinite(x) && Number.isFinite(y);
};
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** The sides one straight piece of wall runs across, on a map this large. */
export function crossed(from: Point, to: Point, across: number, down: number): string[] {
  /* Moved by a hair, a different one each way, so a wall drawn exactly through
     the middles of squares falls on one side of them and not between. */
  const [a, b] = [from, to].map(({ x, y }) => ({ x: x + 1e-4, y: y + 2e-4 }));
  const out: string[] = [];
  const along = (p: 'x' | 'y', q: 'x' | 'y', wide: number, deep: number) => {
    const [lo, hi] = [Math.min(a[p], b[p]), Math.max(a[p], b[p])];
    for (let i = Math.max(0, Math.ceil(lo - 0.5)); i < wide && i + 0.5 < hi; i++) {
      const met = a[q] + ((i + 0.5 - a[p]) / (b[p] - a[p])) * (b[q] - a[q]);
      const j = Math.floor(met - 0.5);
      if (j < 0 || j + 1 >= deep) continue; // The rim, or off the map.
      out.push(sideBetween({ [p]: i, [q]: j } as unknown as Point, { [p]: i, [q]: j + 1 } as unknown as Point)!);
    }
  };
  along('x', 'y', across, down);
  along('y', 'x', down, across);
  return out;
}

/** The side a door too short to cross any line sits on. */
export function nearest(a: Point, b: Point, across: number, down: number): string[] {
  const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
  const level = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y);
  const at = level ? { x: Math.floor(x), y: Math.round(y) } : { x: Math.round(x), y: Math.floor(y) };
  const beside = level ? { x: at.x, y: at.y - 1 } : { x: at.x - 1, y: at.y };
  if (beside.x < 0 || beside.y < 0 || at.x >= across || at.y >= down) return [];
  return [sideBetween(at, beside)!];
}

const KINDS = [
  ['image/png', [0x89, 0x50, 0x4e, 0x47]],
  ['image/webp', [0x52, 0x49, 0x46, 0x46]],
  ['image/jpeg', [0xff, 0xd8, 0xff]],
] as const;

function pictureIn(raw: unknown): File | null {
  if (typeof raw !== 'string' || !raw) return null;
  let text: string;
  try {
    text = atob(raw.replace(/^data:[^,]*,/, ''));
  } catch {
    return null;
  }
  const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
  const type = KINDS.find(([, head]) => head.every((b, i) => bytes[i] === b))?.[0];
  return type ? new File([bytes], 'map', { type }) : null;
}

/** What is in the file, or null when it is not such a map. */
export function readForeign(text: string): ForeignMap | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const plan = raw?.resolution as { map_origin?: unknown; map_size?: unknown } | undefined;
  const size = plan?.map_size;
  if (!isPoint(size) || size.x < 1 || size.y < 1 || size.x > 400 || size.y > 400) return null;
  const from = isPoint(plan?.map_origin) ? plan.map_origin : { x: 0, y: 0 };
  const across = Math.min(LARGEST.width, Math.ceil(size.x));
  const down = Math.min(LARGEST.height, Math.ceil(size.y));
  const moved = ({ x, y }: Point): Point => ({ x: x - from.x, y: y - from.y });

  const walled = new Set<string>();
  for (const line of listOf(raw.line_of_sight)) {
    const points = listOf(line).filter(isPoint).map(moved);
    for (let i = 1; i < points.length; i++) {
      for (const side of crossed(points[i - 1], points[i], across, down)) walled.add(side);
    }
  }

  const gates: Gate[] = [];
  const taken = new Set<string>();
  for (const door of listOf(raw.portals) as { bounds?: unknown; closed?: unknown }[]) {
    const [a, b] = listOf(door?.bounds).filter(isPoint).map(moved);
    if (!a || !b) continue;
    const over = crossed(a, b, across, down);
    const sides = (over.length ? over : nearest(a, b, across, down)).filter((side) => !taken.has(side));
    for (const side of sides) {
      taken.add(side);
      walled.delete(side);
    }
    // A slanting door comes out as steps, each a door of its own.
    for (const stretch of stretchesOf(sides)) gates.push({ ...stretch, ...(door.closed === false && { open: true }) });
  }

  const lights: FixedLight[] = [];
  for (const light of listOf(raw.lights) as { position?: unknown; range?: unknown }[]) {
    if (!isPoint(light?.position) || !Number.isFinite(light.range)) continue;
    const { x, y } = moved(light.position);
    const at = { x: Math.floor(x), y: Math.floor(y) };
    const squares = Math.min(60, Math.round(light.range as number));
    if (squares < 1 || at.x < 0 || at.y < 0 || at.x >= across || at.y >= down) continue;
    // The file has one radius and the rules have two. Most lights in the book
    // are as far again dim as they are bright, so it is halved.
    const bright = Math.ceil(squares / 2) * 5;
    lights.push({ label: 'Light', at, bright, dim: squares * 5 - bright });
    if (lights.length === MOST_LIGHTS) break;
  }

  return {
    across: size.x,
    down: size.y,
    walls: stretchesOf(walled),
    gates,
    lights,
    picture: pictureIn(raw.image),
    outlines: listOf(raw.objects_line_of_sight).length,
  };
}

/** Is it more than the largest map here can hold? */
export const tooLarge = ({ across, down }: ForeignMap): boolean => across > LARGEST.width || down > LARGEST.height;

const EMPTY: DungeonLayout = { rooms: [], corridors: [], doors: [] };

/**
 * It laid on one floor of the map being drawn. The walls, doors, lights and
 * picture that floor had go. Rooms somebody drew by hand stay.
 */
export function layForeign(
  draft: DungeonMapFields,
  map: ForeignMap,
  floor: number,
  size: MapSize,
  art?: MapArt,
): DungeonMapFields {
  const up = <T extends Point>(at: T): T => ({ ...at, x: at.x + floor * STOREY });
  const others = <T extends { x: number }>(all: T[] | undefined) => (all ?? []).filter((s) => storeyOf(s) !== floor);
  const layout = draft.layout ?? EMPTY;
  const bare = !draft.layout || ((layout.storeys ?? 1) === 1 && !layout.rooms.length);
  const larger = MAP_SIZES[size].width > MAP_SIZES[draft.mapSize].width;
  const lights = [
    ...(draft.lights ?? []).filter((l) => storeyOf(l.at) !== floor),
    ...map.lights.map((l) => ({ ...l, at: up(l.at) })),
  ];
  return {
    ...draft,
    mapSize: bare || larger ? size : draft.mapSize,
    mapRooms: draft.layout ? draft.mapRooms : 0,
    layout: {
      ...layout,
      walls: [...others(layout.walls), ...map.walls.map(up)],
      gates: [...others(layout.gates), ...map.gates.map(up)],
    },
    lights: lights.length ? lights : undefined,
    ...(art && { art: layPicture(draft.art, floor, { ...art, x: floor * STOREY }) }),
  };
}

const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What came of it, for whoever chose the file. */
export function saidOf(map: ForeignMap): string {
  const squares = map.walls.reduce((n, wall) => n + sidesOf(wall).length, 0);
  return [
    `Brought in ${squares * 5} feet of wall, ${some(map.gates.length, 'door')} and ${some(map.lights.length, 'light')}.`,
    ...(map.picture ? [] : ['There was no picture in it.']),
    ...(tooLarge(map)
      ? [`It is ${Math.ceil(map.across)} by ${Math.ceil(map.down)} squares. The part past ${LARGEST.width} by ${LARGEST.height} is left off.`]
      : []),
    ...(map.outlines ? ['Furniture is in the picture only: paint over what should be in the way.'] : []),
    ...(map.lights.length ? ['The lights show once the fight has its light set to dark.'] : []),
  ].join(' ');
}
