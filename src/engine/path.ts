import type { Square } from '../encounter';
import type { SightContext } from './sight';
import { openBetween, shutSides } from './edges';
import { DIFFICULT, SHUT, STAIRS, SWIM, fieldOf, indexIn, openStep } from './field';
import { stairsFrom } from './storeys';
import { keyOf, squareOf } from '../terrain';
import { SQUARE_FEET, squareCost } from './movement';
import type { Mover } from './movement';

/**
 * Where you can actually get to, and what it costs to get there.
 *
 * The first reach wash was a Chebyshev radius with blocked *destinations*
 * removed - which showed a square on the far side of a wall as five feet away,
 * because the wall was only in the way, not underfoot. People cannot go
 * through walls (typically). This walks the grid for real.
 *
 * Dijkstra rather than plain breadth-first because squares do not all cost
 * the same: ordinary ground costs five feet to enter, difficult ground -
 * water, rubble, the space under a tree - costs ten, which is the ordinary
 * rule this app previously only *showed*. A diagonal costs five like every
 * other step, the same one rule every distance in this app runs on.
 *
 * Corners are not cut: a diagonal step is allowed only when at least one of
 * its two orthogonal shoulders is passable. Squeezing between two pillars
 * that touch only at a corner is the classic grid argument, and the grid
 * settles it the way every tabletop engine does.
 */

/**
 * What the map's *effects* overlay onto squares - the zones' contribution,
 * precomputed to key sets by the caller so the engine stays ignorant of what
 * a zone is. `blocked` is a wall of force: nobody enters. `difficult` is a
 * web: double cost. `avoid` is a hazard the walk should route around when it
 * can - passed by excluding those squares in a second, "safe" walk, so the
 * caller can prefer the unburned route and fall back to the short one.
 */
export interface WalkOverlays {
  blocked?: Set<string>;
  difficult?: Set<string>;
  slowed?: Set<string>;
  avoid?: Set<string>;
}

/**
 * Who is walking, for the surcharges that depend on them.
 *
 * §65. Everything above this is a fact about the ground; this is the half that
 * is a fact about the creature, and the two have to meet somewhere for a
 * swim speed to be worth anything. Absent means "an ordinary walker with no
 * special speeds", which is what every caller passed implicitly before.
 */
export interface Walker extends Mover {
  /** Prone, so every foot of this is a crawl. */
  prone?: boolean;
}

/** One more fact about a square, beside the ones `field.ts` keeps: a zone slows this walker in it. */
const SLOWED = 16;

