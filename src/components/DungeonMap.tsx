import { useId, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { Square } from '../encounter';
import { toUserSpace, viewBoxAttr } from '../engine/letterbox';
import type { ViewBox } from '../engine/letterbox';
import { closest } from '../engine/camera';
import type { Frame } from '../engine/camera';
import type { MapCoreProps, TopDownExtraProps } from './mapContract';
import { useMapCamera } from './useMapCamera';
import { PingMarks } from './PingMarks';
import { usePointCapture } from './usePointer';
import { inked, useInk } from './useInk';
import { INKS } from '../inkLines';
import { squareOf } from '../terrain';
import { Edges, Fog, Gloom, Heights, Plan, Reach, Terrain } from './mapGround';
import { CELL, regionPath } from '../mapPaths';
import type { BeastArt, BeastFamily } from '../engine/beasts';

/**
 * A dungeon, drawn.
 *
 * SVG rather than canvas, for three reasons that all come from the same place:
 * this is a thing a DM prints. It scales to any paper size without going soft,
 * it is in the DOM so a screen reader has something to read and the browser can
 * search it, and it needs no `ref`, no resize handler and no redraw on a theme
 * change. A canvas would need all four and print at whatever pixel density it
 * happened to be laid out at.
 *
 * Ink on paper in both themes, like the character sheet and the stat block, and
 * for the same reason: it goes on the table.
 *
 * **Each square is 5 feet**, so the grid is the distance rule rather than
 * decoration - which is what lets a dragged token report how far it went.
 */

export interface Token {
  id: string;
  /** One or two characters. A grid square is small and a name will not fit. */
  label: string;
  at: Square;
  kind: 'character' | 'monster';
  /** Whose turn it is, drawn so it can be picked out at a glance. */
  active?: boolean;
  /** At nought hit points. */
  down?: boolean;
  /** At or under half - the word every table uses. */
  bloodied?: boolean;
  /** Bumped each time damage lands, so the hit animation replays. */
  flash?: number;
  /** "72%" while an attack is aimed at this token - X-COM's number. */
  odds?: string;
  /** The last hit-point change, floated off the token: "-7" red, "+5" green.
      The seq replays the animation on each new change. */
  float?: { seq: number; text: string; heal?: boolean };
  /** Conditions on this combatant, shortened for the space over a head. */
  conditions?: { short: string; name: string }[];
  /** Hiding: drawn translucent and dashed, the way a plan drawing marks
      what is there but not seen. */
  hiding?: boolean;
  /** A click on this token would be an attack: the cursor says crosshair,
      not grab-hand - which is how the player knows before committing. */
  targetable?: boolean;
  /** A picture to stand for them: a character's portrait, or the one the DM
      gave this kind of monster (§216). */
  portrait?: string;
  /** §216: on a player's board, which picture that is. They come apart. */
  face?: string;
  /** §274: the miniature from a file that it stands on the 3D board as, and what
      a player's board calls that until it comes. */
  figure?: string;
  /** Local model reference. The players projection removes it. */
  miniSource?: string;
  shape?: string;
  /**
   * §67: which class sprite the 3D board stands up for this token, and in
   * what pose. Characters only - monsters keep their cards. Both maps other
   * than the GL one ignore these, and a recorded `portrait` outranks the
   * sprite: somebody's own art beats the house silhouette.
   */
  classId?: string;
  stance?: 'idle' | 'battle' | 'sneak' | 'down';
  /**
   * §149: what kind of monster this is, and what it looks like. Monsters
   * only - a character has a class sprite and a face.
   *
   * `monsterId` rather than the combatant's own id because it is the *kind*
   * that has a look: five goblins are one silhouette in one colour. Both maps
   * read this; they part company on how much of it they use.
   */
  beast?: BeastArt & { monsterId: string };
  /**
   * §68: bumped when this token attacks, with where the swing went - the GL
   * view lunges the sprite toward it. The SVG views ignore it.
   */
  lunge?: { seq: number; toward: Square };
  /**
   * §69: bumped when this token walks, with the route it took - the 3D board
   * marches the sprite along it, tile by tile, instead of teleporting.
   * `slide` marks forced movement (a shove, being dragged): the body glides
   * flat instead of hopping. The SVG views ignore it.
   */
  walk?: { seq: number; route: Square[]; slide?: boolean };
  title: string;
}

/** §216: a face's disc, a little larger than a plain one so there is a face to see. */
const faceRadius = (token: Token) => CELL * 0.46 * (token.beast?.scale ?? 1);

/**
 * §149: the pawn a monster stands as on the flat map.
 *
 * The top-down map is a plan drawing - ink, glyphs, no icons - and it stays
 * one. What it gains is what a plan drawing can carry without becoming a
 * cartoon: a shape per family, the monster's own colour, and a footprint
 * that grows with the size line. A goblin and an owlbear are a hexagon and
 * a triangle in two different greens at two different sizes, which is
 * everything a DM needs at a glance and nothing that argues with the page.
 *
 * The full figures live on the 3D board, where there is room for
 * them. Here, `{sides, turn, star}` is enough to give fifteen families
 * fifteen readable outlines, and an ooze is a circle because an ooze has no
 * corners.
 */
const PAWN_SHAPE: Record<BeastFamily, { sides: number; turn: number; star?: boolean }> = {
  humanoid: { sides: 6, turn: 0 },
  giant: { sides: 6, turn: 30 },
  beast: { sides: 3, turn: 0 },
  monstrosity: { sides: 3, turn: 180 },
  dragon: { sides: 5, turn: 0 },
  fiend: { sides: 5, turn: 180 },
  celestial: { sides: 8, turn: 0, star: true },
  fey: { sides: 5, turn: 0, star: true },
  undead: { sides: 4, turn: 45 },
  construct: { sides: 4, turn: 0 },
  elemental: { sides: 3, turn: 90, star: true },
  plant: { sides: 6, turn: 0, star: true },
  ooze: { sides: 0, turn: 0 },
  swarm: { sides: 8, turn: 0 },
  aberration: { sides: 6, turn: 15, star: true },
};

/** One pawn's outline, as SVG points. A star alternates two radii. */
function pawnPoints(family: BeastFamily, radius: number): string {
  const { sides, turn, star } = PAWN_SHAPE[family];
  // §263: no corners is a circle, and this many sides passes for one. It was
  // no points at all, so every ooze stood as a letter with no body to click.
  const count = star ? sides * 2 : sides || 24;
  const points: string[] = [];
  for (let i = 0; i < count; i++) {
    // Start at the top: a shape that points sideways reads as a mistake.
    const angle = ((i / count) * 360 + turn - 90) * (Math.PI / 180);
    const r = star && i % 2 === 1 ? radius * 0.5 : radius;
    points.push(`${(Math.cos(angle) * r).toFixed(2)},${(Math.sin(angle) * r).toFixed(2)}`);
  }
  return points.join(' ');
}

/**
 * Ink that can be read on the pawn it sits on.
 *
 * A goblin's green and a skeleton's bone are both legal colours here, and
 * initials in the map's own dark ink vanish on one of them. Rec. 601 luma
 * rather than anything cleverer: the question is only which of two inks,
 * and the answer has to be the same on every device.
 */
const inkOn = ([r, g, b]: readonly [number, number, number]): string =>
  0.299 * r + 0.587 * g + 0.114 * b > 0.55 ? 'var(--ink)' : 'var(--paper)';

/** §225: one of each, so leaving a prop out twice is not a change. */
const NONE: never[] = [];
const BARE = {};

export function DungeonMap({
  dungeon,
  tokens = NONE,
  terrain = BARE,
  elevation = BARE,
  sight = NONE,
  intents = NONE,
  zones = NONE,
  reach = NONE,
  cursor = null,
  note,
  noteAt = null,
  ruler = null,
  arc = null,
  fog = null,
  gloom,
  onMove,
  onPaint,
  onPaintEnd,
  onHover,
  onTokenClick,
  onTokenOpen,
  camera,
  onCamera,
  focus = null,
  authoring = false,
  sprung = NONE,
  ways = NONE,
  art,
  pings,
  pointing,
  onPoint,
  drawings = NONE,
  pen,
}: /*
  §104: the props are the shared map contract plus the top-down extras -
  one named interface for all three renderers, so a prop added to one
  cannot silently never reach another. Per-prop docs live with the
  contract in `mapContract.ts`.
*/
MapCoreProps & TopDownExtraProps) {
  const w = dungeon.width * CELL;
  const h = dungeon.height * CELL;

  const svg = useRef<SVGSVGElement>(null);

  /*
    What part of the drawing is on screen. One object, not two: `squareAt`
    below and the `viewBox` attribute have to be the *same* rectangle, and
    when they were written separately they drifted and a click landed six
    squares from where it was made. See `engine/letterbox.ts`.

    At the default camera this is exactly `0 0 w h` - the rectangle the map
    rendered before the camera existed, which is why the tests that stub this
    element's box and click through raw coordinates are untouched.
  */
  const frame: Frame = { x0: 0, y0: 0, w, h, most: closest(dungeon.width) };
  const cam = useMapCamera(
    svg,
    frame,
    camera,
    onCamera,
    focus ? { x: (focus.x + 0.5) * CELL, y: (focus.y + 0.5) * CELL } : null,
  );
  const view: ViewBox = cam.view;
  const dragging = useRef<string | null>(null);
  const brushDown = useRef(false);
  /** The last square painted this stroke, so dragging inside one square is one paint. */
  const lastPainted = useRef<string | null>(null);
  /** The last square hovered, so `onHover` fires once per square. */
  const lastHover = useRef<string | null>(null);
  /** Whether the current token drag actually went anywhere - a drag that
      never left its square is a click, and clicks target. */
  const dragTravelled = useRef(false);

  /*
    Client coordinates to a grid square.

    Through the element's own box rather than `getScreenCTM`, because the SVG
    is laid out with `width: 100%` and a `viewBox`, so the drawing's units and
    the screen's are never the same scale and the ratio changes with the panel.
    The box is the one thing that is always current.

    `toUserSpace` does the division, and it accounts for the letterbox - the
    drawing is centred inside its element whenever the two aspects disagree,
    and dividing straight through the box was six squares wrong at the edges
    of a wide stage. See `engine/letterbox.ts`.
  */
  const squareAt = (clientX: number, clientY: number): Square | null => {
    const at = toUserSpace(svg.current?.getBoundingClientRect(), view, clientX, clientY);
    if (!at) return null;
    const x = Math.floor(at.x / CELL);
    const y = Math.floor(at.y / CELL);
    if (x < 0 || y < 0 || x >= dungeon.width || y >= dungeon.height) return null;
    return { x, y };
  };

  const pointer = usePointCapture(onPoint, pointing, squareAt);

  /** Where in the square, too, for the pen. Off the edge is on the edge. */
  const spotAt = (clientX: number, clientY: number) => {
    const at = toUserSpace(svg.current?.getBoundingClientRect(), view, clientX, clientY);
    return at && { x: Math.max(0, Math.min(w, at.x)) / CELL, y: Math.max(0, Math.min(h, at.y)) / CELL };
  };
  const ink = useInk(pen, spotAt, cam.onPointerDown);

  /*
    §148: what the party has explored, as one clipping shape.

    Fog used to be a wash, and a wash at nine-tenths opacity still shows the
    tenth: the outline of a room nobody had entered, its number, its doors.
    That is not atmosphere, it is the map answering a question the party has
    not earned - "how big is this place, and where does it go".

    Clipping rather than filtering each layer is what makes it stay fixed.
    The fabric under this clip is corridors, rooms, doors, traps, terrain and
    height, and anything drawn there later inherits the honesty for free -
    whereas six separate `.filter(explored)` calls are six chances to forget
    the seventh. The DM's tools on top (sight lines, zones, the ruler, the
    reach wash) are deliberately outside it: those are the DM's own sight,
    not the party's.

    One path rather than a rect per square: adjacent runs in a single path
    fill as one region, so there is no hairline seam where two squares meet.
  */
  const clipId = useId();
  const explored = fog?.explored;
  const known = useMemo(() => explored && regionPath([...explored].map(squareOf)), [explored]);

  return (
    <svg
      ref={svg}
      className={art ? 'dmap has-art' : 'dmap'}
      viewBox={viewBoxAttr(view)}
      /*
        An intrinsic size and the shape it implies. The stylesheet cannot know
        how many squares this dungeon is, and the battle stage needs the shape
        to fit the drawing to its safe rectangle rather than stretch it -
        which is what keeps the element box equal to the drawing box, and
        `squareAt` exact. See `engine/letterbox.ts`.
      */
      width={w}
      height={h}
      style={{ '--map-ratio': `${w} / ${h}` } as CSSProperties}
      role="img"
      aria-label={`Dungeon map from seed ${dungeon.seed}: ${dungeon.rooms.length} rooms`}
      onContextMenu={cam.onContextMenu}
      {...pointer}
      onPointerDownCapture={(e) => {
        if (!ink.down(e)) pointer.onPointerDownCapture(e);
      }}
      onClickCapture={(e) => {
        ink.click(e);
        pointer.onClickCapture(e);
      }}
      onPointerDown={(e) => {
        /*
          The camera looks first, and only ever claims a right-drag, a
          middle-drag or a second finger. A token drag still wins outright:
          the token's own handler has claimed the pointer by the time this
          bubbles, so a pan cannot start underneath one.
        */
        if (!dragging.current && cam.onPointerDown(e)) return;
        // Left button only. Without this check a right-click placed or walked
        // the selected token, on top of opening the browser's menu.
        if (!onPaint || dragging.current || e.button !== 0) return;
        const at = squareAt(e.clientX, e.clientY);
        if (!at) return;
        brushDown.current = true;
        lastPainted.current = `${at.x},${at.y}`;
        onPaint(at);
      }}
      onPointerMove={(e) => {
        if (cam.onPointerMove(e) || ink.move(e)) return;
        const at = squareAt(e.clientX, e.clientY);
        if (onHover) {
          const key = at ? `${at.x},${at.y}` : null;
          if (key !== lastHover.current) {
            lastHover.current = key;
            onHover(at);
          }
        }
        if (dragging.current) {
          if (at) {
            const before = tokens.find((t) => t.id === dragging.current)?.at;
            if (before && (before.x !== at.x || before.y !== at.y)) dragTravelled.current = true;
            onMove?.(dragging.current, at);
          }
          return;
        }
        if (!brushDown.current || !onPaint) return;
        if (!at) return;
        const key = `${at.x},${at.y}`;
        if (key === lastPainted.current) return;
        lastPainted.current = key;
        onPaint(at);
      }}
      onPointerUp={(e) => {
        cam.onPointerUp(e);
        ink.up(e);
        dragging.current = null;
        if (brushDown.current) onPaintEnd?.();
        brushDown.current = false;
        lastPainted.current = null;
      }}
      onPointerCancel={(e) => {
        cam.onPointerUp(e);
        ink.drop();
      }}
      onPointerLeave={() => {
        /*
          Not the camera's cue to stop: a captured pan is *meant* to survive
          leaving the element, which is the whole reason for the capture. It
          ends on pointerup, wherever that happens.
        */
        if (cam.active()) return;
        dragging.current = null;
        if (brushDown.current) onPaintEnd?.();
        brushDown.current = false;
        lastPainted.current = null;
        lastHover.current = null;
        onHover?.(null);
      }}
    >
      {/*
        The grid, as a pattern rather than a few thousand line elements. At 48
        by 36 squares that is the difference between one node and 1,700.
      */}
      <defs>
        <pattern id="dmap-grid" width={CELL} height={CELL} patternUnits="userSpaceOnUse">
          <path d={`M ${CELL} 0 L 0 0 0 ${CELL}`} fill="none" className="dmap-grid" />
        </pattern>
        <pattern id="dmap-grid-floor" width={CELL} height={CELL} patternUnits="userSpaceOnUse">
          <path d={`M ${CELL} 0 L 0 0 0 ${CELL}`} fill="none" className="dmap-grid is-floor" />
        </pattern>
        {/* §150: the wall hatch. Per-drawing id, because two maps can be on
            one page and an id is a document-wide name. */}
        <pattern
          id={`dmap-hatch-${clipId}`}
          width={3}
          height={3}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line className="dmap-hatch-line" x1={0} y1={0} x2={0} y2={3} />
        </pattern>
        {/* §216: a disc of whatever size it is asked to cut. */}
        {tokens.some((token) => token.portrait) && (
          <clipPath id={`dmap-face-${clipId}`} clipPathUnits="objectBoundingBox">
            <circle cx={0.5} cy={0.5} r={0.5} />
          </clipPath>
        )}
      </defs>
      <rect width={w} height={h} fill="url(#dmap-grid)" />

      {known !== undefined && (
        <defs>
          <clipPath id={`dmap-known-${clipId}`}>
            {/* Empty is legal and means exactly what it says: the party has
                seen nothing, so nothing of the dungeon is drawn. */}
            <path d={known} />
          </clipPath>
        </defs>
      )}

      <g clipPath={known !== undefined ? `url(#dmap-known-${clipId})` : undefined}>
        <Plan dungeon={dungeon} art={art} authoring={authoring} sprung={sprung} ways={ways} />
        <Heights elevation={elevation} id={clipId} />
        <Terrain terrain={terrain} id={clipId} />
        <Edges dungeon={dungeon} />
      </g>

      {/* Where the selected combatant can still get to, washed under
          everything that acts. The wash is also the mis-click guard: for a
          character, clicks outside it do nothing. */}
      <Reach reach={reach} />

      {/*
        Zones under the sight lines and tokens: a wall of fire is something
        people stand in, so they draw over it. The label sits at the origin -
        the square the spell was cast on - which is where a DM points.
      */}
      {zones.map((zone) => (
        <g key={zone.id} className={`dmap-zone tint-${zone.tint % 4} ${zone.ghost ? 'is-ghost' : ''}`}>
          <title>{zone.label}</title>
          {zone.squares.map((s) => (
            <rect
              key={`${s.x},${s.y}`}
              x={s.x * CELL}
              y={s.y * CELL}
              width={CELL}
              height={CELL}
            />
          ))}
          <text
            className="dmap-zone-label"
            x={(zone.origin.x + 0.5) * CELL}
            y={zone.origin.y * CELL - 2}
            textAnchor="middle"
          >
            {zone.label}
          </text>
        </g>
      ))}

      {/*
        Sight lines under the tokens, over everything else: a clear line runs
        unbroken, a blocked one is dashed and stops mattering at a glance. The
        geometry is centre to centre, the same line the engine tested.
      */}
      {sight.map((line, i) => (
        <line
          key={i}
          className={`dmap-sight ${line.visible ? '' : 'is-blocked'}`}
          x1={(line.from.x + 0.5) * CELL}
          y1={(line.from.y + 0.5) * CELL}
          x2={(line.to.x + 0.5) * CELL}
          y2={(line.to.y + 0.5) * CELL}
        />
      ))}

      {/*
        §88: the telegraphs, drawn with the sight lines' geometry and their
        own ink - the walk to where a monster will stand is dashed, the
        strike from there is solid, exactly the grammar Into the Breach
        taught. Same centre-to-centre line the plan itself was priced on.
      */}
      {intents.map((seg, i) => (
        <line
          key={`intent-${i}`}
          className={`dmap-intent ${seg.walk ? 'is-walk' : ''}`}
          x1={(seg.from.x + 0.5) * CELL}
          y1={(seg.from.y + 0.5) * CELL}
          x2={(seg.to.x + 0.5) * CELL}
          y2={(seg.to.y + 0.5) * CELL}
        />
      ))}

      {/*
        Tokens last, so they sit over the map rather than under a room's fill.
        The pointer handlers are on the <svg> rather than on each token: a drag
        that outruns the token - which every drag does - would otherwise stop
        the moment the pointer left the circle it started on.
      */}
      {tokens.map((token) => (
        <g
          /* The flash count is in the key so a hit remounts the group and the
             CSS animation replays - an attribute change alone would not. */
          key={`${token.id}:${token.flash ?? 0}`}
          className={`dmap-token ${token.kind} ${token.active ? 'is-up' : ''} ${token.down ? 'is-down' : ''} ${token.bloodied ? 'is-bloodied' : ''} ${token.flash ? 'is-hit' : ''} ${token.hiding ? 'is-hiding' : ''} ${token.targetable ? 'is-target' : ''}`}
          /* Which square this token is standing on, so a probe can click a
             tile and then ask where the token actually went. */
          data-at={`${token.at.x},${token.at.y}`}
          transform={`translate(${(token.at.x + 0.5) * CELL}, ${(token.at.y + 0.5) * CELL})`}
          /* Custom properties rather than an inline fill: `is-down` and
             `is-up` still have to be able to override the colour, and an
             inline attribute would outrank every one of them. */
          style={
            token.beast
              ? ({
                  '--pawn': `rgb(${token.beast.primary.map((c) => Math.round(c * 255)).join(' ')})`,
                  '--pawn-ink': inkOn(token.beast.primary),
                } as CSSProperties)
              : undefined
          }
          onPointerDown={(e) => {
            dragging.current = token.id;
            dragTravelled.current = false;
            // Without capture the pointer is lost to whatever it passes over.
            (e.target as Element).setPointerCapture?.(e.pointerId);
          }}
          onClick={() => {
            // A drag that went somewhere is a move, not a click.
            if (!dragTravelled.current) onTokenClick?.(token.id);
          }}
          onDoubleClick={() => onTokenOpen?.(token.id)}
        >
          <title>{token.title}</title>
          {/*
            §149: a monster stands as its family's shape in its own colour,
            at its own size. A character keeps the disc - the party is the
            thing on this map that should not need decoding.
          */}
          {token.portrait ? (
            /* §216: with a picture there is no shape to read, so everybody is
               a disc, and what was the fill shows as a ring round the face. */
            <>
              <circle className="pawn is-ring" r={faceRadius(token)} />
              <image
                className="dmap-face"
                href={token.portrait}
                x={1.5 - faceRadius(token)}
                y={1.5 - faceRadius(token)}
                width={2 * (faceRadius(token) - 1.5)}
                height={2 * (faceRadius(token) - 1.5)}
                clipPath={`url(#dmap-face-${clipId})`}
              />
            </>
          ) : token.beast ? (
            <polygon
              className="pawn"
              data-family={token.beast.family}
              points={pawnPoints(token.beast.family, CELL * 0.42 * token.beast.scale)}
            />
          ) : (
            <circle className="pawn" r={CELL * 0.42} />
          )}
          <text
            className={`dmap-label ${token.portrait ? 'on-face' : ''}`}
            y={token.portrait ? faceRadius(token) - 0.8 : undefined}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {token.label}
          </text>
          {token.odds && (
            <text className="dmap-odds" y={-CELL * 0.62} textAnchor="middle">
              {token.odds}
            </text>
          )}
          {/* Conditions over the head, FFT's status bubbles - hidden while
              the odds need the same air. */}
          {!token.odds && token.conditions && token.conditions.length > 0 && (
            <text className="dmap-cond" y={-CELL * 0.62} textAnchor="middle">
              <title>{token.conditions.map((c) => c.name).join(', ')}</title>
              {token.conditions.slice(0, 3).map((c) => c.short).join('·')}
            </text>
          )}
          {token.float && (
            <text
              key={`f${token.float.seq}`}
              className={`dmap-float ${token.float.heal ? 'is-heal' : ''}`}
              y={-CELL * 0.3}
              textAnchor="middle"
            >
              {token.float.text}
            </text>
          )}
        </g>
      ))}

      {/*
        The dark, §40. Drawn as a wash over the ground and everything on it,
        because a torch does not light a room by lighting the floor - the
        whole square is dim or is not.
      */}
      {gloom && <Gloom gloom={gloom} />}

      {/*
        The fog, over everything that stands and under the measuring tools:
        never seen is dark, seen-before is dim, in sight is clear. Tokens the
        party cannot see were filtered before they got here - the fog is the
        picture's honesty, not its only guard.
      */}
      {fog && <Fog wide={dungeon.width} high={dungeon.height} visible={fog.visible} explored={fog.explored} />}

      {/* §227: what somebody drew, over the fog and under the tools. A dashed
          one is the DM's alone. */}
      {drawings.map((d) => (
        <polyline
          key={d.id}
          className={d.hidden ? 'dmap-ink is-hidden' : 'dmap-ink'}
          data-by={d.by}
          stroke={INKS[d.tint]}
          points={inked(d.points)}
        />
      ))}
      {pen && <polyline ref={ink.line} className="dmap-ink" stroke={INKS[pen.tint]} />}

      {/* The measurement, drawn: centre to centre, dashed so it never reads
          as a wall or a sight line. */}
      {ruler && ruler.points.length > 1 && (
        <polyline
          className="dmap-ruler"
          fill="none"
          points={ruler.points.map((p) => `${(p.x + 0.5) * CELL},${(p.y + 0.5) * CELL}`).join(' ')}
        />
      )}

      {/*
        The lob, the way X-COM draws a grenade: an arc from the caster's
        square to where the pointer is, bowing up the screen, with an impact
        ring where it lands. The footprint ghost under it says what it
        catches; this says where it flies.
      */}
      {arc && (arc.from.x !== arc.to.x || arc.from.y !== arc.to.y) && (() => {
        const x1 = (arc.from.x + 0.5) * CELL;
        const y1 = (arc.from.y + 0.5) * CELL;
        const x2 = (arc.to.x + 0.5) * CELL;
        const y2 = (arc.to.y + 0.5) * CELL;
        const lift = Math.min(4 * CELL, Math.hypot(x2 - x1, y2 - y1) / 3 + CELL / 2);
        return (
          <g className="dmap-arc" pointerEvents="none">
            <path
              d={`M ${x1} ${y1} Q ${(x1 + x2) / 2} ${Math.min(y1, y2) - lift} ${x2} ${y2}`}
              fill="none"
            />
            <circle className="dmap-impact" cx={x2} cy={y2} r={CELL * 0.55} />
            <circle className="dmap-impact is-core" cx={x2} cy={y2} r={CELL * 0.18} />
          </g>
        );
      })()}

      {/* The armed tool's footprint cursor: one square, outlined. */}
      {cursor && (
        <rect
          className="dmap-cursor"
          x={cursor.x * CELL}
          y={cursor.y * CELL}
          width={CELL}
          height={CELL}
        />
      )}

      <PingMarks
        pings={pings}
        centre={(at) => ({ x: (at.x + 0.5) * CELL, y: (at.y + 0.5) * CELL })}
        rx={CELL * 0.6}
        ry={CELL * 0.6}
      />

      {/*
        The note rides the cursor rather than sitting in a corner: measuring
        the bottom-right of a big map with the answer printed forty squares
        away was a quiz. Flipped below the square when the cursor is on the
        top row.

        Clamped inside the *visible window*, not the whole drawing. Those were
        the same rectangle until §34; now that they are not, clamping to the
        drawing would let the note sit off screen whenever the camera is
        zoomed in - which is exactly when the note is being read. Without a
        `noteAt` it parks in the window's top-left corner, wherever that is.
      */}
      {note && (
        <text
          className="dmap-note"
          x={
            noteAt
              ? Math.max(view.x + 14, Math.min(view.x + view.width - 14, (noteAt.x + 0.5) * CELL))
              : view.x + 14
          }
          y={(() => {
            if (!noteAt) return view.y + 11;
            // Above the square by default, below it when there is no room -
            // which used to mean "on row 0" and now means "against the top of
            // what you can see", the same rule with the camera taken into
            // account.
            const above = noteAt.y * CELL - 4;
            const below = (noteAt.y + 1) * CELL + 10;
            return above < view.y + 11 ? below : above;
          })()}
          textAnchor={noteAt ? 'middle' : 'start'}
        >
          {note}
        </text>
      )}
    </svg>
  );
}
