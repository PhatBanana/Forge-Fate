import type { Square } from '../encounter';
import { shutSides, sideBetween, wallOnLine } from './edges';
import { cutBetween, fieldOf, indexIn, looksFrom, wallBetween } from './field';
import type { SightContext } from './field';
import { STOREY, storeyOf } from './storeys';

export type { SightContext } from './field';

/**
 * Line of sight, on the grid, with height.
 *
 * ## What blocks
 *
 * Four things, in one model:
 *
 * 1. **The dungeon itself.** On a generated map, anywhere that is not room,
 *    corridor or painted floor is solid rock - that is what the drawing means,
 *    and sight never crosses it. A blank grid is open ground.
 * 2. **Painted terrain** whose kind blocks sight: walls (infinite), pillars,
 *    rocks and trees (one step above their ground).
 * 3. **The ground itself**, where Z says so: a ridge at +1 stands between two
 *    people on the flat.
 * 4. **Walls between squares**, and shut doors in them (§219). No height: they
 *    go up to the ceiling. See `edges.ts`.
 *
 * ## The height model, stated plainly
 *
 * An approximation, chosen to behave sensibly rather than to simulate: eyes
 * are half a step above the ground stood on, the sight line runs straight
 * between the two pairs of eyes, and a square cuts it when that square's top
 * rises to meet the line above it. Strictly above - grazing passes.
 *
 * What that buys, concretely: a ridge blocks two people on the flat; an archer
 * one step up shoots *over* the rock in the middle of the field; the same rock
 * still hides somebody crouched right behind it, because there the line has
 * come down to head height. Which is the behaviour a DM would rule at the
 * table, arrived at with one linear interpolation.
 *
 * ## Cover
 *
 * When the line is clear but passes a blocking square adjacent to the target
 * on the attacker's side, that is cover as the SRD means it. **One** such
 * square is half cover (+2 AC); **two** - the target tucked into a corner,
 * blocked on both of the axes the attack is coming down - is three-quarters
 * cover (+5), which had no model at all until §42. Total cover is not a
 * degree of cover here: it is simply no line of sight, which `visible`
 * already answers.
 *
 * Reported alongside the sight rather than folded into a number, because
 * whether that pillar counts is famously a ruling and the DM is the one
 * making it.
 */

/** How much of the target is behind something. Total cover is `visible: false`. */
export type Cover = 'none' | 'half' | 'three-quarters';

/** What each degree is worth to armor class, in the SRD's own numbers. */
export const COVER_AC: Record<Cover, number> = {
  none: 0,
  half: 2,
  'three-quarters': 5,
};

export interface SightResult {
  visible: boolean;
  /** The square that cut the line, when one did. */
  blockedBy?: Square;
  /**
   * Blocking squares beside the target on the attacker's side: one is half
   * cover, two is three-quarters.
   *
   * Was a boolean until §42, which is why the name reads like one. Widened
   * rather than joined by a second field, because two fields describing one
   * fact is one of them waiting to go stale.
   */
  cover: Cover;
}

/**
 * Open ground on a generated map is room, corridor or anything painted there
 * but a wall; the rest is rock. A blank grid - no rooms - is all open, because there is nothing
 * drawn to be inside of. §178: asked of each storey by itself.
 */
export function walkable(ctx: SightContext, at: Square): boolean {
  // The map's edge is the map's edge on every kind of map. Before this
  // check, a blank map was open in every direction without end - and the
  // uncapped walk the ruler runs on would explore it forever, freezing the
  // whole screen the moment a token was selected on a zero-room arena.
  const i = indexIn(ctx.dungeon, at);
  return i >= 0 && !!fieldOf(ctx).open[i];
}

/**
 * Whether there is a clear line at all, for the callers that ask it of every
 * square and have no use for the cover.
 *
 * Sampled rather than Bresenham'd, at four points a square: the corner cases
 * of grid walking - does a diagonal squeeze between two pillars - become
 * "does the line actually pass through the square", which is the question a
 * ruler on a battle mat answers.
 */
export function clearLine(ctx: SightContext, from: Square, to: Square): boolean {
  // §178: a floor is in the way, and so is the ceiling of the one below.
  if (storeyOf(from) !== storeyOf(to)) return false;
  const a = indexIn(ctx.dungeon, from);
  const b = indexIn(ctx.dungeon, to);
  if (a < 0 || b < 0) return false;
  const field = fieldOf(ctx);
  // Somebody has already looked round from here, so the answer is written down.
  const looked = field.seen.get(a);
  if (looked) return !!looked[b % looked.length];
  return !wallBetween(field, a, to.x - from.x, to.y - from.y) && cutBetween(field, a, b) < 0;
}

/** Every square of a storey with a clear line from one of them, in map order. */
export const lookRound = (ctx: SightContext, from: Square): Uint8Array | null => {
  const i = indexIn(ctx.dungeon, from);
  return i < 0 ? null : looksFrom(fieldOf(ctx), i);
};

export function lineOfSight(ctx: SightContext, from: Square, to: Square): SightResult {
  const a = indexIn(ctx.dungeon, from);
  const b = indexIn(ctx.dungeon, to);
  if (a < 0 || b < 0 || storeyOf(from) !== storeyOf(to)) return { visible: false, blockedBy: to, cover: 'none' };
  const field = fieldOf(ctx);
  if (wallBetween(field, a, to.x - from.x, to.y - from.y)) {
    return { visible: false, blockedBy: wallOnLine(shutSides(ctx.dungeon), from, to) ?? to, cover: 'none' };
  }
  const cut = cutBetween(field, a, b);
  if (cut >= 0) {
    const { width, height } = field;
    const x = (cut % width) + storeyOf(from) * STOREY;
    return { visible: false, blockedBy: { x, y: Math.floor(cut / width) % height }, cover: 'none' };
  }
  return { visible: true, cover: coverFor(ctx, from, to) };
}

/**
 * How much of the target is behind something.
 *
 * A sight-blocking square orthogonally beside the target, on the side the
 * attack comes from. The dot product is the whole test - "on the attacker's
 * side" means the step from target to cover points the same way as the line
 * back toward the attacker.
 *
 * **Counted rather than merely spotted**, which is the §42 change. On a grid
 * there are at most two such sides - the two axes the attack comes down - so
 * one blocker is a pillar to lean out past (half, +2) and two is a corner the
 * target is tucked into, shot at diagonally with masonry on both approaches.
 * That is three-quarters cover (+5), which the SRD prices for exactly this
 * and which this app has been quietly rounding down to +2 since §12.4.
 */
function coverFor(ctx: SightContext, from: Square, to: Square): Cover {
  const toward = { x: from.x - to.x, y: from.y - to.y };
  const sides = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
  const shut = shutSides(ctx.dungeon);
  const { ground, top } = fieldOf(ctx);
  const floor = ground[indexIn(ctx.dungeon, to)];
  const blocking = sides.filter((side) => {
    const at = { x: to.x + side.x, y: to.y + side.y };
    if (at.x === from.x && at.y === from.y) return false;
    if (side.x * toward.x + side.y * toward.y <= 0) return false;
    // Cover has to actually rise above the target's own ground, or be a wall
    // along that side of the target's square.
    return (top[indexIn(ctx.dungeon, at)] ?? Infinity) > floor || shut.has(sideBetween(to, at)!);
  }).length;
  if (blocking >= 2) return 'three-quarters';
  return blocking === 1 ? 'half' : 'none';
}
