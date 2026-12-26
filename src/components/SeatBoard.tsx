import { useTyping } from './useTyping';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Panel } from './shared';
import { DungeonMap } from './DungeonMap';
import { useKeptParts } from './useKept';
import { Board3D } from './Board3D';
import type { Lens } from './Board3D';
import { canUseWebGl } from '../engine/gl/context';
import { read, write } from '../persist';
import type { MapCoreProps } from './mapContract';
import { WHOLE_MAP, clampCamera, closest, frameOn } from '../engine/camera';
import type { Camera } from '../engine/camera';
import { corridorSquares, MAP_SIZES } from '../engine/dungeon';
import { placeName, squaresOf, storeyOf, STOREY } from '../engine/storeys';
import { keysOn, onStorey } from '../mapStorey';
import { FloorPicker } from './FloorPicker';
import type { ArtPiece } from '../mapArt';
import type { Square } from '../encounter';
import { boardDungeon } from '../playersView';
import { unpackSquares } from '../squares';
import type { PlayersBoard, StepAsk } from '../playersView';
import { keyOf } from '../terrain';
import { caughtIn, groundOf, isRooted, mayPlace } from '../castGround';
import { newId } from '../storage';
import { gatesBeside } from '../engine/edges';
import type { Gate } from '../engine/edges';
import type { ActAsk } from '../seatTurn';
import { SeatTurn } from './SeatTurn';
import { useSeatTurn } from './useSeatTurn';
import { knownSquare } from '../tableTalk';
import { usePointer } from './usePointer';
import type { TableTalkHandle } from './useTableTalk';
import { drawnFrom, lastOf, lineOf } from '../inkLines';
import { lineKnown } from '../ink';
import type { InkAsk, Stroke } from '../ink';

type View = 'map' | '3d';
const VIEWS: [View, string][] = [['map', 'Plan'], ['3d', '3D']];
/** §171: a seat that likes the 3D board gets it back next time. */
const VIEW_KEY = 'dnd-forge:seat-view:v1';

/** How long a step may go unanswered before the screen says so. */
const PATIENCE_MS = 5000;

/** Looking at what has been found so far, with a square of margin. A dungeon
    fitted whole to a phone is a postage stamp in a field of dark. */
