import { useEffect, useMemo, useRef, useState } from 'react';
import { Panel } from './shared';
import { DungeonMap } from './DungeonMap';
import { GlIsoMap } from './GlIsoMap';
import { Board3D } from './Board3D';
import type { Lens } from './Board3D';
import { canUseWebGl } from '../engine/gl/context';
import { read, write } from '../persist';
import type { MapCoreProps } from './mapContract';
import { MAX_SCALE, WHOLE_MAP, centreOn, clampCamera, frameOn } from '../engine/camera';
import { isoProjection } from '../engine/iso';
import type { Camera } from '../engine/camera';
import { MAP_SIZES } from '../engine/dungeon';
import { placeName, squaresOf, storeyOf, STOREY } from '../engine/storeys';
import { keysOn, onStorey } from '../mapStorey';
import { FloorPicker } from './FloorPicker';
import type { ArtPiece } from '../mapArt';
import type { Square } from '../encounter';
import { boardDungeon, unpackSquares } from '../playersView';
import type { PlayersBoard, StepAsk } from '../playersView';
import { keyOf } from '../terrain';
import { caughtIn, groundOf, isRooted, mayPlace } from '../castGround';
import { newId } from '../storage';
import type { ActAsk } from '../seatTurn';
import { SeatTurn } from './SeatTurn';
import { useSeatTurn } from './useSeatTurn';
import { knownSquare } from '../tableTalk';
import { usePointer } from './usePointer';
import type { TableTalkHandle } from './useTableTalk';

type View = 'map' | 'tactical' | '3d';
const VIEWS: [View, string][] = [['map', 'Plan'], ['tactical', 'Tactical'], ['3d', '3D']];
/** §171: a seat that likes the 3D board gets it back next time. */
const VIEW_KEY = 'dnd-forge:seat-view:v1';

/** How long a step may go unanswered before the screen says so. */
const PATIENCE_MS = 5000;

/** Looking at what has been found so far, with a square of margin. A dungeon
    fitted whole to a phone is a postage stamp in a field of dark. */
function framing(known: Set<string> | null | undefined, width: number, height: number): Camera {
  if (!known?.size) return WHOLE_MAP;
  const at = [...known].map((key) => key.split(',').map(Number));
  const [x0, x1] = [Math.min(...at.map((s) => s[0])) - 1, Math.max(...at.map((s) => s[0])) + 2];
  const [y0, y1] = [Math.min(...at.map((s) => s[1])) - 1, Math.max(...at.map((s) => s[1])) + 2];
  return frameOn({ x0: 0, y0: 0, w: width, h: height }, [{ x: x0, y: y0 }, { x: x1, y: y1 }]);
}

/**
 * §170: the map in a player's hands.
 *
 * It draws what the DM's screen sent and decides nothing. Which squares are
 * known, which are in sight and which can be reached were all settled over
 * there, so there is no rule in here that could disagree with the table.
 *
 * Moving takes two taps: one to choose the square, one to go. Walking away
 * from an ogre costs a swing at your back, and that should not hang on a
 * thumb landing one square off.
 */
