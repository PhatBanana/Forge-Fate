import type { CallKind } from './engine/forgeDice';

/**
 * §244: whom a Reckoner has called a reckoning on, and a Harrier's quarry.
 *
 * Not in `marks` with Hex: neither is a spell, so nothing they concentrate on
 * holds it, and the higher levels hold two and three at once. It lasts until
 * the fight does or the creature drops.
 */
export interface Called {
  by: string;
  on: string;
  kind: CallKind;
  /** A quarry that is dead, which is what makes naming the next one free. */
  dropped?: true;
}

// On its own because the store reads it at start-up, and the rules it goes with load later.
export function hydrateCalled(raw: unknown): Called[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.filter((c): c is Called =>
    c && typeof c.by === 'string' && typeof c.on === 'string' &&
    (c.kind === 'reckoning' || c.kind === 'quarry') && (c.dropped === undefined || c.dropped === true));
}