function framing(
  known: Set<string> | null | undefined,
  dungeon: ReturnType<typeof boardDungeon>,
  storey: number,
): Camera {
  const { width, height } = dungeon;
  const at = known
    ? [...known].map((key) => key.split(',').map(Number))
    : [
        ...dungeon.rooms.flatMap(({ x, y, w, h }) => [{ x, y }, { x: x + w - 1, y: y + h - 1 }]),
        ...dungeon.corridors.flatMap(corridorSquares),
      ].filter(({ x }) => storeyOf({ x }) === storey)
        .map(({ x, y }) => [x - storey * STOREY, y]);
  if (!at.length) return WHOLE_MAP;
  const [x0, x1] = [Math.min(...at.map((s) => s[0])) - 1, Math.max(...at.map((s) => s[0])) + 2];
  const [y0, y1] = [Math.min(...at.map((s) => s[1])) - 1, Math.max(...at.map((s) => s[1])) + 2];
  return frameOn({ x0: 0, y0: 0, w: width, h: height, most: closest(width) }, [{ x: x0, y: y0 }, { x: x1, y: y1 }]);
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
  board: sent,
  art,
  tint = 1,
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
  /** §227: the ink this seat draws in. */
  tint?: number;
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
  // §225: it comes whole each time. The ground in it seldom has changed.
  const board = useKeptParts(sent);
  const [view, setView] = useState<View>(() =>
    read(VIEW_KEY) === '3d' && canUseWebGl() ? '3d' : 'map',
  );
  const lens = useRef<Lens | null>(null);
  const [mine, setMine] = useState(true);
  const [chosen, setChosen] = useState<Square | null>(null);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const { width, height } = MAP_SIZES[board.size];
  const storeys = board.layout.storeys ?? 1;
  const extent = useMemo(() => ({ width, height, storeys }), [width, height, storeys]);
  const dungeon = useMemo(
    () => boardDungeon({ size: board.size, layout: board.layout }),
    [board.size, board.layout],
  );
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
  const [camera, setCamera] = useState(() => framing(known(storey), dungeon, storey));
  const goStorey = (next: number) => {
    setStorey(next);
    if (view === 'map') setCamera(framing(known(next), dungeon, next));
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
      if (area.empty && board.tokens.some((t) => keyOf(t.at) === keyOf(at))) continue;
      if ((!party || party.explored.has(keyOf(at))) && mayPlace(sight, area, token.at, area.range ?? Infinity, at)) out.push({ at });
    }
    return out;
  }, [area, sight, party, token, extent, board.tokens]);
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

  useTyping(dock, !!turnKey);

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
  /* §220: the doors beside them. In a fight the DM's screen says what one costs. */
  const doorCost = running ? turn?.door : 'free';
  const doors = canWalk && doorCost ? gatesBeside(board.layout.gates, token.at) : [];
  const doorsKey = JSON.stringify(doors);
  // It swung, and nobody moved, so nothing above has noticed.
  useEffect(() => {
    setAsking(false);
    setNote(null);
  }, [doorsKey]);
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

  const look = (next: View) => {
    setView(next);
    write(VIEW_KEY, next);
    // The 3D board has a camera of its own.
    if (next === 'map') setCamera(framing(known(storey), dungeon, storey));
  };

  const zoomBy = (by: number) => {
    if (view === '3d') lens.current?.zoom(by);
    else setCamera((c) => clampCamera({ ...c, scale: Math.min(closest(width), c.scale * by) }));
  };

  const step = (to: Square) => {
    if (!canWalk || asking || !linkUp) return;
    setNote(null);
    setAsking(true);
    onStep!({ rosterId, to });
  };
  const swing = ({ x, y, w, h }: Gate) => {
    if (asking || !linkUp) return;
    setNote(null);
    setAsking(true);
    onStep!({ rosterId, to: token!.at, door: { x, y, w, h } });
  };
  /** Which way it is from them, said only when there are two. */
  const wayTo = ({ x, y, w }: Gate) =>
    w ? (y === token!.at.y ? 'north' : 'south') : x === token!.at.x ? 'west' : 'east';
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
  /* §227: drawing. A line stays on this screen from the moment it is drawn,
     and the DM's screen sends it back as everybody's. */
  const [penDown, setPenDown] = useState(false);
  const [wet, setWet] = useState<Stroke[]>([]);
  const strokes = board.drawings;
  const dried = wet.filter((one) => !strokes?.some((s) => s.id === one.id));
  const drawings = useMemo(() => drawnFrom([...(strokes ?? []), ...dried]), [strokes, wet]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (refusal) setWet([]);
  }, [refusal]);
  // The board that brought them, or the wait for it, is over.
  useEffect(() => {
    if (!wet.length) return;
    if (!dried.length) return setWet([]);
    const timer = setTimeout(() => {
      setWet([]);
      setNote('No answer from the DM. Their battle screen has to be open.');
    }, PATIENCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wet, strokes]);
  const lastInk = lastOf(strokes, rosterId);
  const askInk = (draw: InkAsk) => onStep!({ rosterId, to: token?.at ?? { x: 0, y: 0 }, draw });
  const drawInk = (points: { x: number; y: number }[]) => {
    const line = lineOf(points);
    if (!line || !linkUp) return;
    if (!lineKnown(line, party && party.explored)) return setNote('You do not know that ground yet.');
    setNote(null);
    const id = newId();
    setWet((was) => [...was, { id, from: rosterId, by: '', tint, line }]);
    askInk({ id, line });
  };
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

  // §218: a friend pointing at ground this one has not seen.
  const pings = board.own ? talk?.pings.filter((p) => knownSquare(board, p.at)) : talk?.pings;
  const props: MapCoreProps = {
    dungeon,
    art,
    terrain: board.terrain,
    elevation: board.elevation,
    sprung: board.sprung,
    ways: board.ways?.map((at) => ({ at })),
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
    pings,
    dice: talk?.lastRoll,
    drawings,
    weather: board.weather,
    pen: penDown ? { tint, draw: drawInk } : undefined,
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

  const hint = penDown
    ? 'Drag to draw. Everybody sees it. Two fingers move the map.'
    : pointer.armed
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
                    ? `Tap it again to ${hand.deed ? 'put it there' : 'cast'}, or tap somewhere else.`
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
              : board.ways?.some((at) => keyOf(at) === here)
              ? 'You are at a way out. The DM takes the party through.'
              : running
                ? turn?.feet === 0
                  ? 'You have no movement left.'
                  : 'Tap a lit square to move there.'
                : 'Tap anywhere you have been to walk there.';

  return (
    <Panel title="The map" className="seat-map-panel">
      <div className="seat-board" ref={boardBox}>
        {view === '3d' ? (
          <Board3D {...shown} lens={lens} />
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
        <FloorPicker storeys={storeys} storey={storey} tokens={board.tokens} pings={pings} onPick={goStorey} />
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
            disabled={view !== '3d' && camera.scale >= closest(width)}
            onClick={() => zoomBy(1.5)}
          >
            +
          </button>
          <button type="button" aria-label="Fit the map" onClick={() => {
            if (view === '3d') lens.current?.fit();
            else setCamera(framing(known(storey), dungeon, storey));
          }}>Fit</button>
          {view === '3d' && (
            <button
              type="button"
              aria-label="Rotate the camera"
              onClick={() => lens.current?.turn(Math.PI / 4)}
            >
              ⟳
            </button>
          )}
        </span>
        {(talk || onStep) && (
          <span className="seg">
            {talk && (
              <button
                type="button"
                className={pointer.armed ? 'is-on' : ''}
                aria-pressed={pointer.armed}
                disabled={!linkUp}
                onClick={() => {
                  setNote(null);
                  setPenDown(false);
                  pointer.toggle();
                }}
              >
                Point
              </button>
            )}
            {onStep && (
              <button
                type="button"
                className={penDown ? 'is-on' : ''}
                aria-pressed={penDown}
                disabled={!linkUp && !penDown}
                onClick={() => {
                  setNote(null);
                  if (pointer.armed) pointer.toggle();
                  setPenDown(!penDown);
                }}
              >
                Draw
              </button>
            )}
          </span>
        )}
        {penDown && (
          <span className="seg" role="group" aria-label="Your drawings">
            <button type="button" disabled={!lastInk || !linkUp} onClick={() => askInk({ id: lastInk!.id })}>
              Rub out
            </button>
            <button type="button" disabled={!lastInk || !linkUp} onClick={() => askInk({})}>
              Clear mine
            </button>
          </span>
        )}
        {board.own && <span className="hint" style={{ alignSelf: 'center' }}>Your own map</span>}
        {party && eyes && !board.own && (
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
      {doors.length > 0 && !chosen && !inHand && (
        <div className="seat-turn-list seat-doors" role="group" aria-label="Doors">
          {doors.map((door) => (
            <button
              key={`${door.x},${door.y},${door.w}`}
              className="btn"
              disabled={asking || !linkUp}
              onClick={() => swing(door)}
            >
              {`${door.open ? 'Shut' : 'Open'} the ${doors.length > 1 ? `${wayTo(door)} ` : ''}door`}
              {running && <small>{doorCost === 'free' ? 'free' : 'takes your action'}</small>}
            </button>
          ))}
        </div>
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
