import type { Square } from './encounter';
import type { Dungeon } from './engine/dungeon';
import { STOREY, onto, stairsFrom, storeyOf } from './engine/storeys';
import { floorOf } from './mapArt';
import { keyOf } from './terrain';
import type { ElevationMap, TerrainMap } from './terrain';
import type { Token } from './components/DungeonMap';
import type { MapCoreProps } from './components/mapContract';

/**
 * §178: one storey of a map, as a map.
 *
 * The plan and the 3D board each draw one grid that starts
 * at nought, and none of them has heard of storeys. This hands them the one
 * being looked at, slid back to nought, and slides every square they answer
 * with out again.
 *
 * The pieces are remembered by what they were cut from. The 3D board rebuilds
 * itself when its ground is a new object, and a mouse moving is not new ground.
 */
const cuts = new WeakMap<object, Map<string, unknown>>();
function kept<T>(from: object, name: string, make: () => T): T {
  let mine = cuts.get(from);
  if (!mine) cuts.set(from, (mine = new Map()));
  if (!mine.has(name)) mine.set(name, make());
  return mine.get(name) as T;
}

const keyed = <T>(map: Record<string, T>, storey: number): Record<string, T> => {
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(map)) {
    const local = localKey(key, storey);
    if (local) out[local] = value;
  }
  return out;
};

const localKey = (key: string, storey: number): string | null => {
  const cut = key.indexOf(',');
  const x = Number(key.slice(0, cut)) - storey * STOREY;
  return x >= 0 && x < STOREY ? `${x}${key.slice(cut)}` : null;
};

/** The squares of one storey out of a set of keys, counted from its corner. */
export const keysOn = (keys: ReadonlySet<string>, storey: number): Set<string> =>
  kept(keys, `${storey}`, () => {
    const out = new Set<string>();
    for (const key of keys) {
      const local = localKey(key, storey);
      if (local) out.add(local);
    }
    return out;
  });

/** One storey of the architecture. */
export const dungeonOn = (dungeon: Dungeon, storey: number): Dungeon =>
  kept(dungeon, `${storey}`, () => {
    const here = <T extends Square>(all: T[]): T[] =>
      all.filter((at) => storeyOf(at) === storey).map((at) => onto(at, 0));
    return {
      ...dungeon,
      storeys: undefined,
      flights: undefined,
      rooms: here(dungeon.rooms),
      doors: here(dungeon.doors),
      traps: here(dungeon.traps),
      ...(dungeon.walls && { walls: here(dungeon.walls) }),
      ...(dungeon.gates && { gates: here(dungeon.gates) }),
      corridors: dungeon.corridors
        .filter((c) => storeyOf(c.points[0]) === storey)
        .map((c) => ({ points: c.points.map((p) => onto(p, 0)) }) as typeof c),
    };
  });

const NOTHING: TerrainMap = {};
const FLAT: ElevationMap = {};

export function onStorey(props: MapCoreProps, storey: number): MapCoreProps {
  const { dungeon } = props;
  if ((dungeon.storeys ?? 1) < 2) return props;
  const is = (at: Square) => storeyOf(at) === storey;
  const one = (at: Square | null | undefined) => (at && is(at) ? onto(at, 0) : null);
  const here = (all: Square[]) => all.filter(is).map((at) => onto(at, 0));
  const pairs = <T extends { from: Square; to: Square }>(all: T[] | undefined) =>
    all?.filter((l) => is(l.from) && is(l.to)).map((l) => ({ ...l, from: onto(l.from, 0), to: onto(l.to, 0) }));
  const out = (at: Square) => onto(at, storey);
  const { terrain = NOTHING, elevation = FLAT } = props;
  const flights = dungeon.flights ?? [];

  const token = (t: Token): Token =>
    kept(t, `${storey}`, () => {
      const { walk, lunge, ...rest } = t;
      const route = walk ? here(walk.route) : [];
      return {
        ...rest,
        at: onto(t.at, 0),
        // Somebody arriving by the stairs is seen from the landing on.
        ...(walk && route.length > 1 && { walk: { ...walk, route } }),
        ...(lunge && is(lunge.toward) && { lunge: { ...lunge, toward: onto(lunge.toward, 0) } }),
      };
    });

  return {
    ...props,
    dungeon: dungeonOn(dungeon, storey),
    // The stairs are drawn as painted stairs are, by both views.
    terrain: kept(terrain, `${storey}/${flights.map(keyOf).join(' ')}`, () => {
      const cut = keyed(terrain, storey);
      for (const f of flights) {
        for (const end of [f, ...stairsFrom(flights, f)]) if (is(end)) cut[keyOf(onto(end, 0))] = 'stairs';
      }
      return cut;
    }),
    elevation: kept(elevation, `${storey}`, () => keyed(elevation, storey)),
    gloom: props.gloom && kept(props.gloom, `${storey}`, () => keyed(props.gloom!, storey)),
    art: props.art && kept(props.art, `${storey}`, () => {
      const pieces = props.art!.filter((p) => floorOf(p) === storey);
      return pieces.length ? pieces.map((p) => ({ ...p, x: p.x - storey * STOREY })) : undefined;
    }),
    sprung: props.sprung && kept(props.sprung, `${storey}`, () =>
      props.sprung!.map((key) => localKey(key, storey)).filter((key) => key !== null)),
    ways: props.ways && kept(props.ways, `${storey}`, () =>
      props.ways!.filter((way) => is(way.at)).map((way) => ({ ...way, at: onto(way.at, 0) }))),
    tokens: props.tokens?.filter((t) => is(t.at)).map(token),
    sight: pairs(props.sight),
    intents: pairs(props.intents),
    zones: props.zones?.flatMap((zone) => {
      const squares = here(zone.squares);
      return squares.length ? [{ ...zone, squares, origin: one(zone.origin) ?? squares[0] }] : [];
    }),
    reach: props.reach && kept(props.reach, `${storey}`, () =>
      props.reach!.filter((r) => is(r.at)).map((r) => ({ ...r, at: onto(r.at, 0) }))),
    cursor: one(props.cursor),
    noteAt: one(props.noteAt),
    ruler: props.ruler && { points: here(props.ruler.points) },
    arc: props.arc ? (pairs([props.arc])![0] ?? null) : props.arc,
    fog: props.fog && kept(props.fog, `${storey}`, () => ({
      visible: keysOn(props.fog!.visible, storey),
      explored: keysOn(props.fog!.explored, storey),
    })),
    pings: props.pings?.filter((p) => is(p.at)).map((p) => ({ ...p, at: onto(p.at, 0) })),
    drawings: props.drawings && kept(props.drawings, `${storey}`, () =>
      props.drawings!
        .filter((d) => is(d.points[0]))
        .map((d) => ({ ...d, points: d.points.map((p) => ({ ...p, x: p.x - storey * STOREY })) }))),
    focus: one(props.focus),
    onMove: props.onMove && ((id, to) => props.onMove!(id, out(to))),
    onPaint: props.onPaint && ((at) => props.onPaint!(out(at))),
    onHover: props.onHover && ((at) => props.onHover!(at && out(at))),
    onPoint: props.onPoint && ((at) => props.onPoint!(out(at))),
    pen: props.pen && {
      ...props.pen,
      draw: (points) => props.pen!.draw(points.map((p) => ({ ...p, x: p.x + storey * STOREY }))),
    },
  };
}
