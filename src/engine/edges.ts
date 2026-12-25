import type { Dungeon, DungeonLayout } from './dungeon';

/**
 * §219: walls and doors that stand between two squares.
 *
 * Every wall in this app used to fill a square: rock, or painted terrain. A
 * map drawn in another tool has thin walls on the grid lines, and filling
 * squares for them would swallow a five foot corridor whole.
 *
 * A stretch starts at the corner `x, y` and runs `w` squares east or `h`
 * squares south, and the other of the two is 0. Running east it is the north
 * side of those squares, running south it is their west side.
 *
 * The map's own rim has no walls written down: nothing gets past it anyway.
 */
export interface Stretch {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A door in such a wall. Shut unless it says otherwise. */
export interface Gate extends Stretch {
  open?: boolean;
  /** §220: the players cannot open it. The DM can. */
  locked?: boolean;
}

interface At {
  x: number;
  y: number;
}

type Edged = Pick<Dungeon, 'walls' | 'gates'>;

/** One side of one square: its north, or its west. */
const north = (x: number, y: number) => `${x},${y},n`;
const west = (x: number, y: number) => `${x},${y},w`;

/** The side two squares share, when they are next to each other. */
export function sideBetween(a: At, b: At): string | null {
  if (a.x === b.x && Math.abs(a.y - b.y) === 1) return north(a.x, Math.max(a.y, b.y));
  if (a.y === b.y && Math.abs(a.x - b.x) === 1) return west(Math.max(a.x, b.x), a.y);
  return null;
}

export function sidesOf({ x, y, w, h }: Stretch): string[] {
  return w
    ? Array.from({ length: w }, (_, i) => north(x + i, y))
    : Array.from({ length: h }, (_, i) => west(x, y + i));
}

const readSide = (side: string) => {
  const [x, y, way] = side.split(',');
  return { x: Number(x), y: Number(y), level: way === 'n' };
};

/** The two squares a side lies between. */
export function squaresOfSide(side: string): [At, At] {
  const { x, y, level } = readSide(side);
  return [level ? { x, y: y - 1 } : { x: x - 1, y }, { x, y }];
}

/** Loose sides joined up into as few stretches as will hold them. */
export function stretchesOf(sides: Iterable<string>): Stretch[] {
  const all = new Set(sides);
  const out: Stretch[] = [];
  for (const side of all) {
    const { x, y, level } = readSide(side);
    if (all.has(level ? north(x - 1, y) : west(x, y - 1))) continue;
    let n = 1;
    while (all.has(level ? north(x + n, y) : west(x, y + n))) n++;
    out.push({ x, y, w: level ? n : 0, h: level ? 0 : n });
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x || a.w - b.w);
}

const NONE: ReadonlySet<string> = new Set();
const shut = new WeakMap<object, ReadonlySet<string>>();

/** Every side nothing gets through: the walls, and the doors that are shut. */
export function shutSides(dungeon: Edged): ReadonlySet<string> {
  if (!dungeon.walls?.length && !dungeon.gates?.length) return NONE;
  let mine = shut.get(dungeon);
  if (!mine) {
    mine = new Set([...(dungeon.walls ?? []), ...(dungeon.gates ?? []).filter((g) => !g.open)].flatMap(sidesOf));
    shut.set(dungeon, mine);
  }
  return mine;
}

/**
 * Whether nothing stands between two squares that touch. Past a corner there
 * are two ways round, and one of them open is enough, provided `mayPass` lets
 * the step use the square that way goes through.
 */
export function openBetween(
  sides: ReadonlySet<string>,
  a: At,
  b: At,
  mayPass: (at: At) => boolean = () => true,
): boolean {
  const clear = (from: At, to: At) => !sides.has(sideBetween(from, to)!);
  if (a.x === b.x || a.y === b.y) return clear(a, b);
  return [{ x: b.x, y: a.y }, { x: a.x, y: b.y }].some((by) => mayPass(by) && clear(a, by) && clear(by, b));
}

/**
 * The first place a straight line from the middle of one square to the middle
 * of another meets a wall: the square just past it, or null for a clear line.
 *
 * Worked out in whole numbers. A line through the exact corner of four squares
 * is common on a grid, and rounding would make it depend on the direction.
 */
export function wallOnLine(sides: ReadonlySet<string>, from: At, to: At): At | null {
  if (!sides.size) return null;
  const [dx, dy] = [Math.abs(to.x - from.x), Math.abs(to.y - from.y)];
  const [sx, sy] = [Math.sign(to.x - from.x), Math.sign(to.y - from.y)];
  let at = { x: from.x, y: from.y };
  // How far along the next side in each direction is, both times 2 * dx * dy.
  for (let [i, j] = [0, 0]; i < dx || j < dy; ) {
    const across = i < dx ? (2 * i + 1) * dy : Infinity;
    const down = j < dy ? (2 * j + 1) * dx : Infinity;
    const next = { x: at.x + (across <= down ? sx : 0), y: at.y + (down <= across ? sy : 0) };
    if (across <= down) i++;
    if (down <= across) j++;
    if (!openBetween(sides, at, next)) return next;
    at = next;
  }
  return null;
}

/** The stretches the players may be told of: with a square they know beside them. */
export function knownStretches(all: readonly Stretch[] | undefined, isKnown: (at: At) => boolean): Stretch[] {
  return stretchesOf((all ?? []).flatMap(sidesOf).filter((side) => squaresOfSide(side).some(isKnown)));
}

/** The doors beside a square. */
export const gatesBeside = (gates: readonly Gate[] | undefined, at: At): Gate[] =>
  (gates ?? []).filter((gate) =>
    sidesOf(gate).some((side) => squaresOfSide(side).some((s) => s.x === at.x && s.y === at.y)),
  );

/** One door opened, or shut again. */
export const swingGate = <T extends Edged>(layout: T, gate: Gate): T => ({
  ...layout,
  gates: layout.gates?.map((g) => (g === gate ? { ...stretch(g), ...(!g.open && { open: true }) } : g)),
});

/** §220: one door locked, which shuts it, or unlocked. */
export const lockGate = <T extends Edged>(layout: T, gate: Gate): T => ({
  ...layout,
  gates: layout.gates?.map((g) => (g === gate ? { ...stretch(g), ...(!g.locked && { locked: true }) } : g)),
});

export const sameStretch = (a: Stretch, b: Stretch): boolean =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

const stretch = ({ x, y, w, h }: Stretch): Stretch => ({ x, y, w, h });

/** Both lists, copied, and neither when it is empty: most maps have none. */
export const edgesOf = ({ walls, gates }: Edged): Edged => ({
  ...(walls?.length && { walls: walls.map(stretch) }),
  ...(gates?.length && { gates: gates.map((g) => ({ ...stretch(g), ...(g.open ? { open: true } : g.locked && { locked: true }) })) }),
});

/** A layout with some of its sides taken out, doors whole. */
function without(layout: DungeonLayout, sides: ReadonlySet<string>): DungeonLayout {
  return {
    ...layout,
    walls: stretchesOf((layout.walls ?? []).flatMap(sidesOf).filter((side) => !sides.has(side))),
    gates: (layout.gates ?? []).filter((gate) => !sidesOf(gate).some((side) => sides.has(side))),
  };
}

/**
 * The sides a drag means: over a grid line, and as far along it as the drag
 * goes. From one square to the next that is the one side between them.
 */
export function sidesDragged(a: At, b: At): string[] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const over = (from: At, to: At) => sideBetween(from, to)!;
  if (Math.abs(dy) === 1) {
    return Array.from({ length: Math.abs(dx) + 1 }, (_, i) => a.x + i * Math.sign(dx)).map((x) =>
      over({ x, y: a.y }, { x, y: b.y }),
    );
  }
  if (Math.abs(dx) !== 1) return [];
  return Array.from({ length: Math.abs(dy) + 1 }, (_, i) => a.y + i * Math.sign(dy)).map((y) =>
    over({ x: a.x, y }, { x: b.x, y }),
  );
}

