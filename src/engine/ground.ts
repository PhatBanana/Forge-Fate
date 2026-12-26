import type { Square } from '../encounter';
import { corridorSquares } from './dungeon';
import type { Dungeon } from './dungeon';
import { squareOf } from '../terrain';
import type { TerrainMap } from '../terrain';

/**
 * Which cells are ground at all. The same rule the top-down map draws by:
 * rooms, corridors and whatever is painted on a generated map; every square on a
 * blank one. Painted terrain is ground too - a wall stands somewhere.
 *
 * §148: `known` is the fog's explored set, and passing it is what makes an
 * unexplored room *absent* rather than merely dimmed. A wash cannot hide
 * anything on a board with height - a wall stands up over whatever is painted
 * on the floor beside it - so the only honest fix is that the geometry is
 * never built.
 *
 * Omitted means "draw the whole map": the editor, the printed page, and
 * every table not running fog.
 */
export function groundCells(
  dungeon: Dungeon,
  terrain: TerrainMap,
  known?: ReadonlySet<string>,
): Square[] {
  const cells = new Map<string, Square>();
  if (dungeon.rooms.length === 0) {
    for (let y = 0; y < dungeon.height; y++) {
      for (let x = 0; x < dungeon.width; x++) cells.set(`${x},${y}`, { x, y });
    }
  } else {
    for (const room of dungeon.rooms) {
      for (let y = room.y; y < room.y + room.h; y++) {
        for (let x = room.x; x < room.x + room.w; x++) cells.set(`${x},${y}`, { x, y });
      }
    }
    for (const corridor of dungeon.corridors) {
      for (const s of corridorSquares(corridor)) cells.set(`${s.x},${s.y}`, s);
    }
    for (const key of Object.keys(terrain)) {
      const s = squareOf(key);
      if (s.x >= 0 && s.y >= 0 && s.x < dungeon.width && s.y < dungeon.height) {
        cells.set(key, s);
      }
    }
  }
  if (known) {
    for (const key of [...cells.keys()]) if (!known.has(key)) cells.delete(key);
  }
  return [...cells.values()];
}
