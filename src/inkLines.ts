import { onMap, storeyOf, STOREY } from './engine/storeys';
import type { Extent } from './engine/storeys';
import { FINE, MOST_POINTS, MOST_STROKES } from './ink';
import type { Stroke } from './ink';
import type { MapDrawing } from './components/mapContract';
import { activeEncounter, updateEncounter } from './storage';
import type { Roster } from './storage';
import { groundOf } from './ways';

/** §227: making lines, and the list of them. See `ink.ts` for what one is. */

export interface Point {
  x: number;
  y: number;
}

/** How many of one player's lines stay. The oldest goes for the next. */
export const MOST_EACH = 20;
/** The DM's ink, then the players'. */
export const INKS = ['#d3302f', '#2f7fe0', '#2ca24c', '#9a4fd0', '#e58a1a', '#14a3a8', '#dd4a94'];

/** How far a point lies from the straight line between two others. */
function aside(at: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / long)) : 0;
  return Math.hypot(at.x - a.x - t * dx, at.y - a.y - t * dy);
}

/** Douglas and Peucker: only the points that change the shape. */
function fewer(points: Point[], slack: number): Point[] {
  const keep = new Set([0, points.length - 1]);
  const todo: [number, number][] = [[0, points.length - 1]];
  for (let span = todo.pop(); span; span = todo.pop()) {
    const [from, to] = span;
    let far = slack;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const gap = aside(points[i], points[from], points[to]);
      if (gap > far) [far, at] = [gap, i];
    }
    if (at < 0) continue;
    keep.add(at);
    todo.push([from, at], [at, to]);
  }
  return points.filter((_, i) => keep.has(i));
}

/** What a hand drew, as a line to keep. A press that went nowhere is a dot. */
export function lineOf(points: Point[]): number[] | null {
  if (!points.length) return null;
  let slack = 0.03;
  let left = fewer(points, slack);
  while (left.length > MOST_POINTS) left = fewer(points, (slack *= 1.5));
  if (left.length === 1) left = [left[0], left[0]];
  return left.flatMap(({ x, y }) => [Math.round(x * FINE), Math.round(y * FINE)]);
}

export const pointsOf = (line: number[]): Point[] =>
  line.flatMap((x, i) => (i % 2 ? [] : [{ x: x / FINE, y: line[i + 1] / FINE }]));

/** Whether a line is on this map, and all of it on one storey. */
export function lineOnMap(line: number[], size: Extent): boolean {
  const points = pointsOf(line);
  const left = storeyOf(points[0]) * STOREY;
  return (
    onMap(size, { x: left, y: 0 }) && points.every(({ x, y }) => x >= left && x <= left + size.width && y <= size.height)
  );
}

export function addStroke(strokes: Stroke[] = [], stroke: Stroke): Stroke[] {
  if (strokes.some((s) => s.id === stroke.id)) return strokes;
  const theirs = strokes.filter((s) => s.from === stroke.from);
  const oldest = stroke.from !== null && theirs.length >= MOST_EACH ? theirs[0] : null;
  return [...strokes.filter((s) => s !== oldest), stroke].slice(-MOST_STROKES);
}

/** One line fewer, or all of somebody's. Nobody rubs out another's this way. */
export const rubOut = (strokes: Stroke[] = [], from: string | null, id?: string): Stroke[] =>
  strokes.filter((s) => s.from !== from || (id !== undefined && s.id !== id));

/** The newest line of somebody's, for a button that takes back the last. */
export const lastOf = (strokes: Stroke[] = [], from: string | null): Stroke | undefined =>
  strokes.filter((s) => s.from === from).at(-1);

/** The DM's ink is nought. A player's goes by where they are in the party. */
export const tintFor = (roster: Pick<Roster, 'entries'>, from: string | null): number =>
  from === null ? 0 : 1 + (Math.max(0, roster.entries.findIndex((e) => e.id === from)) % (INKS.length - 1));

/** Lines as the maps draw them. `hidden` are the ones no player is shown. */
export const drawnFrom = (strokes: Stroke[] = [], shown?: Stroke[]): MapDrawing[] =>
  strokes.map((s) => ({
    id: s.id,
    by: s.by,
    tint: s.tint,
    points: pointsOf(s.line),
    ...(shown && !shown.some((one) => one.id === s.id) && { hidden: true }),
  }));

/**
 * Undo leaves drawings alone. A player's doodle in the middle of a fight must
 * not be what the DM's next Undo takes back, nor vanish with a wrong hit. An
 * undo that goes back to another map gets that map's own.
 */
export function keepInk(restored: Roster, now: Roster): Roster {
  const [was, is] = [activeEncounter(restored), activeEncounter(now)];
  if (!is.drawings || restored.sceneId !== now.sceneId || groundOf(was) !== groundOf(is)) return restored;
  return updateEncounter(restored, { ...was, drawings: is.drawings });
}
