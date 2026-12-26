import { useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmButton } from './shared';
import { DungeonMap } from './DungeonMap';
import { Board3D } from './Board3D';
import type { SlabMap } from '../slab';
import { SlabPanel } from './SlabPanel';
import type { Lens } from './Board3D';
import { turnSides } from '../engine/edges';
import { canUseWebGl } from '../engine/gl/context';
import { artOf, floorOf, hydratePicture, layPicture, pictureOf, pictureOn } from '../mapArt';
import { FOREIGN, isForeign, sizeFor, takeArt } from '../mapArtTake';
import type { MapArt } from '../mapArt';
import { toggleHidden, toggleTrap } from '../engine/furniture';
import { canRedo, canUndo, emptyHistory, record, recordStep, redo, undo } from '../undo';
import type { History } from '../undo';
import type { Say } from '../toast';
import type { Token } from './DungeonMap';
import { loadBestiary, mergeBestiary } from '../bestiary';
import { searchMonsters } from '../data/monsters';
import type { Ruleset } from '../types';
import { useMonsters } from './useMonsters';
import {
  DEFAULT_SEED,
  MAP_SIZES,
  MOST_ROOMS,
  addCorridorPath,
  addRoom,
  corridorSquares,
  dungeonFrom,
  generateDungeon,
  layoutOf,
  randomSeed,
  removeCorridorAt,
  removeRoomAt,
  cycleDoor,
} from '../engine/dungeon';
import type { DungeonLayout, MapSize } from '../engine/dungeon';
import { MAX_STOREYS, STOREY, addStorey, placeShort, toggleStairs } from '../engine/storeys';
import { onStorey } from '../mapStorey';
import { FloorPicker } from './FloorPicker';
import { WHOLE_MAP, clampCamera, closest, panBy } from '../engine/camera';
import type { Camera } from '../engine/camera';
import { TERRAIN, paint, step } from '../terrain';
import type { TerrainInfo, TerrainKind } from '../terrain';
import type { Square } from '../encounter';
import {
  loadDungeons,
  putDungeon,
  removeDungeon,
  saveDungeons,
  withoutLastStorey,
} from '../dungeons';
import type { DungeonMapFields } from '../dungeons';
import { STARTER_DUNGEONS } from '../starterDungeons';

/**
 * The dungeon workshop - where places are built, away from the fight.
 *
 * Play is for playing: the battle screen loads a finished map and gets on
 * with the combat. This tab owns the making - the seed and its generator,
 * the terrain brushes, the elevation - and a drawer of named dungeons that
 * the battle's "Load a dungeon" picker reads. The draft here is component
 * state, not the roster: nothing about a map-in-progress belongs to any
 * fight, so the one-composed-write discipline the battle lives by does not
 * apply, and paint strokes can use plain functional updates.
 *
 * ## §38: a stage, not a page
 *
 * This was the last screen still laid out as a document - a form stacked on
 * top of a map that scrolled below the fold - which is a strange shape for
 * the one desk screen whose subject *is* a map. It is now built the way the
 * battle screen is: the drawing fills the window, and the controls float
 * over it as HUD.
 *
 * The two panels **reserve** their columns rather than covering the map,
 * through the same `--hud-left`/`--hud-right` safe area the battle uses.
 * That is the §36 distinction: a full-width row of chrome above a board is
 * chrome, but a side column you *work in* is a workspace, and every square
 * has to stay clickable in a screen whose whole purpose is painting them.
 *
 * The camera (§34) is plumbed in here for the first time. It was built for
 * exactly this - a big map you want to get close to - and the editor is
 * where getting close matters most, because a brush stroke lands on one
 * square.
 */

