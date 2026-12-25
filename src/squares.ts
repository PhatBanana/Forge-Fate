import { onMap, storeyOf, STOREY } from './engine/storeys';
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
  const { width, height, storeys = 1 } = size;
  const most = Math.min(raw.length * 8, width * height * storeys);
  for (let i = 0; i < most; i++) {
    const byte = raw.charCodeAt(i >> 3);
    // §224: most of a giant map is unseen, eight squares at a time.
    if (!byte) i |= 7;
    else if ((byte >> (i & 7)) & 1) {
      const row = Math.floor(i / width);
      const storey = Math.floor(row / height);
      out.add(keyOf({ x: (i % width) + storey * STOREY, y: row % height }));
    }
  }
  return out;
}

/** §224: a word or a number for each square, as one square set for each value. */
export function packValues(map: Record<string, string | number>, size: Extent): Record<string, string> {
  const sets = new Map<string, string[]>();
  for (const [key, value] of Object.entries(map)) {
    const keys = sets.get(String(value));
    if (keys) keys.push(key);
    else sets.set(String(value), [key]);
  }
  return Object.fromEntries([...sets].map(([value, keys]) => [value, packSquares(keys, size)]));
}

/** More values than any map has is not a map. */
const MOST_VALUES = 64;

export function unpackValues(packed: unknown, size: Extent): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof packed !== 'object' || !packed) return out;
  for (const [value, squares] of Object.entries(packed).slice(0, MOST_VALUES)) {
    if (typeof squares === 'string') for (const key of unpackSquares(squares, size)) out[key] = value;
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
