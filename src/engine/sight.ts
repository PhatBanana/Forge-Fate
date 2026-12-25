import type { Square } from '../encounter';
import type { Dungeon } from './dungeon';
import { corridorSquares } from './dungeon';
import { shutSides, sideBetween, wallOnLine } from './edges';
import { STOREY, onMap, storeyOf } from './storeys';
import { TERRAIN_BY_KIND, keyOf } from '../terrain';
import type { ElevationMap, TerrainMap } from '../terrain';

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

export interface SightContext {
  dungeon: Dungeon;
  terrain: TerrainMap;
  elevation: ElevationMap;
}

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

/** Eyes are half a step above the ground stood on. */
const EYE = 0.5;

const groundAt = (ctx: SightContext, at: Square): number =>
  ctx.elevation[keyOf(at)] ?? 0;

const grounds = new WeakMap<Dungeon, Uint8Array>();

/**
 * §224: which squares are open by the drawing alone, worked out once for each
 * dungeon. Sight asks this of every square on every line, and going through
 * the rooms and corridors each time took seconds on the largest map.
 */
function groundOf(dungeon: Dungeon): Uint8Array {
  let mine = grounds.get(dungeon);
  if (mine) return mine;
  const { width, height, storeys = 1, rooms, corridors, flights } = dungeon;
  mine = new Uint8Array(width * height * storeys);
  // §178: a storey nothing was drawn on has nothing to be inside of.
  const drawn = new Set(rooms.map(storeyOf));
  for (let n = 0; n < storeys; n++) if (!drawn.has(n)) mine.fill(1, n * width * height, (n + 1) * width * height);
  const open = (at: Square) => {
    if (onMap(dungeon, at)) mine![indexOf(dungeon, at)] = 1;
  };
  for (const r of rooms) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) open({ x, y });
  }
  for (const c of corridors) corridorSquares(c).forEach(open);
  // §178: a landing is floor, whatever was or was not built around it.
  for (const f of flights ?? []) [f, { x: f.x + STOREY, y: f.y }].forEach(open);
  grounds.set(dungeon, mine);
  return mine;
}

const indexOf = ({ width, height }: Dungeon, at: Square): number => {
  const storey = storeyOf(at);
  return (storey * height + at.y) * width + at.x - storey * STOREY;
};

/**
 * Open ground on a generated map is room, corridor or painted floor; the rest
 * is rock. A blank grid - no rooms - is all open, because there is nothing
 * drawn to be inside of. §178: asked of each storey by itself.
 */
export function walkable(ctx: SightContext, at: Square): boolean {
  // The map's edge is the map's edge on every kind of map. Before this
  // check, a blank map was open in every direction without end - and the
  // uncapped walk the ruler runs on would explore it forever, freezing the
  // whole screen the moment a token was selected on a zero-room arena.
  if (!onMap(ctx.dungeon, at)) return false;
  return !!groundOf(ctx.dungeon)[indexOf(ctx.dungeon, at)] || ctx.terrain[keyOf(at)] === 'floor';
}

/** How high a square reaches: its ground, plus what stands on it. */
function topOf(ctx: SightContext, at: Square): number {
  if (!walkable(ctx, at)) return Infinity;
  const kind = ctx.terrain[keyOf(at)];
  if (kind === 'wall') return Infinity;
  const stands = kind && TERRAIN_BY_KIND[kind].blocksSight ? 1 : 0;
  return groundAt(ctx, at) + stands;
}

/**
 * The squares a segment crosses between two centres, endpoints excluded, each
 * with how far along the line it sits.
 *
 * Sampled rather than Bresenham'd, at four points a square: the corner cases
 * of grid walking - does a diagonal squeeze between two pillars - become
 * "does the line actually pass through the square", which is the question a
 * ruler on a battle mat answers.
 */
export function* lineSquares(from: Square, to: Square): Generator<{ at: Square; t: number }> {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) * 4;
  let last = from;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.round(from.x + (to.x - from.x) * t);
    const y = Math.round(from.y + (to.y - from.y) * t);
    // Keep the first crossing: the earliest t is where the line met the square.
    // A straight line never comes back to one it has left.
    if ((x === last.x && y === last.y) || (x === to.x && y === to.y)) continue;
    last = { x, y };
    yield { at: last, t };
  }
}

export function lineOfSight(ctx: SightContext, from: Square, to: Square): SightResult {
  // §178: a floor is in the way, and so is the ceiling of the one below.
  if (storeyOf(from) !== storeyOf(to)) return { visible: false, blockedBy: to, cover: 'none' };
  const wall = wallOnLine(shutSides(ctx.dungeon), from, to);
  if (wall) return { visible: false, blockedBy: wall, cover: 'none' };
  const eyeFrom = groundAt(ctx, from) + EYE;
  const eyeTo = groundAt(ctx, to) + EYE;

  for (const { at, t } of lineSquares(from, to)) {
    const top = topOf(ctx, at);
    if (top === Infinity) return { visible: false, blockedBy: at, cover: 'none' };
    const lineHeight = eyeFrom + (eyeTo - eyeFrom) * t;
    // Strictly above: grazing the top of a ridge passes. This is what lets an
    // archer a step up clear the mid-field rock while the same rock still
    // hides whoever is crouched directly behind it.
    if (top > lineHeight) return { visible: false, blockedBy: at, cover: 'none' };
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
  const blocking = sides.filter((side) => {
    const at = { x: to.x + side.x, y: to.y + side.y };
    if (at.x === from.x && at.y === from.y) return false;
    if (side.x * toward.x + side.y * toward.y <= 0) return false;
    // Cover has to actually rise above the target's own ground, or be a wall
    // along that side of the target's square.
    return topOf(ctx, at) > groundAt(ctx, to) || shut.has(sideBetween(to, at)!);
  }).length;
  if (blocking >= 2) return 'three-quarters';
  return blocking === 1 ? 'half' : 'none';
}
