import { describe, expect, it } from 'vitest';
import type { Square } from '../encounter';
import { TERRAIN, TERRAIN_BY_KIND, elevationAt, keyOf } from '../terrain';
import type { ElevationMap, TerrainMap } from '../terrain';
import { corridorSquares, generateDungeon } from './dungeon';
import type { Dungeon } from './dungeon';
import { openBetween, shutSides, sideBetween, wallOnLine } from './edges';
import { visibleFrom } from './fog';
import { squareCost } from './movement';
import { walkMap } from './path';
import type { Walk, WalkOverlays, Walker } from './path';
import { clearLine, lineOfSight, walkable } from './sight';
import type { SightContext, SightResult } from './sight';
import { STOREY, onMap, squaresOf, stairsFrom, storeyOf } from './storeys';

/*
  §225: sight and walking as they were before the map was read into arrays,
  one square and one text key at a time. Slow, and easy to check against the
  rules. The fast ones have to agree with these on every map, down to the order
  a walk hands its squares back in: a monster choosing between two equally good
  ones takes the first.
*/
const plain = (ctx: SightContext) => {
  const { dungeon, terrain, elevation } = ctx;
  const { rooms, corridors, flights = [] } = dungeon;
  const drawn = new Set<string>(
    [
      ...rooms.flatMap((r) => Array.from({ length: r.w * r.h }, (_, i) => ({ x: r.x + (i % r.w), y: r.y + Math.floor(i / r.w) }))),
      ...corridors.flatMap((c) => corridorSquares(c)),
      ...flights.flatMap((f) => [f, { x: f.x + STOREY, y: f.y }]),
    ].map(keyOf),
  );
  const used = new Set(rooms.map(storeyOf));
  const sides = shutSides(dungeon);
  const painted = (at: Square) => !!terrain[keyOf(at)] && terrain[keyOf(at)] !== 'wall';
  const open = (at: Square) => onMap(dungeon, at) && (!used.has(storeyOf(at)) || drawn.has(keyOf(at)) || painted(at));
  const topOf = (at: Square) => {
    const kind = terrain[keyOf(at)];
    if (!open(at) || kind === 'wall') return Infinity;
    return elevationAt(elevation, at) + (kind && TERRAIN_BY_KIND[kind].blocksSight ? 1 : 0);
  };

  const sight = (from: Square, to: Square): SightResult => {
    if (storeyOf(from) !== storeyOf(to)) return { visible: false, blockedBy: to, cover: 'none' };
    const wall = wallOnLine(sides, from, to);
    if (wall) return { visible: false, blockedBy: wall, cover: 'none' };
    const [a, b] = [elevationAt(elevation, from) + 0.5, elevationAt(elevation, to) + 0.5];
    const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) * 4;
    // Each square is asked where the line first meets it, and not again.
    let last = from;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const at = { x: Math.round(from.x + (to.x - from.x) * t), y: Math.round(from.y + (to.y - from.y) * t) };
      if (keyOf(at) === keyOf(last) || keyOf(at) === keyOf(to)) continue;
      last = at;
      if (topOf(at) > a + (b - a) * t) return { visible: false, blockedBy: at, cover: 'none' };
    }
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, y]) => {
      const at = { x: to.x + x, y: to.y + y };
      if (keyOf(at) === keyOf(from) || x * (from.x - to.x) + y * (from.y - to.y) <= 0) return false;
      return topOf(at) > elevationAt(elevation, to) || sides.has(sideBetween(to, at)!);
    });
    return { visible: true, cover: (['none', 'half', 'three-quarters'] as const)[beside.length] };
  };

  const price = (from: Square | null, at: Square, over: WalkOverlays, walker: Walker) => {
    const key = keyOf(at);
    if (!open(at) || over.blocked?.has(key) || over.avoid?.has(key)) return null;
    const kind = terrain[key];
    const info = kind && TERRAIN_BY_KIND[kind];
    if (info?.blocksMovement) return null;
    const stairs = kind === 'stairs' || (from && terrain[keyOf(from)] === 'stairs');
    const conditions = {
      difficult: info?.difficult || over.difficult?.has(key),
      swimming: info?.swim,
      crawling: walker.prone,
      climbing: !!from && !stairs && elevationAt(elevation, at) > elevationAt(elevation, from),
    };
    return squareCost(conditions, walker) * (over.slowed?.has(key) ? 2 : 1);
  };
  const walk = (sources: Square[], feet: number, over: WalkOverlays, walker: Walker): Walk => {
    const cost = new Map(sources.map((at) => [keyOf(at), 0]));
    const prev = new Map<string, string>();
    const frontier = sources.map((at) => ({ at, cost: 0 }));
    while (frontier.length) {
      frontier.sort((a, b) => a.cost - b.cost);
      const here = frontier.shift()!;
      if (here.cost > cost.get(keyOf(here.at))!) continue;
      const enter = (next: Square, more: number | null) => {
        const total = here.cost + (more ?? Infinity);
        if (more === null || total > feet || total >= (cost.get(keyOf(next)) ?? Infinity)) return;
        cost.set(keyOf(next), total);
        prev.set(keyOf(next), keyOf(here.at));
        frontier.push({ at: next, cost: total });
      };
      for (const next of stairsFrom(flights, here.at)) enter(next, price(null, next, over, walker));
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const next = { x: here.at.x + x, y: here.at.y + y };
        if (openBetween(sides, here.at, next, (at) => price(null, at, over, walker) !== null)) {
          enter(next, price(here.at, next, over, walker));
        }
      }
    }
    for (const at of sources) cost.delete(keyOf(at));
    return { cost, prev };
  };
  return { open, sight, walk };
};