export function SeatBoard({
  board,
  art,
  rosterId,
  combatantId,
  running,
  linkUp,
  onStep,
  onAct,
  refusal,
  talk,
}: {
  /** §175: the found pieces of the map's picture. */
  art?: ArtPiece[];
  board: PlayersBoard;
  rosterId: string;
  /** This seat's token. Absent when the character is not in the fight. */
  combatantId?: string;
  running: boolean;
  linkUp: boolean;
  onStep?: (ask: StepAsk) => void;
  /** §173: ask to attack, cast or end the turn. */
  onAct?: (ask: ActAsk) => void;
  refusal: { why: string } | null;
  /** §172: absent where there is no table to point at. */
  talk?: TableTalkHandle;
}) {
  const [view, setView] = useState<View>(() =>
    read(VIEW_KEY) === '3d' && canUseWebGl() ? '3d' : 'map',
  );
  const lens = useRef<Lens | null>(null);
  const [facing, setFacing] = useState(0);
  const [mine, setMine] = useState(true);
  const [chosen, setChosen] = useState<Square | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const { width, height } = MAP_SIZES[board.size];
  const storeys = board.layout.storeys ?? 1;
  const extent = useMemo(() => ({ width, height, storeys }), [width, height, storeys]);
  const dungeon = useMemo(() => boardDungeon(board), [board]);
  const party = useMemo(
    () =>
      board.fog && {
        visible: unpackSquares(board.fog.visible, extent),
        explored: unpackSquares(board.fog.explored, extent),
      },
    [board.fog, extent],
  );
  const token = board.tokens.find((t) => t.id === combatantId);
  /* §178: the storey on screen, which follows this seat's own token. */
  const stands = token ? storeyOf(token.at) : 0;
  const [storeyWanted, setStorey] = useState(stands);
  const storey = Math.min(storeyWanted, storeys - 1);
  const known = (on: number) => party && keysOn(party.explored, on);
  const [camera, setCamera] = useState(() => framing(known(storey), width, height));
  const goStorey = (next: number) => {
    setStorey(next);
    if (view === 'map') setCamera(framing(known(next), width, height));
  };
  useEffect(() => {
    if (stands !== storey) goStorey(stands);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stands]);
  const own = board.eyes[rosterId];
  const eyes = useMemo(() => (own ? unpackSquares(own, extent) : null), [own, extent]);
  const narrowed = mine && party && eyes ? eyes : null;

  const here = token && keyOf(token.at);
  const myTurn = running && !!combatantId && board.steps?.combatantId === combatantId;
  const canWalk = !!onStep && board.moves && !!token && !token.down && (!running || myTurn);
  const tiles = myTurn ? board.steps!.tiles : [];

  /* §173: the rest of the turn. The ask shares this screen's one line of
     words and its one wait with a step, since only one can be out at a time. */
  const turn = (myTurn && onAct && board.turn?.combatantId === combatantId && board.turn) || null;
  const hand = useSeatTurn(turn, (act) => {
    if (asking || !linkUp || !turn) return;
    setNote(null);
    setAsking(true);
    onAct!({ rosterId, id: newId(), turn: turn.key, act });
  }, token?.at, (id) => board.tokens.find((t) => t.id === id)?.at);
  const inHand = hand.option;
  /* §176: ground to put down. The DM's screen checks it all again. */
  const { area, placed } = hand;
  const sight = useMemo(
    () => ({ dungeon, terrain: board.terrain, elevation: board.elevation }),
    [dungeon, board.terrain, board.elevation],
  );
  const lay = useMemo(() => {
    if (!area || isRooted(area) || !token) return [];
    const out: { at: Square }[] = [];
    for (const at of squaresOf(extent)) {
      if ((!party || party.explored.has(keyOf(at))) && mayPlace(sight, area, token.at, area.range ?? Infinity, at)) out.push({ at });
    }
    return out;
  }, [area, sight, party, token, extent]);
  const inside = area && placed ? caughtIn(sight, area, placed, combatantId!, board.tokens.filter((t) => t.kind === 'character' || !t.down)).map((t) => t.id) : [];

  /* §186: on a phone the turn is pinned to the bottom of the screen, so the
     map has to be what is above it. Not while they are typing. */
  const boardBox = useRef<HTMLDivElement>(null);
  const turnKey = turn?.key;
  useEffect(() => {
    if (!turnKey || !window.matchMedia?.('(max-width: 1099px)').matches) return;
    if (document.activeElement?.matches('input, textarea, select')) return;
    boardBox.current?.scrollIntoView({ block: 'start' });
  }, [turnKey]);

  /* What the page leaves clear under it is as tall as it is, not a guess. */
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = dock.current;
    if (!el || !turnKey || typeof ResizeObserver === 'undefined') return;
    const seat = el.closest<HTMLElement>('.seat');
    const watch = new ResizeObserver(() => seat?.style.setProperty('--dock', `${el.offsetHeight}px`));
    watch.observe(el);
    return () => {
      watch.disconnect();
      seat?.style.removeProperty('--dock');
    };
  }, [turnKey]);

  // Arrived, or moved by the DM: either way the question is over.
  useEffect(() => {
    setAsking(false);
    setChosen(null);
    setNote(null);
    hand.arm(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, running, myTurn, turn?.key, board.told?.id]);
  useEffect(() => {
    if (!refusal) return;
    setAsking(false);
    setNote(refusal.why);
  }, [refusal]);
  const patience = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (asking) {
      patience.current = setTimeout(() => {
        setAsking(false);
        setNote('No answer from the DM. Their battle screen has to be open.');
      }, PATIENCE_MS);
    }
    return () => clearTimeout(patience.current);
  }, [asking]);

  /* The two views do not share a drawing, so a camera aimed in one points at
     nothing in particular in the other. Turning the board is the same. */
  const look = (next: View, turn = facing) => {
    setView(next);
    setFacing(turn);
    write(VIEW_KEY, next);
    // It has a camera of its own.
    if (next === '3d') return;
    if (next === 'map') return setCamera(framing(known(storey), width, height));
    const { dungeon: floor, elevation = {}, terrain = {}, focus } = shown;
    const proj = isoProjection(floor, elevation, terrain, turn);
    setCamera(focus ? centreOn({ ...WHOLE_MAP, scale: 2 }, proj.frame, proj.centreOf(focus)) : WHOLE_MAP);
  };

  const zoomBy = (by: number) => {
    if (view === '3d') lens.current?.zoom(by);
    else setCamera((c) => clampCamera({ ...c, scale: Math.min(MAX_SCALE, c.scale * by) }));
  };

  const step = (to: Square) => {
    if (!canWalk || asking || !linkUp) return;
    setNote(null);
    setAsking(true);
    onStep!({ rosterId, to });
  };
  const put = (at: Square) => {
    if (hand.wants === 'spot' && !lay.some((s) => keyOf(s.at) === keyOf(at))) {
      return setNote(`${inHand!.label} cannot be put there from here.`);
    }
    setNote(null);
    hand.place(at);
  };
  const aimAt = (id: string | undefined) => {
    if (asking || !inHand) return;
    if (area) {
      const on = board.tokens.find((t) => t.id === id)?.at;
      return on && put(on);
    }
    setNote(id && hand.pick(id) ? null : `${inHand.label} cannot be aimed there.`);
  };
  /* §172: the DM's screen checks this too. Saying it here saves a player
     waiting for an answer that will not come. */
  const pointer = usePointer(
    talk &&
      ((at) => {
        if (!knownSquare(board, at)) return setNote('You do not know that ground yet.');
        setNote(null);
        talk.ping(at);
      }),
    { width, height },
    () =>
      token && stands === storey
        ? token.at
        : { x: storey * STOREY + (width >> 1), y: height >> 1 },
  );
  const choose = (at: Square) => {
    if (pointer.armed) return pointer.point(at);
    if (asking) return;
    if (area) return put(at);
    if (inHand) return aimAt(board.tokens.find((t) => keyOf(t.at) === keyOf(at))?.id);
    if (!canWalk) return;
    if (chosen && keyOf(chosen) === keyOf(at)) return step(at);
    setNote(null);
    if (keyOf(at) === here) return setChosen(null);
    if (myTurn && !tiles.some((t) => keyOf(t.at) === keyOf(at))) {
      setChosen(null);
      setNote('Too far to reach this turn.');
      return;
    }
    setChosen(at);
  };
  const dashing = !!chosen && tiles.some((t) => t.dash && keyOf(t.at) === keyOf(chosen));

  const props: MapCoreProps = {
    dungeon,
    art,
    terrain: board.terrain,
    elevation: board.elevation,
    sprung: board.sprung,
    gloom: board.gloom,
    zones:
      area && placed
        ? [
            ...board.zones,
            { id: 'ghost', label: inHand!.label, tint: 0, origin: placed.at, squares: groundOf(area, placed), ghost: true },
          ]
        : board.zones,
    tokens: (narrowed
      ? board.tokens.filter((t) => t.kind === 'character' || narrowed.has(keyOf(t.at)))
      : board.tokens
    ).map((t) => (hand.targets.includes(t.id) || inside.includes(t.id) ? { ...t, targetable: true } : t)),
    fog: party ? { ...party, visible: narrowed ?? party.visible } : null,
    // §173: with something in hand the lit squares are who it can reach.
    reach: area
      ? hand.wants === 'spot' && !placed
        ? lay
        : []
      : inHand
      ? board.tokens.filter((t) => hand.targets.includes(t.id)).map(({ at }) => ({ at }))
      : tiles,
    cursor:
      pointer.cursor ?? (inHand ? board.tokens.find((t) => t.id === hand.picks.at(-1))?.at : chosen),
    camera,
    onCamera: setCamera,
    focus: token?.at ?? null,
    onPaint: canWalk || inHand || pointer.armed ? choose : undefined,
    pings: talk?.pings,
    pointing: pointer.armed,
    onPoint: talk && pointer.point,
    // A press on a token is the token's, and never reaches the ground under it.
    onTokenClick: pointer.armed
      ? (id) => {
          const hit = board.tokens.find((t) => t.id === id);
          if (hit) pointer.point(hit.at);
        }
      : inHand
        ? aimAt
        : undefined,
  };

  const shown = onStorey(props, storey);

  const hint = pointer.armed
    ? pointer.cursor
      ? `C${placeName(pointer.cursor).slice(1)}. Enter points there.`
      : 'Tap a square to point at it, or use the arrow keys and Enter.'
    : !token
    ? 'You are not on the map yet. The DM places you.'
    : token.down
      ? 'You are down.'
      : !board.moves
        ? 'The DM is moving the tokens.'
        : running && !myTurn
          ? 'You can move on your turn.'
          : asking
            ? 'Asking the DM’s screen…'
            : inHand
              ? area
                ? placed
                  ? hand.wants
                    ? 'Tap it again to cast, or tap somewhere else.'
                    : 'It is all around you. Press the button to cast.'
                  : hand.wants === 'way'
                    ? 'Tap the way it should point.'
                    : 'Tap where it should go.'
                : hand.deed && !hand.deed.targets
                  ? 'Press the button to do it.'
                  : hand.item
                    ? 'Tap yourself, or somebody beside you.'
                    : 'Tap somebody lit, or a name below.'
              : chosen
              ? 'Tap the square again, or press the button.'
              : running
                ? 'Tap a lit square to move there.'
                : 'Tap anywhere you have been to walk there.';

  return (
    <Panel title="The map">
      <div className="seat-board" ref={boardBox}>
        {view === '3d' ? (
          <Board3D {...shown} lens={lens} />
        ) : view === 'tactical' ? (
          <GlIsoMap {...shown} orientation={facing} />
        ) : (
          <DungeonMap {...shown} />
        )}
      </div>
      <div className="seat-board-bar">
        <span className="seg" role="group" aria-label="Map view">
          {VIEWS.filter(([one]) => one !== '3d' || canUseWebGl()).map(([one, name]) => (
            <button
              key={one}
              type="button"
              className={view === one ? 'is-on' : ''}
              aria-pressed={view === one}
              onClick={() => look(one)}
            >
              {name}
            </button>
          ))}
        </span>
        <FloorPicker storeys={storeys} storey={storey} tokens={board.tokens} pings={talk?.pings} onPick={goStorey} />
        <span className="seg" role="group" aria-label="Zoom">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={view !== '3d' && camera.scale <= 1}
            onClick={() => zoomBy(1 / 1.5)}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={view !== '3d' && camera.scale >= MAX_SCALE}
            onClick={() => zoomBy(1.5)}
          >
            +
          </button>
          {view !== 'map' && (
            <button
              type="button"
              aria-label="Rotate the camera"
              onClick={() => (view === '3d' ? lens.current?.turn(Math.PI / 4) : look('tactical', (facing + 1) % 4))}
            >
              ⟳
            </button>
          )}
        </span>
        {talk && (
          <span className="seg">
            <button
              type="button"
              className={pointer.armed ? 'is-on' : ''}
              aria-pressed={pointer.armed}
              disabled={!linkUp}
              onClick={() => {
                setNote(null);
                pointer.toggle();
              }}
            >
              Point
            </button>
          </span>
        )}
        {party && eyes && (
          <span className="seg" role="group" aria-label="Whose eyes">
            <button type="button" className={mine ? 'is-on' : ''} aria-pressed={mine} onClick={() => setMine(true)}>
              My eyes
            </button>
            <button type="button" className={mine ? '' : 'is-on'} aria-pressed={!mine} onClick={() => setMine(false)}>
              The party
            </button>
          </span>
        )}
      </div>
      <div ref={dock} className={`seat-dock${turn ? ' is-up' : ''}`}>
      <p className="seat-board-say" role="status">
        {note ?? hint}
      </p>
      {chosen && canWalk && !inHand && (
        <button
          className="btn btn-primary seat-roll-init"
          disabled={asking || !linkUp}
          onClick={() => step(chosen)}
        >
          {dashing ? 'Dash there' : 'Move there'}
        </button>
      )}
      <SeatTurn
        hand={hand}
        told={board.told ?? null}
        busy={asking || !linkUp}
        names={Object.fromEntries(board.tokens.map((t) => [t.id, t.title]))}
        inside={inside}
        onAimAt={aimAt}
        feet={turn?.feet}
      />
      </div>
    </Panel>
  );
}
