import type { Dungeon, DungeonLayout, Room } from './dungeon';

/**
 * §178: more than one floor.
 *
 * A square is still `{ x, y }`, and which storey it is on is part of `x`:
 * storey 0 starts at 0, storey 1 at 1000, storey 2 at 2000. So every map keyed
 * by a square, every saved token and every message on the wire already carries
 * the storey, and the two rules that matter come free. No map is wider than 128
 * squares, so another storey is thousands of feet away to anything that
 * measures, and there is no floor in between for anything to walk across.
 *
 * Two things know better: sight never crosses (`lineOfSight`), and a flight of
 * stairs joins a square to the same square one storey on (`walkMap`).
 *
 * Nothing here says which way is up. A tower's second storey is above its
 * first and a dungeon's is below, and no rule asks.
 */
export const STOREY = 1000;
export const MAX_STOREYS = 8;

interface At {
  x: number;
  y: number;
}

/** Which storey a square is on, from 0. */
export const storeyOf = (at: { x: number }): number => Math.floor(at.x / STOREY);

/** The same square on another storey. */
export const onto = <T extends At>(at: T, storey: number): T => ({
  ...at,
  x: at.x + (storey - storeyOf(at)) * STOREY,
});

/** A size with its storeys, which a dungeon is. */
export interface Extent {
  width: number;
  height: number;
  storeys?: number;
}

/** Every square of a map, one storey after another. */
export function* squaresOf({ width, height, storeys = 1 }: Extent): Generator<At> {
  for (let storey = 0; storey < storeys; storey++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) yield { x: storey * STOREY + x, y };
    }
  }
}

/** Whether there is such a square on the map at all. */
export function onMap({ width, height, storeys = 1 }: Extent, at: At): boolean {
  const storey = storeyOf(at);
  return storey >= 0 && storey < storeys && at.x - storey * STOREY < width && at.y >= 0 && at.y < height;
}

/** One step of the arrow keys, kept on the map and on its own storey. */
export function nudge({ width, height }: Extent, at: At, [dx, dy]: [number, number]): At {
  const left = storeyOf(at) * STOREY;
  return {
    x: Math.min(left + width - 1, Math.max(left, at.x + dx)),
    y: Math.min(height - 1, Math.max(0, at.y + dy)),
  };
}

/** A square said aloud, counted from one. The floor only when it is not the first. */
export const placeName = (at: At): string => {
  const storey = storeyOf(at);
  return `column ${at.x - storey * STOREY + 1}, row ${at.y + 1}${storey > 0 ? `, floor ${storey + 1}` : ''}`;
};

/** The same, as short as a list has room for. */
export const placeShort = (at: At): string => {
  const storey = storeyOf(at);
  return `${at.x - storey * STOREY},${at.y}${storey > 0 ? ` on floor ${storey + 1}` : ''}`;
};

/**
 * Where the stairs on a square lead. A flight is written down once, by its
 * end on the lower-numbered storey.
 */
export function stairsFrom(flights: readonly At[] | undefined, at: At): At[] {
  if (!flights?.length) return [];
  const is = (x: number) => flights.some((f) => f.x === x && f.y === at.y);
  return [
    ...(is(at.x) ? [{ x: at.x + STOREY, y: at.y }] : []),
    ...(is(at.x - STOREY) ? [{ x: at.x - STOREY, y: at.y }] : []),
  ];
}

// --------------------------------------------------------------- building

/**
 * The stairs tool. On a square with stairs it takes them away; otherwise it
 * joins this storey to the next, or the last one to the one before it.
 */
export function toggleStairs(layout: DungeonLayout, at: At): DungeonLayout {
  const flights = layout.flights ?? [];
  const kept = flights.filter((f) => f.y !== at.y || (f.x !== at.x && f.x !== at.x - STOREY));
  if (kept.length < flights.length) return { ...layout, flights: kept };
  const storeys = layout.storeys ?? 1;
  if (storeys < 2) return layout;
  const from = Math.min(storeyOf(at), storeys - 2);
  const { x, y } = onto(at, from);
  return { ...layout, flights: [...flights, { x, y }] };
}

const middle = (room: Room): At => ({ x: room.x + (room.w >> 1), y: room.y + (room.h >> 1) });

/**
 * Another storey on top of the count. Given a dungeon it is laid out as that
 * one, with stairs to it from the storey before; given nothing it is open
 * ground to draw on.
 */
export function addStorey(layout: DungeonLayout, plan?: Dungeon): DungeonLayout {
  const storeys = layout.storeys ?? 1;
  if (storeys >= MAX_STOREYS) return layout;
  const next = { ...layout, storeys: storeys + 1 };
  if (!plan) return next;
  const up = <T extends At>(at: T): T => onto(at, storeys);
  const rooms = plan.rooms.map((room, i) => ({ ...up(room), id: layout.rooms.length + i + 1 }));

  /* The stairs go where both storeys have a room, as far as can be from where
     this storey is entered: the first room, or the last flight's landing. */
  const below = layout.rooms.filter((room) => storeyOf(room) === storeys - 1);
  const landing = layout.flights?.find((f) => storeyOf(f) === storeys - 2);
  const start = landing ? onto(landing, storeys - 1) : below[0] && middle(below[0]);
  const inside = (room: Room, at: At) =>
    at.x >= room.x && at.x < room.x + room.w && at.y >= room.y && at.y < room.y + room.h;
  const taken = [...layout.doors, ...plan.doors.map((d) => onto(d, storeys - 1))];
  let best: At | null = null;
  let far = -1;
  for (const room of below) {
    if (room.hidden) continue;
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) {
        const at = { x, y };
        if (taken.some((t) => t.x === x && t.y === y)) continue;
        if (!rooms.some((r) => inside(r, up(at)))) continue;
        const away = Math.max(Math.abs(x - start.x), Math.abs(y - start.y));
        if (away > far) [best, far] = [at, away];
      }
    }
  }
  return {
    ...next,
    rooms: [...layout.rooms, ...rooms],
    corridors: [...layout.corridors, ...plan.corridors.map((c) => ({ points: c.points.map(up) }) as typeof c)],
    doors: [...layout.doors, ...plan.doors.map(up)],
    ...(best && { flights: [...(layout.flights ?? []), best] }),
  };
}

/** The last storey taken off again, and the stairs to it. */
export function dropStorey(layout: DungeonLayout): DungeonLayout {
  const storeys = (layout.storeys ?? 1) - 1;
  if (storeys < 1) return layout;
  const stays = (at: At) => storeyOf(at) < storeys;
  return {
    ...layout,
    storeys,
    rooms: layout.rooms.filter(stays),
    corridors: layout.corridors.filter((c) => stays(c.points[0])),
    doors: layout.doors.filter(stays),
    traps: layout.traps?.filter(stays),
    ...(layout.walls && { walls: layout.walls.filter(stays) }),
    ...(layout.gates && { gates: layout.gates.filter(stays) }),
    flights: layout.flights?.filter((f) => storeyOf(f) < storeys - 1),
  };
}