/** The same numbers every run. */
const dice = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};

function someMap(seed: number) {
  const next = dice(seed);
  const below = (n: number) => Math.floor(next() * n);
  const size = { width: 13 + below(8), height: 11 + below(6) };
  const storeys = 1 + below(3);
  const dungeon: Dungeon = { ...generateDungeon(`map ${seed}`, { ...size, rooms: seed % 3 ? below(5) : 0 }), storeys };
  const anywhere = () => ({ x: below(storeys) * STOREY + below(size.width), y: below(size.height) });
  if (storeys > 1) dungeon.flights = Array.from({ length: 1 + below(3) }, () => ({ x: below(storeys - 1) * STOREY + below(size.width), y: below(size.height) }));
  if (seed % 2) {
    const stretch = () => (next() < 0.5 ? { ...anywhere(), w: 1 + below(5), h: 0 } : { ...anywhere(), w: 0, h: 1 + below(5) });
    dungeon.walls = Array.from({ length: below(9) }, stretch);
    dungeon.gates = Array.from({ length: below(4) }, () => ({ ...stretch(), ...(next() < 0.5 && { open: true }) }));
  }
  const terrain: TerrainMap = {};
  const elevation: ElevationMap = {};
  for (let i = below(80); i > 0; i--) terrain[keyOf(anywhere())] = TERRAIN[below(TERRAIN.length)].kind;
  for (let i = below(60); i > 0; i--) elevation[keyOf(anywhere())] = below(6) - 2;
  const some = () => new Set(Array.from({ length: below(12) }, () => keyOf(anywhere())));
  const ctx: SightContext = { dungeon, terrain, elevation };
  return { ctx, next, below, anywhere, some, all: [...squaresOf(dungeon)] };
}

describe('the map as arrays', () => {
  const seeds = Array.from({ length: 60 }, (_, i) => i + 1);

  it('sees what the plain rules see', () => {
    for (const seed of seeds) {
      const { ctx, all, anywhere } = someMap(seed);
      const slow = plain(ctx);
      expect(all.map((at) => walkable(ctx, at)), `open on map ${seed}`).toEqual(all.map(slow.open));
      for (let n = 0; n < 4; n++) {
        const from = anywhere();
        const wanted = all.map((to) => slow.sight(from, to));
        // Before anybody has looked round from here, and after.
        expect(all.map((to) => clearLine(ctx, from, to)), `map ${seed}`).toEqual(wanted.map((s) => s.visible));
        expect(all.map((to) => lineOfSight(ctx, from, to)), `map ${seed}`).toEqual(wanted);
        const { width, height } = ctx.dungeon;
        const seen = visibleFrom(ctx, [{ at: from }], width, height);
        const own = keyOf(from);
        expect([...seen], `map ${seed}`).toEqual([
          own,
          ...all.filter((to, i) => wanted[i].visible && keyOf(to) !== own).map(keyOf),
        ]);
        expect(all.map((to) => clearLine(ctx, from, to)), `map ${seed}`).toEqual(wanted.map((s) => s.visible));
      }
    }
  });

  it('walks where the plain rules walk, in the same order', () => {
    for (const seed of seeds) {
      const { ctx, next, below, anywhere, some } = someMap(seed);
      const slow = plain(ctx);
      for (let n = 0; n < 6; n++) {
        const sources = Array.from({ length: 1 + below(3) }, anywhere);
        // Somebody left past the edge of a map that was cut down.
        if (n === 5) sources.push({ x: ctx.dungeon.width, y: below(ctx.dungeon.height) });
        const over = { blocked: some(), avoid: some(), difficult: some(), slowed: some() };
        const walker = { prone: next() < 0.2, climbFree: next() < 0.3, swimFree: next() < 0.3 };
        const feet = [30, 60, Infinity][below(3)];
        const wanted = slow.walk(sources, feet, over, walker);
        const got = walkMap(ctx, sources, feet, over, walker);
        expect([...got.cost], `map ${seed}, walk ${n}`).toEqual([...wanted.cost]);
        expect([...got.prev], `map ${seed}, walk ${n}`).toEqual([...wanted.prev]);
      }
    }
  });
});
