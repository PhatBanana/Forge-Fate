import { memo, useMemo } from 'react';
import type { ReactNode } from 'react';
import { corridorSquares } from '../engine/dungeon';
import type { Dungeon } from '../engine/dungeon';
import type { Square } from '../encounter';
import { CELL, perimeterPath, regionPath } from '../mapPaths';
import { squareOf } from '../terrain';
import type { ElevationMap, TerrainKind, TerrainMap } from '../terrain';
import { MARKS } from '../terrainMarks';
import type { MapCoreProps } from './mapContract';

/**
 * §225: the parts of the flat map that stay put while a hand moves.
 *
 * A giant map is twelve thousand squares. Drawn as an element or two each, and
 * drawn again whenever the pointer crossed a line, that was most of what the
 * table did all evening. Two things put it right. Every kind of ground is one
 * path however many squares it covers, with its mark a pattern across it. And
 * each layer here is asked again only when what it is made of has changed, so a
 * pan touches the `viewBox` and nothing else.
 */

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

type PlanProps = Required<Pick<MapCoreProps, 'dungeon' | 'sprung' | 'ways'>> & Pick<MapCoreProps, 'art'> & { authoring: boolean };

/** Corridors, the picture, rooms, doors, traps and ways out. */
export const Plan = memo(
  function Plan({ dungeon, art, authoring, sprung, ways }: PlanProps) {
    const w = dungeon.width * CELL;
    const h = dungeon.height * CELL;
    const floor = useMemo(() => regionPath(dungeon.corridors.flatMap(corridorSquares)), [dungeon]);
    return (
      <>
        {/* Corridors under the rooms, so a room's wall draws over the join. */}
        {floor && <path className="dmap-floor" d={floor} />}

        {/* §175: the picture, over the paper and under the ink. */}
        {art && (
          <g className="dmap-art" pointerEvents="none">
            {art.map((piece) => (
              <image
                key={`${piece.x},${piece.y}`}
                href={piece.src}
                x={piece.x * CELL}
                y={piece.y * CELL}
                width={piece.w * CELL}
                height={piece.h * CELL}
                preserveAspectRatio="none"
              />
            ))}
            <rect width={w} height={h} fill="url(#dmap-grid)" />
          </g>
        )}

        {dungeon.rooms.map((room) => (
          <g key={room.id}>
            <rect
              className={`dmap-room ${room.hidden ? 'is-hidden' : ''}`}
              x={room.x * CELL}
              y={room.y * CELL}
              width={room.w * CELL}
              height={room.h * CELL}
            />
            {/* §186: a room is somewhere feet are counted, so its squares show. */}
            {!art && (
              <rect
                x={room.x * CELL}
                y={room.y * CELL}
                width={room.w * CELL}
                height={room.h * CELL}
                fill="url(#dmap-grid-floor)"
                pointerEvents="none"
              />
            )}
            {/* The number a DM says out loud, so it has to survive printing at
                whatever size the page ends up. */}
            <text
              className="dmap-number"
              x={(room.x + room.w / 2) * CELL}
              y={(room.y + room.h / 2) * CELL}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {room.id}
            </text>
          </g>
        ))}

        {dungeon.doors.map((door) => (
          <g key={`${door.x},${door.y}`}>
            <rect
              className={`dmap-door ${door.locked ? 'is-locked' : ''}`}
              x={door.x * CELL + CELL * 0.2}
              y={door.y * CELL + CELL * 0.2}
              width={CELL * 0.6}
              height={CELL * 0.6}
            />
            {/* §81: the bar across a locked door. A shape rather than only a
                colour, for the same reason the turn marker is a bar - a map
                that says "locked" in a hue alone says it to some people. */}
            {door.locked && (
              <line
                className="dmap-bar"
                x1={door.x * CELL + CELL * 0.1}
                y1={(door.y + 0.5) * CELL}
                x2={door.x * CELL + CELL * 0.9}
                y2={(door.y + 0.5) * CELL}
              />
            )}
            {door.locked && <title>Locked door</title>}
          </g>
        ))}

        {/*
          §81: traps. In the editor every one is marked, because that is where
          they are placed; at the table only the sprung ones, because a trap
          the party can see on the shared board is not a trap.
        */}
        {dungeon.traps
          .filter((trap) => authoring || sprung.includes(`${trap.x},${trap.y}`))
          .map((trap) => {
            const cx = (trap.x + 0.5) * CELL;
            const cy = (trap.y + 0.5) * CELL;
            const armed = !sprung.includes(`${trap.x},${trap.y}`);
            return (
              <g key={`t${trap.x},${trap.y}`} className={`dmap-trap ${armed ? '' : 'is-sprung'}`}>
                <circle cx={cx} cy={cy} r={CELL * 0.32} />
                <line x1={cx - CELL * 0.18} y1={cy - CELL * 0.18} x2={cx + CELL * 0.18} y2={cy + CELL * 0.18} />
                <line x1={cx + CELL * 0.18} y1={cy - CELL * 0.18} x2={cx - CELL * 0.18} y2={cy + CELL * 0.18} />
                <title>
                  {armed ? 'Trap' : 'Sprung trap'}
                  {trap.note ? ` — ${trap.note}` : ''}
                </title>
              </g>
            );
          })}

        {/* §190: a frame on the floor with an arrow out of it. The shape says
            it, not the colour, and the DM's says where to. */}
        {ways.map(({ at, label }) => (
          <g
            key={`w${at.x},${at.y}`}
            className="dmap-way"
            transform={`translate(${at.x * CELL} ${at.y * CELL}) scale(${CELL})`}
          >
            <rect x={0.08} y={0.08} width={0.84} height={0.84} rx={0.12} />
            <path d="M.26 .5H.7M.52 .3 .72 .5 .52 .7" />
            <title>{label ? `Way to ${label}` : 'A way out'}</title>
          </g>
        ))}
      </>
    );
  },
  // The table writes these two lists out afresh every time it draws.
  (a, b) =>
    a.dungeon === b.dungeon &&
    a.art === b.art &&
    a.authoring === b.authoring &&
    sameList(a.sprung, b.sprung) &&
    sameList(a.ways.map(wayName), b.ways.map(wayName)),
);
const wayName = ({ at, label }: { at: Square; label?: string }) => `${at.x},${at.y} ${label ?? ''}`;