const STEPS = [
  { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
  { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 },
];

export interface Walk {
  /** Cheapest cost in feet to each reachable square. The origin is not here. */
  cost: Map<string, number>;
  /** Each square's predecessor on its cheapest route, for drawing the route. */
  prev: Map<string, string>;
}

/**
 * The full walk from a square, or from several at once: every square reachable
 * within `feet`, its cheapest cost, and the step it was reached by - which is
 * what lets a ruler bend around the wall instead of pretending to pass through
 * it.
 *
 * ## Several sources
 *
 * Pass an array and every one of them starts at zero, so each square ends up
 * holding its distance to the *nearest* of them. One sweep, not one per
 * source. That is what answers "how far is this square from the party", which
 * is a question a monster deciding where to walk has to ask about every square
 * it could stand on - and answering it with a crow-flies distance is the exact
 * mistake this module exists to stop. A goblin at the west wall of its room is
 * no nearer the party in a straight line wherever it steps; the door is still
 * the way out, and only a walk knows that.
 */
export function walkMap(
  ctx: SightContext,
  from: Square | Square[],
  feet: number,
  overlays?: WalkOverlays,
  walker?: Walker,
): Walk {
  const sources = Array.isArray(from) ? from : [from];
  const { dungeon } = ctx;
  const field = fieldOf(ctx);
  const { width, height, ground, keys } = field;

  // What is underfoot, with the zones laid over it.
  let foot = field.foot;
  const lay = (squares: Set<string> | undefined, bit: number) => {
    if (!squares?.size) return;
    if (foot === field.foot) foot = foot.slice();
    for (const key of squares) {
      const i = indexIn(dungeon, squareOf(key));
      if (i >= 0) foot[i] |= bit;
    }
  };
  lay(overlays?.blocked, SHUT);
  lay(overlays?.avoid, SHUT);
  lay(overlays?.difficult, DIFFICULT);
  lay(overlays?.slowed, SLOWED);
  const mayPass = (i: number) => !(foot[i] & SHUT);

  /*
    What it costs to enter a square, by its bits and whether it is a climb.
    The three surcharges the SRD prices - difficult ground, climbing or
    swimming, and crawling - are priced by `engine/movement.ts`, so the map and
    the character sheet agree on what a cliff costs. Asked once for each kind
    of step there is.
  */
  const prices = Array.from({ length: 64 }, (_, n) => {
    const conditions = {
      difficult: !!(n & DIFFICULT),
      swimming: !!(n & SWIM),
      climbing: !!(n & 32),
      crawling: !!walker?.prone,
    };
    return squareCost(conditions, walker ?? {}) * (n & SLOWED ? 2 : 1);
  });
  /*
    Going up is climbing. Elevation has been on the map since §26.2 and cost
    nothing to gain until §65, so a ledge three steps up was as cheap to reach
    as the floor beside it. Only *up*: coming down a ledge is a drop, and the
    rules charge nothing for gravity.
  */
  // §175: unless there are stairs, at either end of the step.
  const priceOf = (next: number, height: number, onStairs: number) =>
    prices[foot[next] | (!onStairs && !(foot[next] & STAIRS) && ground[next] > height ? 32 : 0)];

  const best = new Float64Array(keys.length).fill(Infinity);
  // Where each was reached from: a square, or a source counted down from -1.
  const back = new Int32Array(keys.length);
  /** The squares reached, in the order they first were. Ties between them are settled by it. */
  const reached: number[] = [];

  /*
    §225: a queue for each cost rather than one list kept sorted. Every price
    is a multiple of five feet, so there are only so many, and within one cost
    squares still come out in the order they went in.
  */
  const queues: number[][] = [];
  const enter = (next: number, total: number, from: number) => {
    if (total > feet || total >= best[next]) return;
    if (best[next] === Infinity) reached.push(next);
    best[next] = total;
    back[next] = from;
    (queues[total / SQUARE_FEET] ??= []).push(next);
  };

  const flights = new Map<number, number[]>();
  for (const end of (dungeon.flights ?? []).flatMap((f) => [f, ...stairsFrom([f], f)])) {
    const to = stairsFrom(dungeon.flights, end).map((at) => indexIn(dungeon, at));
    flights.set(indexIn(dungeon, end), to.filter((i) => i >= 0));
  }

  const starts = sources.map((at) => indexIn(dungeon, at));
  for (const start of starts) if (start >= 0) best[start] = 0;
  const leave = (i: number, cost: number) => {
    // §178: up or down the stairs to the next storey is one step, and stairs
    // are not a climb.
    for (const next of flights.get(i) ?? []) if (mayPass(next)) enter(next, cost + prices[foot[next]], i);

    const x = i % width;
    const y = ((i - x) / width) % height;
    for (const step of STEPS) {
      if (x + step.x < 0 || x + step.x >= width || y + step.y < 0 || y + step.y >= height) continue;
      const next = i + step.y * width + step.x;
      if (!mayPass(next)) continue;
      const total = cost + priceOf(next, ground[i], foot[i] & STAIRS);
      if (total > feet || total >= best[next]) continue;
      // No corner cutting: a diagonal needs a passable shoulder.
      // §219: and no wall between the squares, on the way past that shoulder.
      if (openStep(field, i, step.x, step.y, mayPass)) enter(next, total, i);
    }
  };

  sources.forEach((at, n) => {
    if (starts[n] >= 0) return leave(starts[n], 0);
    // Somebody left standing past the edge when the map was cut down can step back on.
    for (const step of STEPS) {
      const to = { x: at.x + step.x, y: at.y + step.y };
      const next = indexIn(dungeon, to);
      const open = (by: Square) => indexIn(dungeon, by) >= 0 && mayPass(indexIn(dungeon, by));
      if (next < 0 || !mayPass(next) || !openBetween(shutSides(dungeon), at, to, open)) continue;
      enter(next, priceOf(next, 0, 0), -1 - n);
    }
  });
  for (let n = 1; n < queues.length; n++) {
    // The queue can grow while it is being read, never one before it.
    for (const i of queues[n] ?? []) if (best[i] === n * SQUARE_FEET) leave(i, best[i]);
  }

  const cost = new Map<string, number>();
  const prev = new Map<string, string>();
  for (const i of reached) {
    cost.set(keys[i], best[i]);
    prev.set(keys[i], back[i] < 0 ? keyOf(sources[-1 - back[i]]) : keys[back[i]]);
  }
  return { cost, prev };
}

/**
 * §258: whether somebody could be moved one step, from a square to one it
 * touches. The same law the walk above keeps: nothing that stops feet, no wall
 * between, and a diagonal wants a passable shoulder. For a shove, which goes
 * somewhere without anybody walking there.
 */
export function mayStep(ctx: SightContext, from: Square, to: Square, blocked?: ReadonlySet<string>): boolean {
  const { foot } = fieldOf(ctx);
  const mayPass = (at: Square) => {
    const i = indexIn(ctx.dungeon, at);
    return i >= 0 && !(foot[i] & SHUT) && !blocked?.has(keyOf(at));
  };
  return mayPass(to) && openBetween(shutSides(ctx.dungeon), from, to, mayPass);
}

/** The old shape, kept for the callers that only want the where and the cost. */
export function reachableFrom(
  ctx: SightContext,
  from: Square,
  feet: number,
  walker?: Walker,
): Map<string, number> {
  return walkMap(ctx, from, feet, undefined, walker).cost;
}

/**
 * The route the walk took to a square, origin first, destination last -
 * or null when the walk never got there. This is the line the ruler draws.
 */
export function routeTo(walk: Walk, from: Square, to: Square): Square[] | null {
  const target = keyOf(to);
  if (!walk.cost.has(target)) return null;
  const points: Square[] = [];
  let key: string | undefined = target;
  while (key) {
    const [x, y] = key.split(',').map(Number);
    points.unshift({ x, y });
    if (key === keyOf(from)) break;
    key = walk.prev.get(key);
  }
  return points;
}
