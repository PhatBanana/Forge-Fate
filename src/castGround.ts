import type { SpellArea } from './data/spellAreas';
import type { Square } from './encounter';
import { distanceBetween } from './encounter';
import { clearLine, walkable } from './engine/sight';
import type { SightContext } from './engine/sight';
import { keyOf } from './terrain';
import { ZONE_SHAPES, inZone, zoneSquares } from './zones';

/**
 * §176: the ground a casting covers, for the DM's screen and a player's.
 *
 * Both draw it before it is cast and the DM's says who is in it, so the shape,
 * where it may go and who it catches are answered here once.
 */

/** `self` when the ground starts at the caster, as a breath of fire does. */
export type CastArea = SpellArea & {
  self?: boolean;
  /** §250: one empty square to stand in, for a step through the mist. */
  empty?: true;
  /** §269: ground that is already down, and how far it may be moved at once. */
  from?: { at: Square; feet: number };
};

export interface Placed {
  at: Square;
  angle: number;
}

/** Cones and lines point somewhere. Spheres and cubes only sit. */
export const isAimed = ({ shape }: CastArea): boolean =>
  !!ZONE_SHAPES.find((s) => s.shape === shape)?.aimed;

/** Whether it is where the caster is, with nothing to choose but a direction. */
export const isRooted = (area: CastArea): boolean => !!area.self && area.shape !== 'cube';

/**
 * Where it lies, once enough has been said: null while it still wants a point
 * or a direction. Pointing a cone at its own origin points it nowhere.
 */
export function placeOf(area: CastArea, me: Square | undefined, at?: Square, toward?: Square): Placed | null {
  const from = isRooted(area) ? me : at;
  if (!from) return null;
  if (!isAimed(area)) return { at: from, angle: 0 };
  if (!toward || keyOf(toward) === keyOf(from)) return null;
  return { at: from, angle: Math.atan2(toward.y - from.y, toward.x - from.x) };
}

const zoneOf = ({ shape, feet }: CastArea, placed: Placed) => ({ id: 'cast', label: '', tint: 0, shape, feet, ...placed });

export const groundOf = (area: CastArea, placed: Placed): Square[] => zoneSquares(zoneOf(area, placed));

/** In range, with a clear path to it. A cube out of the caster's own hands has
    to touch them instead. */
export function mayPlace(sight: SightContext, area: CastArea, me: Square, range: number, at: Square): boolean {
  if (isRooted(area)) return true;
  if (area.self) return groundOf(area, { at, angle: 0 }).some((s) => distanceBetween(me, s) <= 5);
  if (area.empty && !walkable(sight, at)) return false;
  if (area.from && distanceBetween(area.from.at, at) > area.from.feet) return false;
  return distanceBetween(me, at) <= range && clearLine(sight, me, at);
}

/**
 * Who is standing in it. A shape that starts at the caster leaves them out,
 * and a wall between somebody and where it starts keeps it off them - that is
 * total cover. The spells that turn corners are the DM's to add to.
 */
export function caughtIn<T extends { id: string; at?: Square }>(
  sight: SightContext,
  area: CastArea,
  placed: Placed,
  casterId: string,
  all: readonly T[],
): T[] {
  const zone = zoneOf(area, placed);
  return all.filter(
    (c) =>
      c.at &&
      inZone(zone, c.at) &&
      !((area.self || area.notYou) && c.id === casterId) &&
      clearLine(sight, placed.at, c.at),
  );
}
