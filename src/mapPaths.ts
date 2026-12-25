import type { Square } from './encounter';

/** Pixels per grid square in the flat map's own coordinates. */
export const CELL = 14;

/**
 * §225: a set of squares as one shape. Squares side by side join into one run,
 * so a painted field of a hundred and twenty-eight by ninety-six is ninety-six
 * strips and not twelve thousand boxes. For a fill with no line round it.
 */
export function regionPath(squares: Iterable<Square>): string {
  const rows = new Map<number, Set<number>>();
  for (const { x, y } of squares) {
    const row = rows.get(y);
    if (row) row.add(x);
    else rows.set(y, new Set([x]));
  }
  let d = '';
  for (const [y, row] of rows) {
    const xs = [...row].sort((a, b) => a - b);
    for (let i = 0; i < xs.length; ) {
      const from = i++;
      while (i < xs.length && xs[i] === xs[i - 1] + 1) i++;
      d += `M${xs[from] * CELL} ${y * CELL}h${(i - from) * CELL}v${CELL}h${(from - i) * CELL}z`;
    }
  }
  return d;
}

/**
 * The outline around a set of squares: every tile edge not shared with
 * another tile in the set, as one path. This is X-COM's move perimeter -
 * the wash says "roughly here", the line says "exactly this far".
 */
export function perimeterPath(cells: Square[]): string {
  const set = new Set(cells.map((c) => `${c.x},${c.y}`));
  const parts: string[] = [];
  for (const c of cells) {
    const x = c.x * CELL;
    const y = c.y * CELL;
    if (!set.has(`${c.x},${c.y - 1}`)) parts.push(`M ${x} ${y} H ${x + CELL}`);
    if (!set.has(`${c.x},${c.y + 1}`)) parts.push(`M ${x} ${y + CELL} H ${x + CELL}`);
    if (!set.has(`${c.x - 1},${c.y}`)) parts.push(`M ${x} ${y} V ${y + CELL}`);
    if (!set.has(`${c.x + 1},${c.y}`)) parts.push(`M ${x + CELL} ${y} V ${y + CELL}`);
  }
  return parts.join(' ');
}