/**
 * The wall tool: a stretch goes from nothing to wall to door and back to
 * nothing. What its first side is now says which.
 */
export function turnSides(layout: DungeonLayout, a: At, b: At): DungeonLayout {
  const dragged = sidesDragged(a, b);
  if (!dragged.length) return layout;
  const has = (all: Stretch[] | undefined) => (all ?? []).some((s) => sidesOf(s).includes(dragged[0]));
  const [wall, gate] = [has(layout.walls), has(layout.gates)];
  const bare = without(layout, new Set(dragged));
  if (gate) return bare;
  if (wall) return { ...bare, gates: [...bare.gates!, ...stretchesOf(dragged)] };
  return { ...bare, walls: stretchesOf([...bare.walls!.flatMap(sidesOf), ...dragged]) };
}

/** Stored stretches, believed only as far as they check out. */
export function hydrateEdges(raw: Partial<Record<'walls' | 'gates', unknown>>): Edged {
  const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
  const real = (s: unknown): s is Gate => {
    const { x, y, w, h } = (s ?? {}) as Gate;
    return [x, y, w, h].every(whole) && (w === 0) !== (h === 0) && w + h <= 64;
  };
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(real) : []);
  return edgesOf({
    walls: list(raw.walls),
    gates: list(raw.gates).map((g) => ({ ...g, open: g.open === true, locked: g.locked === true })),
  });
}