/** The squares of a map of squares, sorted by what is on them. */
function byValue<T>(map: Record<string, T>): [T, Square[]][] {
  const out = new Map<T, Square[]>();
  for (const key in map) {
    const all = out.get(map[key]);
    if (all) all.push(squareOf(key));
    else out.set(map[key], [squareOf(key)]);
  }
  return [...out];
}

/** One square of something, laid like tiles from the map's corner. */
function Tile({ id, children }: { id: string; children: ReactNode }) {
  return (
    <pattern id={id} width={CELL} height={CELL} patternUnits="userSpaceOnUse">
      {children}
    </pattern>
  );
}

/**
 * Height is a wash on the square, darker the deeper and lighter the higher,
 * with the level written in the corner. A wash alone cannot say whether +2 is
 * higher than +1 without a legend nobody will read.
 */
export const Heights = memo(function Heights({ elevation, id }: { elevation: ElevationMap; id: string }) {
  const levels = useMemo(() => byValue(elevation), [elevation]);
  return levels.map(([level, squares]) => {
    const d = regionPath(squares);
    const tile = `dmap-z${level}-${id}`;
    return (
      <g key={level} data-squares={squares.length}>
        <Tile id={tile}>
          <text x={1.5} y={5} className="dmap-z-label">
            {level > 0 ? `+${level}` : level}
          </text>
        </Tile>
        <path
          className={level > 0 ? 'dmap-z-up' : 'dmap-z-down'}
          d={d}
          opacity={Math.min(0.55, 0.18 + Math.abs(level) * 0.12)}
        />
        <path d={d} fill={`url(#${tile})`} />
      </g>
    );
  });
});

/**
 * One square's worth of terrain, drawn in the map's ink.
 *
 * Glyphs rather than icons: a pillar is a filled circle, a tree a canopy ring,
 * rubble a scatter of dots - the marks a DM makes on graph paper, which is the
 * register the whole map draws in.
 */
function glyph(kind: TerrainKind) {
  const c = CELL / 2;
  switch (kind) {
    case 'water':
      return <path className="dmap-t-wave" d={`M 2 ${c} q 2.5 -2.5 5 0 t 5 0`} fill="none" />;
    case 'pillar':
      return <circle className="dmap-t-pillar" cx={c} cy={c} r={CELL * 0.3} />;
    case 'rock':
      return (
        <polygon className="dmap-t-rock" points={`${c - 4},${c + 3} ${c - 1},${c - 4} ${c + 3},${c - 2} ${c + 4},${c + 3}`} />
      );
    case 'tree':
      return (
        <>
          <circle className="dmap-t-tree" cx={c} cy={c} r={CELL * 0.38} />
          <circle className="dmap-t-trunk" cx={c} cy={c} r={1.4} />
        </>
      );
    case 'rubble':
      return (
        <g className="dmap-t-rubble">
          <circle cx={c - 3} cy={c + 2} r={1.2} />
          <circle cx={c + 1} cy={c - 2} r={1.5} />
          <circle cx={c + 3} cy={c + 3} r={1} />
        </g>
      );
    default: {
      // §175: the building kit, one path a kind.
      const mark = MARKS[kind];
      return (
        mark && (
          <path
            className={mark.floor ? 'dmap-t-ground' : 'dmap-t-thing'}
            transform={`translate(${c} ${c})`}
            d={mark.d}
            fill={mark.fill}
            fillRule="evenodd"
          />
        )
      );
    }
  }
}

/** Kinds with a colour of their own under the mark, edge to edge. */
const SOLID: Partial<Record<TerrainKind, string>> = { wall: 'dmap-t-wall', floor: 'dmap-t-floor', water: 'dmap-t-water' };

/** Painted terrain, over the rooms and under the tokens: a pillar stands on
    the floor and somebody can stand on the map in front of it. Each kind
    carries a `<title>`, so hovering says what the mark means. */
