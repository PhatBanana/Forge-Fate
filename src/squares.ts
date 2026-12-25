import { onMap, squaresOf, storeyOf, STOREY } from './engine/storeys';
import type { Extent } from './engine/storeys';
import { keyOf } from './terrain';

/** A set of squares as one bit each. A party of five on the large map is
    five sets of three thousand, sent on every step. */
export function packSquares(keys: Iterable<string>, size: Extent): string {
  const { width, height, storeys = 1 } = size;
  const bytes = new Uint8Array(Math.ceil((width * height * storeys) / 8));
  for (const key of keys) {
    const [x, y] = key.split(',').map(Number);
    if (!onMap(size, { x, y })) continue;
    const storey = storeyOf({ x });
    const i = (storey * height + y) * width + (x - storey * STOREY);
    bytes[i >> 3] |= 1 << (i & 7);
  }
  return btoa(String.fromCharCode(...bytes));
}

export function unpackSquares(packed: string, size: Extent): Set<string> {
  const out = new Set<string>();
  let raw = '';
  try {
    raw = atob(packed);
  } catch {
    return out; // Not a set of squares; nobody sees anything by it.
  }
  let i = 0;
  for (const at of squaresOf(size)) {
    if ((raw.charCodeAt(i >> 3) >> (i & 7)) & 1) out.add(keyOf(at));
    i++;
  }
  return out;
}

/**
 * §218: each character's map with what they see now added to it. The same
 * object when nobody has seen anything new.
 *
 * `before` is what somebody starts from when no map has been kept for anyone
 * yet: a game saved before §218 has only the party's.
 */
export function mapsWith(
  mapped: Record<string, string> | undefined,
  each: ReadonlyMap<string, ReadonlySet<string>>,
  size: Extent,
  before: Iterable<string> = [],
): Record<string, string> | undefined {
  let next = mapped;
  for (const [id, seen] of each) {
    const held = mapped?.[id];
    const packed = packSquares([...(held === undefined ? (mapped ? [] : before) : unpackSquares(held, size)), ...seen], size);
    if (packed !== held) next = { ...next, [id]: packed };
  }
  return next;
}
