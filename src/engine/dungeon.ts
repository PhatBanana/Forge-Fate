import { edgesOf, hydrateEdges } from './edges';
import type { Gate, Stretch } from './edges';
import { MAX_STOREYS, STOREY, storeyOf } from './storeys';

/**
 * A dungeon, from a seed.
 *
 * Pure, deterministic and small: the same seed gives the same map on every
 * machine, for ever. That is the whole design constraint, and it buys three
 * things at once. A DM can write `k7f3m2q1` in their notes and get the map back
 * next week. A map travels in a share link as eight characters rather than as
 * a picture. And it is testable, because "generates a dungeon" is otherwise a
 * thing you can only look at.
 *
 * The generator is the classic one - binary space partition, a room in each
 * leaf, corridors joining siblings - chosen because it produces rooms that read
 * as *rooms*, which is what a DM is going to describe out loud. Cellular
 * automata make prettier caves and worse dungeons: you cannot say "you are in
 * the third room on the left" about a blob.
 */

// ------------------------------------------------------------------- the rng

/**
 * xorshift32. Thirty lines of Mersenne Twister would buy nothing here - this
 * needs to be reproducible and cheap, not cryptographic, and `Math.random`
 * cannot be seeded at all.
 */
export function makeRng(seed: number): () => number {
  let state = seed | 0 || 0x2545f491;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    // `>>> 0` back to unsigned before dividing, or half the values are negative.
    return (state >>> 0) / 0x100000000;
  };
}

/**
 * A seed string to a number. Any text works, so a DM can seed a map on the name
 * of the place - "the sunken abbey" is a better thing to write down than a
 * number, and it is one fewer thing to lose.
 */