export const Terrain = memo(function Terrain({ terrain, id }: { terrain: TerrainMap; id: string }) {
  const kinds = useMemo(() => byValue(terrain), [terrain]);
  return kinds.map(([kind, squares]) => {
    const d = regionPath(squares);
    const mark = glyph(kind);
    const tile = `dmap-t-${kind}-${id}`;
    return (
      <g key={kind} className="dmap-terrain" data-kind={kind} data-squares={squares.length}>
        <title>{kind[0].toUpperCase() + kind.slice(1)}</title>
        {SOLID[kind] && <path className={SOLID[kind]} d={d} />}
        {/* §150: hatched over its fill. The fill is the theme's and the hatch
            is the ink's, and hatched masonry is how a plan drawing has said
            "this is built, and you cannot walk through it" since long before
            this app. */}
        {kind === 'wall' && <path className="dmap-t-hatch" d={d} fill={`url(#dmap-hatch-${id})`} />}
        {mark && (
          <>
            <Tile id={tile}>{mark}</Tile>
            <path d={d} fill={`url(#${tile})`} />
          </>
        )}
      </g>
    );
  });
});

/** §219: walls and doors on the lines between squares. */
export const Edges = memo(function Edges({ dungeon }: { dungeon: Dungeon }) {
  return (
    <>
      {dungeon.walls?.map(({ x, y, w: east, h: south }) => (
        <line
          key={`e${x},${y},${east}`}
          className="dmap-edge"
          x1={x * CELL}
          y1={y * CELL}
          x2={(x + east) * CELL}
          y2={(y + south) * CELL}
        />
      ))}
      {dungeon.gates?.map(({ x, y, w: east, h: south, open, locked }) => (
        // Lying along x, then turned to stand along y. An open one swings out.
        <g
          key={`g${x},${y},${east}`}
          className={`dmap-gate ${open ? 'is-open' : locked ? 'is-locked' : ''}`}
          transform={`translate(${x * CELL} ${y * CELL})${south ? ' rotate(90)' : ''}`}
        >
          <rect x={0} y={-1.6} width={(east + south) * CELL} height={3.2} transform={open ? 'rotate(-75)' : undefined} />
          <title>{open ? 'Open door' : locked ? 'Locked door' : 'Shut door'}</title>
        </g>
      ))}
    </>
  );
});

/** Squares a walk gets to, and a line round each tier of them. The wash says
    roughly, the line exactly. */
export const Reach = memo(function Reach({ reach }: { reach: { at: Square; dash?: boolean }[] }) {
  return (
    <>
      {reach.map(({ at, dash }) => (
        <rect
          key={`r${at.x},${at.y}`}
          className={`dmap-reach ${dash ? 'is-dash' : ''}`}
          /* Named, so a probe can ask where this square was drawn and click
             exactly there - the check that catches a camera the hit test does
             not share. */
          data-at={`${at.x},${at.y}`}
          x={at.x * CELL}
          y={at.y * CELL}
          width={CELL}
          height={CELL}
        >
          <title>{dash ? 'Reachable with a Dash' : 'Reachable this turn'}</title>
        </rect>
      ))}

      {/* The perimeters: one line around what plain movement covers, one
          around what a Dash adds. The wash says roughly, the line exactly. */}
      {reach.length > 0 && (
        <>
          <path
            className="dmap-reach-edge is-dash"
            d={perimeterPath(reach.map((r) => r.at))}
            fill="none"
          />
          <path
            className="dmap-reach-edge"
            d={perimeterPath(reach.filter((r) => !r.dash).map((r) => r.at))}
            fill="none"
          />
        </>
      )}
    </>
  );
});

/** §40: what is not bright, a wash for each kind of dark. */
export const Gloom = memo(function Gloom({ gloom }: { gloom: NonNullable<MapCoreProps['gloom']> }) {
  const levels = useMemo(() => byValue(gloom), [gloom]);
  return (
    <g className="dmap-gloom-layer" pointerEvents="none">
      {levels.map(([level, squares]) => (
        <path key={level} className={`dmap-gloom is-${level}`} d={regionPath(squares)} data-squares={squares.length} />
      ))}
    </g>
  );
});

type FogProps = { wide: number; high: number; visible: ReadonlySet<string>; explored: ReadonlySet<string> };

/** Never seen, and seen before. What is in sight is left clear. */
export const Fog = memo(function Fog({ wide, high, visible, explored }: FogProps) {
  const parts = useMemo(() => {
    const [never, before]: Square[][] = [[], []];
    for (let y = 0; y < high; y++) {
      for (let x = 0; x < wide; x++) {
        const key = `${x},${y}`;
        if (!visible.has(key)) (explored.has(key) ? before : never).push({ x, y });
      }
    }
    return [
      { name: 'dmap-fog', squares: never },
      { name: 'dmap-fog is-known', squares: before },
    ].filter(({ squares }) => squares.length);
  }, [wide, high, visible, explored]);
  return (
    <g className="dmap-fog-layer" pointerEvents="none">
      {parts.map(({ name, squares }) => (
        <path key={name} className={name} d={regionPath(squares)} data-squares={squares.length} />
      ))}
    </g>
  );
});
