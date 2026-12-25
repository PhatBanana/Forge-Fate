import { useState } from 'react';

/**
 * §225: the last value again, while the new one says the same thing.
 *
 * Everything drawn from it is asked whether it is the same object, which is
 * the only question cheap enough to ask of a map twelve thousand squares big.
 */
export function useKept<T>(value: T, same: (was: T, now: T) => boolean): T {
  const [cell] = useState(() => ({ kept: value }));
  if (cell.kept !== value && !same(cell.kept, value)) cell.kept = value;
  return cell.kept;
}

/** Whether two pieces of plain data say the same. */
export function alike(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const [one, two] = [a as Record<string, unknown>, b as Record<string, unknown>];
  let left = Object.keys(two).length;
  for (const key in one) {
    if (!Object.hasOwn(two, key) || !alike(one[key], two[key])) return false;
    left--;
  }
  return left === 0;
}

/** A thing sent whole every time, with each part that came unchanged the
    very part it was before. */
export function useKeptParts<T extends object>(value: T): T {
  const [cell] = useState(() => ({ from: value, kept: value }));
  if (cell.from !== value) {
    const was = cell.kept as Record<string, unknown>;
    cell.from = value;
    cell.kept = Object.fromEntries(
      Object.entries(value).map(([key, part]) => [key, alike(was[key], part) ? was[key] : part]),
    ) as T;
  }
  return cell.kept;
}