export function DungeonsTab({
  ruleset,
  onBattle,
  say,
}: {
  /** Whose monsters the stamp offers. A saved denizen resolves either way. */
  ruleset: Ruleset;
  /**
   * §77: take this saved map straight to the battle screen. The app's
   * flagship loop - draw a place, save it, fight in it - used to end at a
   * note saying the battle screen has a picker, four screens away. This is
   * the door.
   */
  onBattle?: (dungeonId: string, delve?: boolean) => void;
  /** §83/§84: an undo fired from a keystroke has nowhere else to say so. */
  say?: Say;
}) {
  const [library, setLibrary] = useState(loadDungeons);
  useEffect(() => saveDungeons(library), [library]);
  const [name, setName] = useState('');
  /* §76: saving used to be silent - the row appears in the list below, but
     the eye is on the button. The label answers for a moment instead, the
     same way "Copy share link" answers with "Link copied". */
  const [justSaved, setJustSaved] = useState(false);

  const [draft, writeDraft] = useState<DungeonMapFields>({
    mapSeed: DEFAULT_SEED,
    mapSize: 'medium',
    mapRooms: 8,
  });
  /*
    §84: undo for the drawing.

    Wrapping the setter rather than sweeping seventeen call sites, the same
    move §84 makes in the battle - and here it buys something extra. `paintAt`
    fires on pointer-down *and* on every pointer-move of a drag, so a stroke
    across nine squares is nine writes. `record`'s coalescing keeps the first
    of a burst, which is exactly the right answer: one step back undoes the
    stroke, not one square of it.
  */
  const [history, setHistory] = useState<History<DungeonMapFields>>(emptyHistory);
  /* A file takes a while to read, and the map may be drawn on meanwhile. */
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  });
  const setDraft = (
    next: DungeonMapFields | ((prev: DungeonMapFields) => DungeonMapFields),
  ) => {
    setHistory((current) => record(current, draft));
    writeDraft(next);
  };

  /*
    The exception, and the campaign screen has the same pair for the same
    reason: a *press* is not a burst. Clearing the map moments after painting
    it is two decisions, and coalescing them would fold the clear into the
    stroke before it - so Undo would put back a map with nothing on it, which
    is the one thing the person pressing it did not want.
  */
  const stepDraft = (next: DungeonMapFields) => {
    setHistory((current) => recordStep(current, draft));
    writeDraft(next);
  };

  const stepBack = () => {
    const step = undo(history, draft);
    if (!step) return;
    setHistory(step.history);
    writeDraft(step.value);
    say?.('Undone.', { label: 'Redo', onAct: stepForward });
  };

  const stepForward = () => {
    const step = redo(history, draft);
    if (!step) return;
    setHistory(step.history);
    writeDraft(step.value);
  };

  /*
    The editor from the keyboard.

    §84 put Ctrl+Z here, because the rail buttons are a long way from the
    square you just painted and nobody drawing looks away to undo. §85 gives
    the camera the same keys the battle has had since §34.4 - and that is this
    file's honest comment finally answered rather than restated. It said full
    parity was a roadmap question; the answer is *most of it*. WASD pans,
    +/-/0 zoom and fit, and since §175 Q and E turn the 3D board.

    No dependency array, the same as the battle's handler: the listener closes
    over `history` and `draft`, and a stale one would step back to a map two
    strokes old.

    Typing bows out first - the name field and the trap note are text, and a
    W in a dungeon's name must not slide the map sideways.
  */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;

      // Undo before the bail-out below: it is the one command here that
      // *wants* a modifier, and the camera's guard would eat it.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) stepForward();
        else stepBack();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // A fraction of what is on screen, not a distance - so one press moves
      // the view by the same visible amount at every zoom.
      const STEP = 0.15;
      switch (e.key.toLowerCase()) {
        case 'w':
          pan(0, -STEP);
          break;
        case 's':
          pan(0, STEP);
          break;
        case 'a':
          pan(-STEP, 0);
          break;
        case 'd':
          pan(STEP, 0);
          break;
        case 'q':
          lens.current?.turn(-Math.PI / 4);
          break;
        case 'e':
          lens.current?.turn(Math.PI / 4);
          break;
        case '0':
          fitView();
          break;
        default:
          // `=` is the unshifted key `+` lives on, and `_` the one `-` does.
          if (e.key === '+' || e.key === '=') {
            zoomBy(1.3);
          } else if (e.key === '-' || e.key === '_') {
            zoomBy(1 / 1.3);
          }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const [brush, setBrush] = useState<
    | TerrainKind
    | 'raise'
    | 'lower'
    | 'room'
    | 'corridor'
    | 'side'
    | 'door'
    | 'hidden'
    | 'trap'
    | 'flight'
    | 'erase-arch'
    | 'monster'
    | null
  >(null);
  /** §81: what the next trap gets written on it. One box, reused per stamp. */
  const [trapNote, setTrapNote] = useState('');
  const [hover, setHover] = useState<Square | null>(null);
  /*
    §73: a two-corner tool mid-gesture. The room and corridor tools anchor on
    the first painted square, stretch with the stroke, and commit on release
    - the map's onPaintEnd. Held as state (not a ref) because the ghost
    preview renders from it.
  */
  const [anchor, setAnchor] = useState<Square | null>(null);
  const [stretch, setStretch] = useState<Square | null>(null);
  /*
    §74: the monster in hand. Picking one from the Denizens panel arms the
    stamp - each map click stands one on that square. The catalogue is the
    battle's own merged list, bestiary first.
  */
  const { monsters: srd, everyEdition } = useMonsters(ruleset);
  const bestiary = useMemo(() => loadBestiary(), []);
  const monsters = useMemo(() => mergeBestiary(bestiary, srd), [bestiary, srd]);
  // Either edition: a dungeon keeps the monsters it was drawn with.
  const monstersById = useMemo(
    () => new Map(mergeBestiary(bestiary, everyEdition).map((m) => [m.id, m])),
    [bestiary, everyEdition],
  );
  const [stamp, setStamp] = useState<string | null>(null);
  const [monsterQuery, setMonsterQuery] = useState('');
  /*
    Not persisted with the draft: where you were looking is not part of the
    place you drew. Saving it would mean a dungeon loaded on the battle
    screen arrived pre-zoomed to wherever its author last painted.
  */
  const [camera, setCamera] = useState<Camera>(WHOLE_MAP);
  const art = useMemo(() => artOf(draft.art), [draft.art]);
  const chooser = useRef<HTMLInputElement>(null);
  const [artNote, setArtNote] = useState<string | null>(null);
  /** §219: a map from another tool. The reader is fetched when one is chosen. */
  const layForeignMap = async (file: File, floor: number) => {
    setArtNote('Reading the map…');
    const { readForeign, layForeign, saidOf } = await import('../uvtt');
    const map = readForeign(await file.text());
    if (!map) return setArtNote('That is not a Universal VTT map this app can read.');
    const taken = map.picture && (await takeArt(map.picture, map.across));
    const art = taken?.ok ? { ...taken.art, w: map.across, h: map.down } : undefined;
    setHistory((current) => recordStep(current, latest.current));
    writeDraft((prev) => layForeign(prev, map, floor, sizeFor(map.across, map.down), art));
    setArtNote([saidOf(map), ...(taken && !taken.ok ? [taken.error] : [])].join(' '));
  };
  /** §222: a TaleSpire build in place of one floor, as one step back. */
  const layBuild = async (map: SlabMap, floor: number) => {
    const { floorsFor, laySlab } = await import('../slab');
    const floors = floorsFor(latest.current, map, floor);
    setHistory((current) => recordStep(current, latest.current));
    writeDraft((prev) => laySlab(prev, map, floor));
    return floors;
  };
  const layArt = async (file: File | undefined) => {
    if (!file) return;
    const floor = storey; // Another may be on screen by the time it is read.
    if (isForeign(file.name)) return layForeignMap(file, floor);
    setArtNote('Reading the picture…');
    const taken = await takeArt(file, MAP_SIZES[draft.mapSize].width);
    setArtNote(taken.ok ? null : taken.error);
    if (!taken.ok) return;
    setDraft((prev) => ({
      ...prev,
      art: layPicture(prev.art, floor, { ...taken.art, x: floor * STOREY }),
      // The picture has the rooms on it already, so the generator's would lie
      // across them. Rooms somebody drew by hand are left alone.
      ...(prev.layout ? {} : { mapRooms: 0, mapSize: sizeFor(taken.art.w, taken.art.h) }),
    }));
  };
  const moveArt = (change: Partial<MapArt>) =>
    setDraft((prev) => {
      const lying = pictureOn(prev.art, storey);
      if (!lying) return prev;
      const next = { ...lying, ...change };
      // One width, and the height follows, or the squares stop being square.
      next.h = Math.round(((next.w * lying.h) / lying.w) * 100) / 100;
      const moved = hydratePicture(next);
      return moved && floorOf(moved) === storey ? { ...prev, art: layPicture(prev.art, storey, moved) } : prev;
    });
  /* §175: the same tools on the same squares, on the plan or on the board. */
  const [solid, setSolid] = useState(false);
  const lens = useRef<Lens | null>(null);
  const zoomBy = (by: number) => {
    if (solid) lens.current?.zoom(by);
    else setCamera((c) => clampCamera({ ...c, scale: Math.min(closest(MAP_SIZES[draft.mapSize].width), c.scale * by) }));
  };
  const fitView = () => (solid ? lens.current?.fit() : setCamera(WHOLE_MAP));
  const pan = (right: number, down: number) => {
    if (solid) lens.current?.pan(right, -down);
    else setCamera((c) => panBy(c, right, down));
  };

  const dungeon = useMemo(
    () => dungeonFrom(draft.mapSeed, draft.mapSize, draft.mapRooms, draft.layout),
    [draft.mapSeed, draft.mapRooms, draft.mapSize, draft.layout],
  );
  const bounds = MAP_SIZES[draft.mapSize];

  /* §178: the storey being drawn on. Every tool works on squares, and the
     squares say which storey they are on, so none of the tools has to know. */
  const [storeyWanted, setStoreyWanted] = useState(0);
  const storeys = dungeon.storeys ?? 1;
  const storey = Math.min(storeyWanted, storeys - 1);
  const lying = pictureOn(draft.art, storey);
  const setStorey = (next: number) => {
    setAnchor(null);
    setStretch(null);
    setHover(null);
    setStoreyWanted(next);
  };
  const buildStorey = (planned: boolean) => {
    const plan = planned
      ? generateDungeon(`${draft.mapSeed}, floor ${storeys + 1}`, { rooms: draft.mapRooms, ...bounds })
      : undefined;
    stepDraft({ ...draft, layout: addStorey(editable(draft), plan) });
    setStorey(storeys);
  };

  /*
    §73: the first architectural edit materialises the generated layout into
    the draft, and from then on the rooms are values being edited rather than
    consequences of a seed. The generator is one way to start; the layout is
    what you keep.
  */
  /*
    Always through `prev`, never the render's draft: a drag can land several
    edits in one React batch, and reading the render's layout would hand each
    of them the same starting point - only the last would survive.
  */
  const editable = (prev: DungeonMapFields): DungeonLayout => prev.layout ?? layoutOf(dungeon);

  // The last mark erased leaves no empty object behind, so "painted at all"
  // stays a truthy question and Clear all appears only when there is
  // something to clear.
  const occupied = <T,>(map: Record<string, T>): Record<string, T> | undefined =>
    Object.keys(map).length ? map : undefined;

  const paintAt = (at: Square) => {
    if (!brush) return;
    // §73: the architecture tools. Room and corridor stretch from an anchor
    // and commit on release; door and erase act square by square.
    if (brush === 'room' || brush === 'corridor' || brush === 'side') {
      if (!anchor) setAnchor(at);
      setStretch(at);
      return;
    }
    if (brush === 'monster') {
      if (!stamp) return;
      setDraft((prev) => ({
        ...prev,
        denizens: [...(prev.denizens ?? []), { monsterId: stamp, at }],
      }));
      return;
    }
    if (brush === 'door') {
      setDraft((prev) => ({ ...prev, layout: cycleDoor(editable(prev), at) }));
      return;
    }
    /*
      §81. Hidden takes the room under the click; a trap takes the square
      itself, which is why it is legal on bare corridor floor where a door
      is not. The note is whatever is in the box beside the tool - the DM's
      own words, since there is no trap table to read a number out of.
    */
    if (brush === 'hidden') {
      setDraft((prev) => ({ ...prev, layout: toggleHidden(editable(prev), at) }));
      return;
    }
    if (brush === 'flight') {
      setDraft((prev) => ({ ...prev, layout: toggleStairs(editable(prev), at) }));
      return;
    }
    if (brush === 'trap') {
      setDraft((prev) => ({ ...prev, layout: toggleTrap(editable(prev), at, trapNote) }));
      return;
    }
    if (brush === 'erase-arch') {
      setDraft((prev) => {
        // A denizen standing on the square goes first - it is the thing on
        // top - then the architecture underneath.
        const standing = (prev.denizens ?? []).findIndex(
          (d) => d.at && d.at.x === at.x && d.at.y === at.y,
        );
        if (standing >= 0) {
          const denizens = (prev.denizens ?? []).filter((_, i) => i !== standing);
          return { ...prev, denizens: denizens.length ? denizens : undefined };
        }
        const layout = editable(prev);
        const hadDoor = layout.doors.some((d) => d.x === at.x && d.y === at.y);
        const next = hadDoor
          ? { ...layout, doors: layout.doors.filter((d) => !(d.x === at.x && d.y === at.y)) }
          : removeRoomAt(layout, at) !== layout
            ? removeRoomAt(layout, at)
            : removeCorridorAt(layout, at);
        return { ...prev, layout: next };
      });
      return;
    }
    setDraft((prev) =>
      brush === 'raise' || brush === 'lower'
        ? {
            ...prev,
            elevation: occupied(step(prev.elevation ?? {}, at, brush === 'raise' ? 1 : -1)),
          }
        : { ...prev, terrain: occupied(paint(prev.terrain ?? {}, at, brush)) },
    );
  };

  /* The release that commits a stretched room or corridor. */
  const paintEnd = () => {
    if (!anchor) return;
    const from = anchor;
    const to = stretch ?? anchor;
    setAnchor(null);
    setStretch(null);
    if (brush === 'room') {
      setDraft((prev) => ({ ...prev, layout: addRoom(editable(prev), from, to, bounds) }));
    } else if (brush === 'corridor') {
      setDraft((prev) => ({ ...prev, layout: addCorridorPath(editable(prev), from, to) }));
    } else if (brush === 'side') {
      const layout = turnSides(editable(draft), from, to);
      if (layout !== draft.layout) stepDraft({ ...draft, layout });
    }
  };

  /* §74: placed denizens stand on the editor map as monster tokens. */
  const denizenTokens = useMemo<Token[]>(
    () =>
      (draft.denizens ?? [])
        .filter((d) => d.at)
        .map((d, index) => {
          const name = monstersById.get(d.monsterId)?.name ?? d.monsterId;
          return {
            id: `dz${index}`,
            label: name.slice(0, 2).toUpperCase(),
            at: d.at!,
            kind: 'monster' as const,
            title: name,
          };
        }),
    [draft.denizens, monstersById],
  );

  /* The ghost of the room or corridor being stretched, drawn as a zone. */
  const ghost = useMemo(() => {
    if (!anchor || !brush) return [];
    const to = stretch ?? anchor;
    const squares: Square[] = [];
    if (brush === 'room') {
      for (let x = Math.min(anchor.x, to.x); x <= Math.max(anchor.x, to.x); x++) {
        for (let y = Math.min(anchor.y, to.y); y <= Math.max(anchor.y, to.y); y++) {
          squares.push({ x, y });
        }
      }
    } else if (brush === 'corridor') {
      squares.push(...corridorSquares({ points: [anchor, { x: to.x, y: anchor.y }, to] }));
    } else if (brush === 'side') {
      squares.push(anchor, ...(to === anchor ? [] : [to]));
    } else {
      return [];
    }
    return [
      { id: 'ghost', label: brush === 'room' ? 'New room' : brush === 'side' ? 'Wall' : 'New corridor', tint: 2, origin: anchor, squares, ghost: true },
    ];
  }, [anchor, stretch, brush]);

  const architecture: {
    id: 'room' | 'corridor' | 'side' | 'door' | 'hidden' | 'trap' | 'flight' | 'erase-arch';
    label: string;
    title: string;
  }[] = [
    { id: 'room', label: 'Room', title: 'Drag a rectangle to add a room. A single square is a closet.' },
    { id: 'corridor', label: 'Corridor', title: 'Drag from one square to another; the corridor takes an L, doors appear where it meets rooms.' },
    { id: 'side', label: 'Thin wall', title: 'Drag over a grid line to wall it, and along it for a longer wall. The same again makes it a door, and once more takes it away.' },
    { id: 'door', label: 'Door', title: 'Click a square inside a room: once for a door, again to bar it, again to take it away.' },
    { id: 'hidden', label: 'Hidden', title: 'Click a room to hide it. A hidden room is not on the battle map at all until you reveal it there.' },
    { id: 'trap', label: 'Trap', title: 'Click any square to arm or disarm a trap. It is invisible on the battle map until somebody walks onto it.' },
    ...(storeys > 1
      ? [
          {
            id: 'flight' as const,
            label: 'Floor stairs',
            title: 'Click a square to join it to the same square on the next floor, or on the one before if this is the last. Click again to take the stairs away.',
          },
        ]
      : []),
    { id: 'erase-arch', label: 'Erase', title: 'Click to remove — a door first, then the room under the click, then any corridor through it.' },
  ];

  const does = (t: TerrainInfo): string =>
    [
      t.label,
      ...(t.blocksMovement ? ['in the way'] : []),
      ...(t.blocksSight ? ['blocks sight'] : []),
      ...(t.difficult ? ['difficult ground'] : []),
      ...(t.kind === 'stairs' ? ['going up them is not a climb'] : []),
    ].join(' — ');
  const drawers = (['Ground', 'Obstacles', 'Furniture'] as const).map((drawer) => ({
    drawer,
    brushes: [
      ...TERRAIN.filter((t) => t.drawer === drawer).map((t) => ({
        id: t.kind as TerrainKind | 'raise' | 'lower',
        label: t.label,
        title: does(t),
      })),
      ...(drawer === 'Ground'
        ? [
            { id: 'raise' as const, label: 'Raise +', title: 'Raise a square one step. A ledge is +1.' },
            { id: 'lower' as const, label: 'Lower −', title: 'Lower a square one step. A pit is −1.' },
          ]
        : []),
    ],
  }));

  const mapProps = onStorey(
    {
      dungeon,
      tokens: denizenTokens,
      art,
      terrain: draft.terrain,
      elevation: draft.elevation,
      zones: ghost,
      onPaint: paintAt,
      onHover: setHover,
      cursor: brush ? hover : null,
    },
    storey,
  );

  return (
    <div className="dgn">
      <div className="dgn-stage">
        <div className="map-stage">
          {solid ? (
            <Board3D
              {...mapProps}
              authoring
              onPaintEnd={paintEnd}
              strokes={!!brush}
              lens={lens}
            />
          ) : (
          <DungeonMap
            {...mapProps}
            /* §81: the author's view - hidden rooms dashed, every trap marked.
               The battle screen passes nothing and sees what the table sees. */
            authoring
            onPaintEnd={paintEnd}
            camera={camera}
            onCamera={setCamera}
          />
          )}
          {/* §77 called this a *subset* of the battle's camera cluster and
              said full parity was a roadmap question. §85 answered it: the
              keys are here now - WASD pans, +/-/0 zoom and fit, the same as
              the board. §175 added the 3D board, because a room is easier to
              furnish when you can see it. Tactical and Classic stay away:
              they are ways to watch a fight. */}
          <div className="hud-cam">
            {canUseWebGl() && (
              <div className="seg" role="group" aria-label="Map view">
                <button type="button" className={solid ? '' : 'is-on'} aria-pressed={!solid} onClick={() => setSolid(false)}>
                  Plan
                </button>
                <button
                  type="button"
                  className={solid ? 'is-on' : ''}
                  aria-pressed={solid}
                  aria-label="3D view"
                  title="Build on the 3D board. Right-drag to turn it, Q and E do the same."
                  onClick={() => setSolid(true)}
                >
                  3D
                </button>
              </div>
            )}
            <FloorPicker storeys={storeys} storey={storey} tokens={denizenTokens} onPick={setStorey} />
            <div className="hud-cam-row">
              <div className="seg">
                <button
                  type="button"
                  onClick={() => zoomBy(1 / 1.3)}
                  disabled={!solid && camera.scale <= 1}
                  aria-label="Zoom out"
                >
                  −
                </button>
                <button type="button" onClick={fitView} aria-label="Fit the whole map">
                  Fit
                </button>
                <button
                  type="button"
                  onClick={() => zoomBy(1.3)}
                  disabled={!solid && camera.scale >= closest(dungeon.width)}
                  aria-label="Zoom in"
                >
                  +
                </button>
              </div>
              {!solid && <span className="hud-zoom-n">{camera.scale.toFixed(1)}×</span>}
            </div>
          </div>

          {/* §79: no longer aria-hidden - the tool guidance changes with the
              brush, and role="status" announces the change instead of
              keeping the instructions from the people who cannot hover. */}
          <div className="hud-legend" role="status">
            {brush === 'monster'
              ? 'Click the map to stand the picked monster there · one per click'
              : brush === 'room' || brush === 'corridor'
              ? 'Drag from corner to corner · release to place it'
              : brush === 'side'
              ? 'Drag over a grid line, and along it · again for a door · again to clear'
              : brush === 'door'
                ? 'Click inside a room to place or remove a door'
                : brush === 'hidden'
                  ? 'Click a room to hide it from the battle map · click again to unhide'
                : brush === 'trap'
                  ? 'Click any square to arm a trap · click it again to disarm'
                : brush === 'flight'
                  ? `Click a square to join it to floor ${storey + 2 > storeys ? storey : storey + 2} · click again to take the stairs away`
                : brush === 'erase-arch'
                  ? 'Click a door, room or corridor to remove it'
                  : brush
                    ? 'Click or drag to paint · painting the same thing again removes it'
                    : 'Pick a tool to start building'}
            {' · '}
            {solid ? 'right-drag turns the board, wheel comes closer' : 'right-drag or wheel moves the camera'}
          </div>
        </div>

        {/*
          The brush rail: the screen's primary verb, so it gets the edge
          nearest the hand and stays put. Vertical because a painting tool
          belongs in a palette, and because a column costs the map less than
          a row - the drawing is wider than it is tall.
        */}
        <aside className="dgn-rail" aria-label="Terrain brushes">
          <h2 className="dgn-rail-title">Rooms</h2>
          {architecture.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`brush ${brush === b.id ? 'is-on' : ''}`}
              aria-pressed={brush === b.id}
              title={b.title}
              onClick={() => {
                setAnchor(null);
                setStretch(null);
                setBrush(brush === b.id ? null : b.id);
              }}
            >
              {b.label}
            </button>
          ))}
          {/*
            §81: the note rides with the tool rather than opening a dialog per
            trap. A DM arming six darts down a corridor types "poison dart, DC
            15 Dex, 2d4" once and clicks six times, which is the shape the
            work actually has.
          */}
          {brush === 'trap' && (
            <label className="dgn-note">
              <span>What it does</span>
              <input
                type="text"
                value={trapNote}
                placeholder="scything blade, DC 15 Dex"
                onChange={(e) => setTrapNote(e.target.value)}
              />
            </label>
          )}
          {/* §175: twenty-seven brushes are three drawers and not a list. */}
          {drawers.map(({ drawer, brushes }) => (
            <details key={drawer} className="dgn-drawer" open={drawer === 'Ground'}>
              <summary className="dgn-rail-title">{drawer}</summary>
              {brushes.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={`brush ${brush === b.id ? 'is-on' : ''}`}
                  aria-pressed={brush === b.id}
                  title={b.title}
                  onClick={() => setBrush(brush === b.id ? null : b.id)}
                >
                  {b.label}
                </button>
              ))}
            </details>
          ))}
          {/* §84: a way back for the drawing, in the rail with the tools that
              need one. A whole stroke is one step, because `record` coalesces
              the burst a drag lands. */}
          <div className="dgn-undo">
            <button
              type="button"
              className="btn btn-sm"
              disabled={!canUndo(history)}
              title="Undo the last change to this map (Ctrl+Z)"
              onClick={stepBack}
            >
              ↶ Undo
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!canRedo(history)}
              title="Put it back (Ctrl+Shift+Z)"
              onClick={stepForward}
            >
              ↷ Redo
            </button>
          </div>

          {(draft.terrain || draft.elevation) && (
            /* §76: this wore the brush costume, sitting in the rail styled
               like one more tool to try - and it erased every painted square
               and every raised floor on the first click, with no undo. Now
               it dresses as the destructive act it is, and asks first. */
            <ConfirmButton
              label="Clear all"
              confirmLabel="Really clear"
              className="dgn-clear"
              title="Erase all painted terrain and elevation"
              onConfirm={() => stepDraft({ ...draft, terrain: undefined, elevation: undefined })}
            />
          )}
        </aside>

        <aside className="dgn-side" aria-label="The dungeon">
          <section className="dgn-panel">
            <h2>The place</h2>
            <p className="dgn-note">
              Generated from a seed, so the same seed always gives the same map. Any text
              works — the name of the place is a better thing to write down than a number.
            </p>
            <label className="dgn-field">
              <span>Seed</span>
              <input
                type="text"
                aria-label="Map seed"
                value={draft.mapSeed}
                disabled={!!draft.layout}
                onChange={(e) => setDraft((prev) => ({ ...prev, mapSeed: e.target.value }))}
              />
            </label>
            <button
              className="btn btn-sm btn-primary dgn-wide"
              disabled={!!draft.layout}
              onClick={() => setDraft((prev) => ({ ...prev, mapSeed: randomSeed() }))}
            >
              Another one
            </button>
            <div className="dgn-pair">
              <label className="dgn-field">
                <span>Size</span>
                <select
                  aria-label="Map size"
                  disabled={!!draft.layout}
                  value={draft.mapSize}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, mapSize: e.target.value as MapSize }))
                  }
                >
                  {Object.entries(MAP_SIZES).map(([size, { width, height }]) => (
                    <option key={size} value={size}>
                      {`${size[0].toUpperCase()}${size.slice(1)} ${width}×${height}`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="dgn-field">
                <span>Rooms</span>
                <input
                  type="number"
                  min={0}
                  max={MOST_ROOMS}
                  aria-label="How many rooms — zero is a blank grid to build on"
                  disabled={!!draft.layout}
                  value={draft.mapRooms}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      mapRooms: Math.max(0, Math.min(MOST_ROOMS, Math.round(Number(e.target.value) || 0))),
                    }))
                  }
                />
              </label>
            </div>
            <p className="dgn-note">
              {draft.layout
                ? `Hand-built — ${dungeon.rooms.length} ${dungeon.rooms.length === 1 ? 'room' : 'rooms'}, yours to edit. The seed no longer applies.`
                : dungeon.rooms.length === 0
                  ? 'A blank grid — draw rooms with the Room tool, or paint floor square by square. Each square is 5 ft.'
                  : `${dungeon.rooms.length} rooms · each square is 5 ft. The first Room, Door or Erase stroke makes them yours to edit.`}
            </p>
            {draft.layout && (
              <button
                className="btn btn-sm dgn-wide"
                title="Drop the hand-built layout and let the seed generate again"
                onClick={() => {
                  // What stood on the other floors goes with them.
                  let ground = draft;
                  while ((ground.layout?.storeys ?? 1) > 1) ground = withoutLastStorey(ground);
                  stepDraft({ ...ground, layout: undefined, lights: undefined });
                }}
              >
                Back to the generator
              </button>
            )}
          </section>

          <section className="dgn-panel">
            <h2>Floors</h2>
            <p className="dgn-note">
              {storeys > 1
                ? `${storeys} floors, and you are drawing floor ${storey + 1}. Floor stairs join a square to the same square on the next one.`
                : 'One floor. Another can be the storey above or the level below.'}
            </p>
            {storeys < MAX_STOREYS && (
              <div className="dgn-pair">
                {draft.mapRooms > 0 && (
                  <button
                    className="btn btn-sm"
                    title="Laid out by the generator, with stairs to it already in"
                    onClick={() => buildStorey(true)}
                  >
                    Add a floor
                  </button>
                )}
                <button
                  className="btn btn-sm"
                  title="Open ground until you draw a room on it"
                  onClick={() => buildStorey(false)}
                >
                  Add an empty floor
                </button>
              </div>
            )}
            {storeys > 1 && (
              <ConfirmButton
                label={`Remove floor ${storeys}`}
                confirmLabel="Really remove"
                className="dgn-wide"
                title="The last floor, with everything on it"
                onConfirm={() => stepDraft(withoutLastStorey(draft))}
              />
            )}
          </section>

          <section className="dgn-panel">
            <h2>{storeys > 1 ? `Picture for floor ${storey + 1}` : 'Picture'}</h2>
            <input
              ref={chooser}
              type="file"
              accept={`image/*,${FOREIGN}`}
              hidden
              aria-label="Choose a map picture"
              onChange={(e) => {
                void layArt(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {lying ? (
              <>
                <div className="dgn-pair dgn-trio">
                  {(
                    [
                      ['w', 'Across', 'How many squares wide the picture is', 1],
                      ['x', 'Right', 'Squares to the right', 0.1],
                      ['y', 'Down', 'Squares down', 0.1],
                    ] as const
                  ).map(([field, label, says, step]) => (
                    <label key={field} className="dgn-field">
                      <span>{label}</span>
                      <input
                        type="number"
                        step={step}
                        aria-label={says}
                        value={field === 'x' ? Math.round((lying.x - storey * STOREY) * 100) / 100 : lying[field]}
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          if (e.target.value !== '' && Number.isFinite(value)) moveArt({ [field]: field === 'x' ? value + storey * STOREY : value });
                        }}
                      />
                    </label>
                  ))}
                </div>
                <p className="dgn-note">
                  {pictureOf(lying.id)
                    ? 'Set Across until the grid sits on the picture’s own. Then paint Wall over its walls: that is what blocks sight and steps, and what stands up in 3D. With the fog on, players are only sent the parts they have found.'
                    : 'The picture is not on this device. It stays where it was added, or comes back with a full backup.'}
                </p>
                <div className="dgn-pair">
                  <button className="btn btn-sm" onClick={() => chooser.current?.click()}>
                    Replace
                  </button>
                  <button className="btn btn-sm" onClick={() => stepDraft({ ...draft, art: layPicture(draft.art, storey) })}>
                    Remove
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="dgn-note">
                  Lay a battle map you already have under {storeys > 1 ? 'this floor' : 'the grid'}. It stays on this
                  device. A Universal VTT file (.dd2vtt, .uvtt) brings its walls, doors and lights too.
                </p>
                <button className="btn btn-sm dgn-wide" onClick={() => chooser.current?.click()}>
                  Add a picture
                </button>
              </>
            )}
            {!!draft.lights?.length && (
              <div className="dgn-pair">
                <p className="dgn-note">
                  {draft.lights.length} {draft.lights.length === 1 ? 'light' : 'lights'} burning here.
                </p>
                <button className="btn btn-sm" onClick={() => stepDraft({ ...draft, lights: undefined })}>
                  Remove lights
                </button>
              </div>
            )}
            {artNote && (
              <p className="dgn-note" role="status">
                {artNote}
              </p>
            )}
          </section>

          <SlabPanel map={draft} floor={storey} onLay={layBuild} />

          <section className="dgn-panel">
            <h2>Denizens</h2>
            <p className="dgn-note">
              The monsters that live here, saved with the place. Pick one, then click the
              map to stand it on a square — or add it as a wanderer, placed with the rest
              when the battle deploys.
            </p>
            <label className="dgn-field">
              <span>Monster</span>
              <input
                type="text"
                aria-label="Search monsters"
                placeholder="goblin"
                value={monsterQuery}
                onChange={(e) => setMonsterQuery(e.target.value)}
              />
            </label>
            {monsterQuery.trim() && (
              <ul className="dgn-list">
                {searchMonsters(monsters, monsterQuery).slice(0, 6).map((m) => (
                  <li key={m.id}>
                    <b>{m.name}</b>
                    <span className="dgn-row-actions">
                      <button
                        className={`btn btn-sm ${stamp === m.id && brush === 'monster' ? 'btn-primary' : ''}`}
                        aria-pressed={stamp === m.id && brush === 'monster'}
                        title="Arm the stamp, then click the map to place one per click"
                        onClick={() => {
                          setAnchor(null);
                          setStretch(null);
                          if (stamp === m.id && brush === 'monster') {
                            setBrush(null);
                            setStamp(null);
                          } else {
                            setStamp(m.id);
                            setBrush('monster');
                          }
                        }}
                      >
                        Place
                      </button>
                      <button
                        className="btn btn-sm"
                        title="A wanderer: loaded off-map, scattered across the rooms when the battle deploys"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            denizens: [...(prev.denizens ?? []), { monsterId: m.id }],
                          }))
                        }
                      >
                        Wander
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {(draft.denizens ?? []).length > 0 && (
              <ul className="dgn-list">
                {(draft.denizens ?? []).map((d, index) => (
                  <li key={index}>
                    <b>{monstersById.get(d.monsterId)?.name ?? d.monsterId}</b>
                    <span className="dgn-meta">
                      {d.at ? `standing at ${placeShort(d.at)}` : 'wandering — placed on deploy'}
                    </span>
                    <span className="dgn-row-actions">
                      <button
                        className="btn btn-sm"
                        aria-label={`Remove this ${monstersById.get(d.monsterId)?.name ?? d.monsterId}`}
                        onClick={() =>
                          setDraft((prev) => {
                            const denizens = (prev.denizens ?? []).filter((_, i) => i !== index);
                            return { ...prev, denizens: denizens.length ? denizens : undefined };
                          })
                        }
                      >
                        Remove
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="dgn-panel">
            <h2>Starter maps</h2>
            <ul className="dgn-list">
              {STARTER_DUNGEONS.map(({ id, name: title, map }) => (
                <li key={id}>
                  <b>{title}</b>
                  <span className="dgn-row-actions">
                    <button className="btn btn-sm" onClick={() => {
                      stepDraft(map);
                      setName(title);
                      setStorey(0);
                      setCamera(WHOLE_MAP);
                    }}>
                      Edit {title}
                    </button>
                    {onBattle && (
                      <>
                        <button className="btn btn-sm btn-primary" aria-label={`Use ${title} in a battle`} onClick={() => onBattle(id)}>Use in a battle</button>
                        <button className="btn btn-sm" aria-label={`Begin a delve into ${title}`} onClick={() => onBattle(id, true)}>Begin a delve</button>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="dgn-panel">
            <h2>Saved dungeons</h2>
            <p className="dgn-note">
              Named places, kept for the table. The battle screen loads them from its own
              picker.
            </p>
            <label className="dgn-field">
              <span>Name</span>
              <input
                type="text"
                aria-label="Name this dungeon"
                placeholder="the sunken abbey"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button
              className="btn btn-sm btn-primary dgn-wide"
              disabled={!name.trim()}
              onClick={() => {
                setLibrary(putDungeon(library, name.trim(), draft));
                setJustSaved(true);
                setTimeout(() => setJustSaved(false), 2500);
              }}
            >
              {justSaved ? 'Saved' : 'Save this map'}
            </button>
            {library.length === 0 ? (
              <p className="dgn-note">Nothing saved yet. Build a place and name it.</p>
            ) : (
              <ul className="dgn-list">
                {library.map((saved) => (
                  <li key={saved.id}>
                    <b>{saved.name}</b>
                    <span className="dgn-meta">
                      {saved.map.layout
                        ? `hand-built · ${saved.map.layout.rooms.length} rooms · ${saved.map.mapSize}`
                        : `seed ${saved.map.mapSeed} · ${saved.map.mapSize} · ${saved.map.mapRooms} rooms`}
                      {saved.map.denizens?.length
                        ? ` · ${saved.map.denizens.length} ${saved.map.denizens.length === 1 ? 'denizen' : 'denizens'}`
                        : ''}
                    </span>
                    <span className="dgn-row-actions">
                      <button
                        className="btn btn-sm"
                        aria-label={`Open ${saved.name}`}
                        title="Bring this dungeon back onto the drawing board"
                        onClick={() => {
                          setDraft(saved.map);
                          setName(saved.name);
                          // A different map is a different board: keep the
                          // camera honest rather than pointing it at squares
                          // the new place may not have.
                          setCamera(WHOLE_MAP);
                        }}
                      >
                        Open
                      </button>
                      {onBattle && (
                        <button
                          className="btn btn-sm btn-primary"
                          aria-label={`Use ${saved.name} in a battle`}
                          title="Open the battle screen with this map loaded"
                          onClick={() => onBattle(saved.id)}
                        >
                          Use in a battle
                        </button>
                      )}
                      {/* §90: the same door, entered as a run - fog down,
                          the denizens waiting, the party at the entrance,
                          and the chronicle taking notes. */}
                      {onBattle && (
                        <button
                          className="btn btn-sm"
                          aria-label={`Begin a delve into ${saved.name}`}
                          title="Enter under fog of war: rooms wake as they are found, and the run is chronicled"
                          onClick={() => onBattle(saved.id, true)}
                        >
                          Begin a delve
                        </button>
                      )}
                      {/* §76: asked-for, like a character's delete always
                          was. A saved dungeon can be hours of drawing. */}
                      <ConfirmButton
                        label="Delete"
                        confirmLabel="Really delete"
                        ariaLabel={`Delete ${saved.name}`}
                        onConfirm={() => setLibrary(removeDungeon(library, saved.id))}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