export function seedFrom(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** A short, readable seed to show and to put in a link. */
export function randomSeed(): string {
  return Math.floor(Math.random() * 0x100000000).toString(36).padStart(6, '0').slice(0, 8);
}

// ------------------------------------------------------------------ the shape

export interface Room {
  /** 1-based, in the order a corridor walk reaches them, so "room 3" means one. */
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * §81: a room the party has not found. Hidden is not a drawing style - a
   * hidden room is *not there* for everyone but the DM, in both renderers,
   * in the pathing and in the deployment, until the encounter reveals it.
   * See `engine/furniture.ts`, which is the only thing that resolves it.
   */
  hidden?: boolean;
}

export interface Corridor {
  /** An L, as two segments. Straight corridors have a zero-length second leg. */
  points: { x: number; y: number }[];
}

export interface Door {
  x: number;
  y: number;
  /**
   * §81: barred on the map, and nothing else. Whether it opens is a pick, a
   * break or a key, and every one of those is a ruling with a DC the DM sets
   * against a character the app cannot see the far side of - so the app says
   * *locked* and stays out of it. The same line §42 drew around lair actions
   * and §62 around starting wealth: draw the fact, decline the invention.
   */
  locked?: boolean;
}

/**
 * §81: something waiting on a square. Architecture rather than a zone: it
 * belongs to the *place* and is saved with it, where §23's zones belong to a
 * fight and tick down inside it.
 *
 * The note is the DM's own words - "scything blade, DC 15 Dex for 2d10" -
 * because there is no licensed trap table to read damage out of, and a
 * number this app invented would be a number a table trusted. Springing one
 * announces it and marks the square; what it does is the DM's call, the same
 * way finding it is.
 */
export interface Trap {
  x: number;
  y: number;
  note?: string;
}

export interface Dungeon {
  seed: string;
  width: number;
  height: number;
  rooms: Room[];
  corridors: Corridor[];
  doors: Door[];
  /** §81. Empty on a generated map: the generator authors no furniture. */
  traps: Trap[];
  /** §178: how many storeys, when more than one. See `storeys.ts`. */
  storeys?: number;
  /** §178: stairs between storeys, each by its lower-numbered end. */
  flights?: { x: number; y: number }[];
  /** §219: walls and doors that stand between squares. See `edges.ts`. */
  walls?: Stretch[];
  gates?: Gate[];
}

export interface DungeonOptions {
  /** In grid squares, each one 5 feet. */
  width?: number;
  height?: number;
  /** Roughly how many rooms. The partition decides the exact number. */
  rooms?: number;
}

const DEFAULTS = { width: 48, height: 36, rooms: 8 };

/**
 * The seed the app wakes up with. Fixed rather than random, so the map does
 * not change under a DM who reloads the page - and so two people opening the
 * app cold see the same thing when they are talking about it.
 */
export const DEFAULT_SEED = 'first light';

/** In grid squares, each one 5 feet - so Giant is 640 by 480 feet of ground. */
export const MAP_SIZES = {
  small: { width: 36, height: 27 },
  medium: { width: 48, height: 36 },
  large: { width: 64, height: 48 },
  huge: { width: 96, height: 72 },
  giant: { width: 128, height: 96 },
} as const;

export type MapSize = keyof typeof MAP_SIZES;

/** §224: sixteen rooms were lost on the giant map. */
export const MOST_ROOMS = 40;

/** The smallest a leaf can be and still hold a room worth walking into. */
const MIN_LEAF = 8;
const MIN_ROOM = 3;

interface Leaf {
  x: number;
  y: number;
  w: number;
  h: number;
  left?: Leaf;
  right?: Leaf;
  room?: Room;
}

/**
 * Split a leaf in two, along its longer axis.
 *
 * Splitting the longer side is what keeps rooms from coming out as slivers: a
 * region twice as wide as it is tall gets cut vertically, so both halves move
 * back toward square. Below `MIN_LEAF * 2` there is no room for two rooms, so
 * the leaf stays whole.
 */
function split(leaf: Leaf, rng: () => number): boolean {
  if (leaf.left || leaf.right) return false;

  const horizontal = leaf.h > leaf.w;
  const extent = horizontal ? leaf.h : leaf.w;
  if (extent < MIN_LEAF * 2) return false;

  // Cut between 35% and 65%, so the halves differ without either being a strip.
  const at = Math.floor(extent * (0.35 + rng() * 0.3));

  if (horizontal) {
    leaf.left = { x: leaf.x, y: leaf.y, w: leaf.w, h: at };
    leaf.right = { x: leaf.x, y: leaf.y + at, w: leaf.w, h: leaf.h - at };
  } else {
    leaf.left = { x: leaf.x, y: leaf.y, w: at, h: leaf.h };
    leaf.right = { x: leaf.x + at, y: leaf.y, w: leaf.w - at, h: leaf.h };
  }
  return true;
}

const leaves = (leaf: Leaf): Leaf[] =>
  leaf.left && leaf.right ? [...leaves(leaf.left), ...leaves(leaf.right)] : [leaf];

const centre = (room: Room) => ({
  x: Math.floor(room.x + room.w / 2),
  y: Math.floor(room.y + room.h / 2),
});

/**
 * Join two points with an L, going one way then the other.
 *
 * Which way first is decided by the rng rather than fixed, because a map where
 * every corridor leaves horizontally reads as generated. The elbow is the
 * corner point, and the two straight cases collapse to it harmlessly.
 */
function connect(a: { x: number; y: number }, b: { x: number; y: number }, rng: () => number): Corridor {
  const elbow = rng() < 0.5 ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
  return { points: [a, elbow, b] };
}

/**
 * Every square a corridor covers, in order, from its two segments.
 *
 * One list rather than two walks: the elbow belongs to both legs and would
 * otherwise be visited twice, which put a spurious door at every corner.
 */
export function corridorSquares(corridor: Corridor): { x: number; y: number }[] {
  const squares: { x: number; y: number }[] = [];
  const [a, elbow, b] = corridor.points;

  for (const [from, to] of [
    [a, elbow],
    [elbow, b],
  ]) {
    const steps = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    const dx = Math.sign(to.x - from.x);
    const dy = Math.sign(to.y - from.y);
    for (let i = 0; i <= steps; i++) {
      const square = { x: from.x + dx * i, y: from.y + dy * i };
      const last = squares[squares.length - 1];
      if (!last || last.x !== square.x || last.y !== square.y) squares.push(square);
    }
  }
  return squares;
}

/**
 * Where a corridor meets a room.
 *
 * A door is **always on a square inside a room** - the threshold square, the
 * one whose neighbour along the corridor is outside. The first attempt marked
 * the square on the far side of the boundary instead, on both the entering and
 * the leaving branch, which put every door one square out into open floor. It
 * looked plausible in a list and was obvious the moment the map was drawn as
 * text: doors floating in corridors with no wall near them.
 *
 * That is what `everyDoorIsOnARoomEdge` in the tests now pins.
 */
function doorsFor(rooms: Room[], corridor: Corridor): Door[] {
  const squares = corridorSquares(corridor);
  const found: Door[] = [];

  for (let i = 0; i < squares.length; i++) {
    if (!insideAny(rooms, squares[i].x, squares[i].y)) continue;
    const before = squares[i - 1];
    const after = squares[i + 1];
    const opensOut =
      (before && !insideAny(rooms, before.x, before.y)) ||
      (after && !insideAny(rooms, after.x, after.y));
    if (opensOut) found.push(squares[i]);
  }
  return found;
}

/** Two corridors can meet a room at the same square; it is still one door. */
function dedupe(doors: Door[]): Door[] {
  const seen = new Set<string>();
  return doors.filter((door) => {
    const key = `${door.x},${door.y}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const insideAny = (rooms: Room[], x: number, y: number) =>
  rooms.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);

export function generateDungeon(seed: string, options: DungeonOptions = {}): Dungeon {
  const width = options.width ?? DEFAULTS.width;
  const height = options.height ?? DEFAULTS.height;

  /*
    Zero rooms is a blank grid, on purpose: the canvas for a hand-built map.
    Terrain painting can carve floor and walls square by square, and a DM who
    wants to lay their own rooms out needs somewhere with none already on it.
  */
  if (options.rooms === 0) {
    return { seed, width, height, rooms: [], corridors: [], doors: [], traps: [] };
  }

  const target = Math.max(2, options.rooms ?? DEFAULTS.rooms);
  const rng = makeRng(seedFrom(seed));

  // Partition until there are enough leaves to hold the rooms asked for.
  const root: Leaf = { x: 0, y: 0, w: width, h: height };
  let open = [root];
  while (open.length < target) {
    // Split the largest leaf, so the rooms end up a similar size rather than
    // one hall and a warren.
    const biggest = [...open].sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (!split(biggest, rng)) break;
    open = leaves(root);
  }

  const rooms: Room[] = [];
  for (const leaf of leaves(root)) {
    // Inset by one so neighbouring rooms never share a wall, which is what
    // makes a corridor between them meaningful.
    const maxW = leaf.w - 2;
    const maxH = leaf.h - 2;
    if (maxW < MIN_ROOM || maxH < MIN_ROOM) continue;

    const w = MIN_ROOM + Math.floor(rng() * (maxW - MIN_ROOM + 1));
    const h = MIN_ROOM + Math.floor(rng() * (maxH - MIN_ROOM + 1));
    const x = leaf.x + 1 + Math.floor(rng() * (maxW - w + 1));
    const y = leaf.y + 1 + Math.floor(rng() * (maxH - h + 1));
    rooms.push({ id: rooms.length + 1, x, y, w, h });
  }

  /*
    Join them in a chain rather than by tree sibling.

    A BSP tree joins siblings, which is tidy and produces a map where two rooms
    can be adjacent on screen and twenty squares apart to walk. Sorting by
    position and joining neighbours gives a dungeon you can describe as a route,
    which is what a DM narrates.
  */
  const order = [...rooms].sort((a, b) => a.x - b.x || a.y - b.y);
  order.forEach((room, i) => {
    room.id = i + 1;
  });

  const corridors: Corridor[] = [];
  for (let i = 1; i < order.length; i++) {
    corridors.push(connect(centre(order[i - 1]), centre(order[i]), rng));
  }

  const doors = dedupe(corridors.flatMap((corridor) => doorsFor(rooms, corridor)));

  return { seed, width, height, rooms: order, corridors, doors, traps: [] };
}

// ------------------------------------------------------- §73: custom layouts

/**
 * A dungeon's architecture as an *editable* value: the same rooms, corridors
 * and doors a generated dungeon has, held directly instead of implied by a
 * seed. The generator becomes one way to start; the layout is what you keep.
 *
 * Every edit helper below is pure - layout in, layout out - because the
 * editor's undo story is React state and the tests want values, not effects.
 * Two invariants are maintained the way the generator maintains them: room
 * ids stay 1..n in west-to-east order (so "room 3" keeps meaning one), and a
 * door always stands on a square inside a room.
 */
export interface DungeonLayout {
  rooms: Room[];
  corridors: Corridor[];
  doors: Door[];
  /**
   * §81. Optional rather than required because every layout written before
   * §81 exists without it, and a stored map is a thing this app promises to
   * keep - the same reason `terrain` and `elevation` are optional on a fight.
   */
  traps?: Trap[];
  /** §178: as on `Dungeon`. */
  storeys?: number;
  flights?: { x: number; y: number }[];
  /** §219: as on `Dungeon`. */
  walls?: Stretch[];
  gates?: Gate[];
}

/** The generated architecture, materialised for editing. */
export function layoutOf(dungeon: Dungeon): DungeonLayout & { traps: Trap[] } {
  return {
    rooms: dungeon.rooms.map((r) => ({ ...r })),
    corridors: dungeon.corridors.map((c) => ({ points: c.points.map((p) => ({ ...p })) })),
    doors: dungeon.doors.map((d) => ({ ...d })),
    traps: dungeon.traps.map((t) => ({ ...t })),
    ...edgesOf(dungeon),
    ...((dungeon.storeys ?? 1) > 1 && {
      storeys: dungeon.storeys,
      flights: (dungeon.flights ?? []).map((f) => ({ ...f })),
    }),
  };
}

/**
 * The one constructor every consumer goes through: a hand-built layout wins;
 * without one, the seed generates as it always has. This is what keeps the
 * Dungeons editor, the battle screen and the deployment planner reading the
 * same architecture from the same fields.
 */
export function dungeonFrom(
  seed: string,
  size: MapSize,
  rooms: number,
  layout?: DungeonLayout,
): Dungeon {
  const { width, height } = MAP_SIZES[size];
  // §81: `traps` is optional on a stored layout and required on a dungeon, so
  // the default lands here, in the one constructor everything goes through.
  if (layout) {
    return {
      seed,
      width,
      height,
      ...layoutOf({ seed, width, height, ...layout, traps: layout.traps ?? [] }),
    };
  }
  return generateDungeon(seed, { rooms, width, height });
}

/** West-to-east renumbering, the generator's own convention. */
function renumber(rooms: Room[]): Room[] {
  return [...rooms]
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .map((room, i) => ({ ...room, id: i + 1 }));
}

/** Doors standing inside no room are rubble, not doors. */
function keepLegalDoors(layout: DungeonLayout): DungeonLayout {
  return {
    ...layout,
    doors: layout.doors.filter((d) => insideAny(layout.rooms, d.x, d.y)),
  };
}

/**
 * A room from two dragged corners, clamped to the grid. A single square is a
 * legal room - a closet is architecture too - and overlap with an existing
 * room is allowed on purpose: the ground is the union, which is how an
 * L-shaped hall is drawn as two strokes.
 */
export function addRoom(
  layout: DungeonLayout,
  a: { x: number; y: number },
  b: { x: number; y: number },
  bounds: { width: number; height: number },
): DungeonLayout {
  const left = storeyOf(a) * STOREY;
  const x0 = Math.max(left, Math.min(a.x, b.x));
  const y0 = Math.max(0, Math.min(a.y, b.y));
  const x1 = Math.min(left + bounds.width - 1, Math.max(a.x, b.x));
  const y1 = Math.min(bounds.height - 1, Math.max(a.y, b.y));
  if (x1 < x0 || y1 < y0) return layout;
  const room: Room = { id: 0, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  return { ...layout, rooms: renumber([...layout.rooms, room]) };
}

/** Remove the room standing on this square. Doors it alone held go with it. */
export function removeRoomAt(layout: DungeonLayout, at: { x: number; y: number }): DungeonLayout {
  const keep = layout.rooms.filter(
    (r) => !(at.x >= r.x && at.x < r.x + r.w && at.y >= r.y && at.y < r.y + r.h),
  );
  if (keep.length === layout.rooms.length) return layout;
  return keepLegalDoors({ ...layout, rooms: renumber(keep) });
}

/**
 * A corridor from one square to another, as the generator's own L: out along
 * x first, then y. Doors appear where it crosses into rooms, exactly as the
 * generator places them - the threshold square, inside the room.
 */
export function addCorridorPath(
  layout: DungeonLayout,
  a: { x: number; y: number },
  b: { x: number; y: number },
): DungeonLayout {
  const corridor: Corridor = { points: [{ ...a }, { x: b.x, y: a.y }, { ...b }] };
  return {
    ...layout,
    corridors: [...layout.corridors, corridor],
    doors: dedupe([...layout.doors, ...doorsFor(layout.rooms, corridor)]),
  };
}

/** Remove every corridor that passes over this square. */
export function removeCorridorAt(
  layout: DungeonLayout,
  at: { x: number; y: number },
): DungeonLayout {
  const keep = layout.corridors.filter(
    (c) => !corridorSquares(c).some((s) => s.x === at.x && s.y === at.y),
  );
  if (keep.length === layout.corridors.length) return layout;
  return { ...layout, corridors: keep };
}

/**
 * The door tool's whole state machine: none → door → locked → none.
 *
 * §81 turned this from a toggle into a cycle, which is why it changed name.
 * A three-state control on one square beats a second tool that can only be
 * used where the first one has already been: locking a door is a property of
 * *that door*, and the click that made it is the click to say so.
 *
 * Refused outside a room - a door needs a wall.
 */
export function cycleDoor(layout: DungeonLayout, at: { x: number; y: number }): DungeonLayout {
  const standing = layout.doors.find((d) => d.x === at.x && d.y === at.y);
  if (!standing) {
    if (!insideAny(layout.rooms, at.x, at.y)) return layout;
    return { ...layout, doors: [...layout.doors, { x: at.x, y: at.y }] };
  }
  if (!standing.locked) {
    return {
      ...layout,
      doors: layout.doors.map((d) => (d === standing ? { ...d, locked: true } : d)),
    };
  }
  return { ...layout, doors: layout.doors.filter((d) => d !== standing) };
}

/**
 * A stored layout, believed only as far as it verifies - the start-up
 * discipline every store hydrator follows. Null for anything malformed.
 */
export function hydrateLayout(raw: unknown): DungeonLayout | null {
  if (!raw || typeof raw !== 'object') return null;
  const layout = raw as Partial<DungeonLayout>;
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const point = (p: unknown): p is { x: number; y: number } =>
    !!p && typeof p === 'object' && num((p as { x: unknown }).x) && num((p as { y: unknown }).y);
  if (!Array.isArray(layout.rooms) || !Array.isArray(layout.corridors) || !Array.isArray(layout.doors)) {
    return null;
  }
  const flag = (v: unknown): true | undefined => (v === true ? true : undefined);
  const rooms = layout.rooms
    .filter(
      (r): r is Room => point(r) && num((r as Room).w) && num((r as Room).h) && num((r as Room).id),
    )
    // §81: the furniture flags survive a reload, and only as themselves - a
    // truthy string in stored JSON is not a hidden room.
    .map((r) => ({ ...r, hidden: flag(r.hidden) }));
  const corridors = layout.corridors.filter(
    (c): c is Corridor =>
      !!c &&
      typeof c === 'object' &&
      Array.isArray((c as Corridor).points) &&
      (c as Corridor).points.length === 3 &&
      (c as Corridor).points.every(point),
  );
  const doors = layout.doors
    .filter(point)
    .map((d) => ({ x: d.x, y: d.y, locked: flag((d as Door).locked) }));
  const traps = (Array.isArray(layout.traps) ? layout.traps : []).filter(point).map((t) => ({
    x: t.x,
    y: t.y,
    note: typeof (t as Trap).note === 'string' ? (t as Trap).note : undefined,
  }));
  const storeys = Math.min(MAX_STOREYS, Math.floor(num(layout.storeys) ? layout.storeys : 1));
  const edges = hydrateEdges(layout);
  if (storeys < 2) return { rooms, corridors, doors, traps, ...edges };
  const flights = (Array.isArray(layout.flights) ? layout.flights : [])
    .filter(point)
    .map(({ x, y }) => ({ x, y }));
  return { rooms, corridors, doors, traps, storeys, flights, ...edges };
}
