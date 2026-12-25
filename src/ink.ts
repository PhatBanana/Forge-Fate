/**
 * §227: what somebody drew on the map, as it is kept and sent.
 *
 * On the fight and not in the table's talk, so it is saved, each scene keeps
 * its own, and a player who joins late has it with the board. How a line is
 * made is in `inkLines.ts`; this half is read as the app starts, so it is
 * kept small.
 */

export interface Stroke {
  id: string;
  /** Whose it is, by roster id. The DM's is null. */
  from: string | null;
  by: string;
  /** Which of the inks. See `tintFor`. */
  tint: number;
  /** x, y, x, y, in sixteenths of a square. The storey is in x, as ever. */
  line: number[];
}

/** A player asking to draw a line, or to have one of theirs rubbed out: the
    one named, or all of them. */
export interface InkAsk {
  id?: string;
  line?: number[];
}

/** Parts to a square. Finer than a finger, and whole numbers on the wire. */
export const FINE = 16;
export const MOST_POINTS = 120;
export const MOST_STROKES = 60;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= 80;

const isLine = (v: unknown): v is number[] =>
  Array.isArray(v) &&
  v.length > 3 &&
  v.length <= MOST_POINTS * 2 &&
  v.length % 2 === 0 &&
  v.every((n) => Number.isInteger(n) && n >= 0 && n < 8000 * FINE);

export const isInkAsk = (v: unknown): v is InkAsk =>
  isObject(v) && (v.id === undefined || isText(v.id)) && (v.line === undefined || (isText(v.id) && isLine(v.line)));

export const readInk = (v: unknown): Stroke[] =>
  Array.isArray(v)
    ? v
        .filter(
          (s): s is Stroke =>
            isObject(s) && isText(s.id) && (s.from === null || isText(s.from)) && isText(s.by) && Number.isInteger(s.tint) && isLine(s.line),
        )
        .slice(-MOST_STROKES)
    : [];

/**
 * Whether all of a line lies on ground somebody knows, or right beside it: a
 * circle round a room goes over its walls. A line past that would tell them
 * there is something there.
 */
export function lineKnown(line: number[], known: ReadonlySet<string> | null, secret?: ReadonlySet<string>): boolean {
  for (let i = 0; i + 3 < line.length; i += 2) {
    const [ax, ay, bx, by] = line.slice(i, i + 4).map((n) => n / FINE);
    const parts = Math.ceil(Math.hypot(bx - ax, by - ay) * 2) || 1;
    for (let p = 0; p <= parts; p++) {
      const x = Math.floor(ax + ((bx - ax) * p) / parts);
      const y = Math.floor(ay + ((by - ay) * p) / parts);
      if (secret?.has(`${x},${y}`)) return false;
      if (known && ![-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => known.has(`${x + dx},${y + dy}`)))) return false;
    }
  }
  return true;
}
