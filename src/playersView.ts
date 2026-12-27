import { corridorSquares, dungeonFrom, hydrateLayout, MAP_SIZES } from './engine/dungeon';
import type { Corridor, Dungeon, DungeonLayout, MapSize } from './engine/dungeon';
import { cannotAct, mayApproach } from './engine/advantage';
import { edgesOf, knownStretches } from './engine/edges';
import type { Stretch } from './engine/edges';
import type { LightLevel } from './engine/light';
import { squaresOf, stairsFrom, storeyOf } from './engine/storeys';
import type { Extent } from './engine/storeys';
import type { SightContext } from './engine/sight';
import { conditionsOf, sourcesOf } from './fightFacts';
import type { FightView } from './fightFacts';
import { walkPlanFor } from './fightMovement';
import type { WalkPlan } from './fightMovement';
import { currentCombatant, isRunning, sortCombatants, turnKeyOf } from './encounter';
import type { Combatant, EncounterState, Square } from './encounter';
import type { Roster } from './storage';
import { waysHere } from './ways';
import { hydrateElevation, hydrateTerrain, keyOf } from './terrain';
import type { ElevationMap, TerrainMap } from './terrain';
import { packSquares, packValues, unpackSquares, unpackValues } from './squares';
import { zoneSquares } from './zones';
import type { MapZone } from './components/mapContract';
import type { Token } from './components/DungeonMap';
import { mapNameOf } from './mapArt';
import type { FoundArt } from './mapArt';
import { readTold, readTurn } from './seatTurn';
import type { SeatTurn, Told } from './seatTurn';
import { isInkAsk, lineKnown, readInk } from './ink';
import type { InkAsk, Stroke } from './ink';
import { forSeats, readQuestions } from './seatReactions';
import type { SeatQuestion } from './seatReactions';

/**
 * §170: the fight as the players may know it.
 *
 * Until now a table broadcast the DM's whole roster and trusted the seat not
 * to draw the secret parts. That was tolerable while the seat had no map.
 * With one, a hidden room is a line in a phone's memory away from being
 * found, so the secrets are taken out here, before anything is sent.
 *
 * **It is built up, never cut down.** `encounterFor` names the fields that
 * travel and nothing else does, so a field added to `EncounterState` next
 * month is private until somebody decides otherwise. Deleting the known
 * secrets from a copy would get that backwards.
 *
 * The line is drawn at what the *party* knows, because one message goes to
 * every phone at the table. What one character sees of that is worked out
 * here too, on the true map, and sent as `eyes`.
 *
 * §218: a DM may have each player keep a map of their own. The message is the
 * same one, with every character's map in it, and `ownBoard` cuts it down on
 * the phone. That keeps a player from seeing what a friend has found. It does
 * not keep it out of the phone, and nothing in it was ever the DM's secret.
 */

/** The board one seat draws. Everything in it is already public. */
export interface PlayersBoard {
  size: MapSize;
  /** The rooms and halls they have found - never the seed, which would let
      a phone generate the rest. */
  layout: DungeonLayout;
  terrain: TerrainMap;
  elevation: ElevationMap;
  sprung: string[];
  /** §190: ways out they have found. Where one goes is the DM's to say. */
  ways?: Square[];
  gloom: Record<string, Exclude<LightLevel, 'bright'>>;
  zones: MapZone[];
  tokens: Token[];
  /** Packed square sets; null with the fog off. See `packSquares`. */
  fog: { visible: string; explored: string } | null;
  /** What each character sees with their own eyes, by roster id. Fog only. */
  eyes: Record<string, string>;
  /** §218: what each character has seen, by roster id. Only when the players
      keep maps of their own; then a seat draws `ownBoard` and nothing else. */
  own?: Record<string, string>;
  /** Where the character who is up may still walk, priced on the true map. */
  steps: { combatantId: string; tiles: Step[] } | null;
  /** Whether the DM lets players play their own turns, walking included. */
  moves: boolean;
  /** §175: which picture lies under this map. Its pieces come apart. */
  art?: string;
  /** §173: what the character who is up can do besides walk. */
  turn?: SeatTurn | null;
  /** §173: what the last thing a player asked for came to, while that turn lasts. */
  told?: Told | null;
  /** §229: what is coming down. */
  weather?: string;
  /** §227: lines drawn on ground they know. */
  drawings?: Stroke[];
  /** §196: reactions somebody is being asked about on another's turn. */
  asks?: SeatQuestion[];
}

export interface Step {
  at: Square;
  dash?: boolean;
}

export interface PlayersView {
  roster: Roster;
  board: PlayersBoard;
  /** §175: the picture and what they have found of it. Never sent as it is:
      the pieces are cut from it on this device. */
  art?: FoundArt;
  /** §216: the faces of the tokens on the board, by the name each token gives.
      Not sent as it is either: `faceSender` makes them small. */
  faces: Record<string, string>;
}

// --------------------------------------------------------------- the place

/** A hall's explored stretches, as halls of their own. */
function knownRuns(corridor: Corridor, known: ReadonlySet<string>): Corridor[] {
  const runs: Corridor[] = [];
  let run: Square[] = [];
  const close = () => {
    if (run.length) runs.push({ points: [run[0], run[run.length - 1], run[run.length - 1]] });
    run = [];
  };
  for (const at of corridorSquares(corridor)) {
    if (!known.has(keyOf(at))) {
      close();
      continue;
    }
    // Straight pieces only, so the middle of a run never needs an elbow.
    const first = run[0];
    if (first && at.x !== first.x && at.y !== first.y) {
      const corner = run[run.length - 1];
      close();
      run = [corner];
    }
    run.push(at);
  }
  close();
  return runs;
}

/**
 * §178: what the party has found, and the far end of every staircase in it.
 *
 * Seeing stairs is knowing they go somewhere. Without the landing nobody
 * could be offered the first step onto a storey nobody has been to.
 */
export function withLandings(
  found: Iterable<string>,
  flights: Dungeon['flights'],
): Set<string> {
  const known = new Set(found);
  for (const f of flights ?? []) {
    const ends = [f, ...stairsFrom([f], f)].map(keyOf);
    if (ends.some((end) => known.has(end))) for (const end of ends) known.add(end);
  }
  return known;
}

/**
 * §218: what the players may see now, as far as this one goes: the party's
 * sight, or their own when they keep maps of their own. Null with the fog off.
 */
export const seenFor = (
  encounter: EncounterState,
  each: ReadonlyMap<string, Set<string>> | null,
  party: Set<string> | null,
  rosterId: string,
): Set<string> | null => (encounter.apart && each ? each.get(rosterId) ?? new Set() : party);

/** §218: the ground this one knows, given what `seenFor` says they see now. */
export function knownFor(
  encounter: EncounterState,
  dungeon: Dungeon,
  seen: ReadonlySet<string> | null,
  rosterId: string,
): Set<string> | null {
  if (!seen) return null;
  const found = encounter.apart
    ? unpackSquares(encounter.mapped?.[rosterId] ?? '', dungeon)
    : encounter.explored ?? [];
  return withLandings([...found, ...seen], dungeon.flights);
}

/** §178: no more storeys than they know of, or a phone would say how deep the
    place goes. */
function knownStoreys(
  dungeon: Dungeon,
  known: ReadonlySet<string> | null,
): Pick<DungeonLayout, 'storeys' | 'flights'> {
  const flights = (dungeon.flights ?? []).filter((f) => !known || known.has(keyOf(f)));
  let storeys = dungeon.storeys ?? 1;
  if (known) {
    let last = 0;
    for (const key of known) last = Math.max(last, storeyOf({ x: Number(key.slice(0, key.indexOf(','))) }));
    storeys = Math.min(storeys, last + 1);
  }
  return storeys > 1 ? { storeys, flights: flights.map(({ x, y }) => ({ x, y })) } : {};
}

/**
 * The architecture as far as it has been explored, or all of it with the fog
 * off. `dungeon` is the one with secret rooms already taken out.
 *
 * A half-seen room is cut to the part that was seen: its true size is
 * exactly what the party has not found out.
 */
export function knownLayout(
  dungeon: Dungeon,
  known: ReadonlySet<string> | null,
  sprung: readonly string[],
): DungeonLayout {
  const isKnown = (at: Square) => !known || known.has(keyOf(at));
  const rooms = dungeon.rooms.flatMap(({ id, x, y, w, h }) => {
    if (!known) return [{ id, x, y, w, h }];
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        if (!known.has(keyOf({ x: i, y: j }))) continue;
        x0 = Math.min(x0, i);
        y0 = Math.min(y0, j);
        x1 = Math.max(x1, i);
        y1 = Math.max(y1, j);
      }
    }
    return x1 < x0 ? [] : [{ id, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }];
  });
  return {
    rooms,
    corridors: known
      ? dungeon.corridors.flatMap((c) => knownRuns(c, known))
      : dungeon.corridors.map((c) => ({ points: c.points })),
    doors: dungeon.doors.filter(isKnown).map(({ x, y, locked }) => ({ x, y, locked })),
    ...knownStoreys(dungeon, known),
    // §219: a wall is found from either side of it, a door all at once.
    ...edgesOf({
      walls: knownStretches(dungeon.walls, isKnown),
      // §220: that one is locked is for whoever tries it to find out.
      gates: dungeon.gates
        ?.filter((gate) => knownStretches([gate], isKnown).length)
        .map((gate) => ({ ...gate, locked: false })),
    }),
    // Sprung ones only, and without the note: that is the DM's to read out.
    traps: dungeon.traps
      .filter((t) => sprung.includes(keyOf(t)) && isKnown(t))
      .map(({ x, y }) => ({ x, y })),
  };
}

const only = <T>(map: Record<string, T> | undefined, known: ReadonlySet<string> | null) =>
  Object.fromEntries(Object.entries(map ?? {}).filter(([key]) => !known || known.has(key)));

// --------------------------------------------------------------- the people

/** Whether the players know this one is there. */
export function isKnownTo(c: Combatant, visible: ReadonlySet<string> | null): boolean {
  if (c.kind === 'character') return true;
  if (c.hidden !== undefined) return false;
  if (visible) return !!c.at && visible.has(keyOf(c.at));
  // No fog: what is on the board is on the board. Waiting off it asleep is not.
  return !c.dormant || !!c.at;
}

/** The fight with nothing in it the party has not earned. */
export function encounterFor(
  encounter: EncounterState,
  visible: ReadonlySet<string> | null,
): EncounterState {
  const active = currentCombatant(encounter);
  const combatants = encounter.combatants
    .filter((c) => isKnownTo(c, visible))
    .map((c): Combatant => {
      if (c.kind === 'character') return c;
      const { kind, id, monsterId, label, initiative, tieBreak, conditions, at } = c;
      return {
        kind,
        id,
        monsterId,
        label,
        initiative,
        tieBreak,
        conditions,
        at,
        // Hurt, badly hurt or down is what a player can see. The number is not.
        hp: c.hp <= 0 ? 0 : c.hp <= c.maxHp / 2 ? 1 : 2,
        maxHp: 2,
      };
    });
  return {
    combatants,
    // -1 while somebody unseen is up: "nobody you know of".
    turnIndex: active ? sortCombatants(combatants).findIndex((c) => c.id === active.id) : -1,
    round: encounter.round,
    nextSeq: 1,
  };
}

/** §216: made up here, so that a face's name says nothing about whose it is. */
const faceNames = new Map<string, string>();
function faceName(src: string): string {
  const name = faceNames.get(src) ?? Math.random().toString(36).slice(2, 12);
  faceNames.set(src, name);
  return name;
}

function tokenFor(token: Token, visible: ReadonlySet<string> | null, label?: string): Token {
  const seen = (at: Square) => !visible || visible.has(keyOf(at));
  const { odds: _odds, targetable: _targetable, portrait, figure, miniSource: _source, ...rest } = token;
  return {
    ...rest,
    // The DM's title carries hit points.
    title: label ?? token.title,
    ...(portrait && { face: faceName(portrait) }),
    ...(figure && { shape: faceName(figure) }),
    // A route starts and passes where nobody was looking.
    walk: token.walk?.route.every(seen) ? token.walk : undefined,
    lunge: token.lunge && seen(token.lunge.toward) ? token.lunge : undefined,
  };
}

/** A zone as far as it is in sight, or nothing. */
function zoneFor(zone: MapZone, visible: ReadonlySet<string> | null): MapZone[] {
  const squares = zone.squares.filter((at) => !visible || visible.has(keyOf(at)));
  if (!squares.length) return [];
  const seen = squares.some((at) => keyOf(at) === keyOf(zone.origin));
  return [{ ...zone, origin: seen ? zone.origin : squares[0], squares }];
}

// --------------------------------------------------------------- the walk

/**
 * Where this character may walk this turn, as tiles.
 *
 * The one answer for both ends: the board lights these, and the DM's screen
 * accepts exactly these. Unseen creatures do not take part, or a gap in the
 * lit tiles would give one away - the DM's screen refuses that step instead.
 */
export function stepsFor(
  view: FightView,
  c: Combatant,
  plan: WalkPlan,
  known: ReadonlySet<string> | null,
  visible: ReadonlySet<string> | null,
): Step[] {
  if (!plan.walk || !c.at) return [];
  const conditions = conditionsOf(view, c);
  const play =
    c.kind === 'character'
      ? view.roster.entries.find((e) => e.id === c.rosterId)?.play
      : undefined;
  // A Dash is an action, so it takes one that has not been spent.
  const most = play?.turn.action || cannotAct(conditions) ? plan.budget.base : plan.budget.dash;
  const others = view.encounter.combatants.filter((o) => o.id !== c.id && isKnownTo(o, visible));
  const taken = new Set(others.filter((o) => o.at).map((o) => keyOf(o.at!)));
  const mover = { conditions, conditionSources: sourcesOf(view, c) };
  const sourceAt = (id: string) => view.encounter.combatants.find((o) => o.id === id)?.at;
  const out: Step[] = [];
  for (const key of plan.walk.cost.keys()) {
    if (taken.has(key) || key === keyOf(c.at) || (known && !known.has(key))) continue;
    const choice = plan.routeTo(key);
    if (!choice || choice.cost > most) continue;
    const [x, y] = key.split(',').map(Number);
    if (!mayApproach(mover, c.at, { x, y }, sourceAt)) continue;
    out.push(choice.cost <= plan.budget.base ? { at: { x, y } } : { at: { x, y }, dash: true });
  }
  return out;
}

// --------------------------------------------------------------- the whole

export function playersView({
  view,
  sight,
  visible,
  each,
  gloom,
  tokens,
  moves,
  secret,
  turn = null,
  told = null,
  asks = null,
}: {
  view: FightView;
  /** The true ground, secret rooms already out. */
  sight: SightContext;
  /** What the party sees now, or null with the fog off. */
  visible: Set<string> | null;
  /** What each of them sees, by roster id. */
  each: ReadonlyMap<string, Set<string>> | null;
  gloom: PlayersBoard['gloom'];
  /** The DM's own tokens. Filtered again here rather than trusted. */
  tokens: Token[];
  moves: boolean;
  /** §175: squares of rooms nobody has found, which a picture would show. */
  secret?: ReadonlySet<string>;
  turn?: SeatTurn | null;
  told?: Told | null;
  asks?: SeatQuestion[] | null;
}): PlayersView {
  const { encounter, roster } = view;
  const { width, height } = sight.dungeon;
  const known = visible
    ? withLandings([...(encounter.explored ?? []), ...visible], sight.dungeon.flights)
    : null;
  const byId = new Map(encounter.combatants.map((c) => [c.id, c]));

  const layout = knownLayout(sight.dungeon, known, encounter.sprung ?? []);
  const size: Extent = { width, height, storeys: layout.storeys };
  const eyes: Record<string, string> = {};
  for (const [id, seen] of each ?? []) eyes[id] = packSquares(seen, size);
  let own: PlayersBoard['own'];
  if (each && encounter.apart) {
    own = {};
    for (const c of encounter.combatants) {
      if (c.kind !== 'character') continue;
      // Somebody who is down sees nothing, but knows where they lie.
      if (!eyes[c.rosterId] && c.at) eyes[c.rosterId] = packSquares([keyOf(c.at)], size);
      const seen = seenFor(encounter, each, visible, c.rosterId);
      own[c.rosterId] = packSquares(knownFor(encounter, sight.dungeon, seen, c.rosterId)!, size);
    }
  }

  const art = encounter.mapArt;
  const found = new Set<string>();
  for (const at of art ? squaresOf(sight.dungeon) : []) {
    const key = keyOf(at);
    if ((!known || known.has(key)) && !secret?.has(key)) found.add(key);
  }

  const ways = waysHere(roster).flatMap(({ at }) =>
    at && (!known || known.has(keyOf(at))) && !secret?.has(keyOf(at)) ? [{ x: at.x, y: at.y }] : [],
  );

  const shown = tokens.filter(({ id }) => {
    const c = byId.get(id);
    return c && isKnownTo(c, visible);
  });

  const active = currentCombatant(encounter);
  const walker = moves && active?.kind === 'character' && active.at ? active : null;
  const walkerSees = walker && seenFor(encounter, each, visible, walker.rosterId);

  // A player's own line over a room the DM hid says nothing: they did not
  // know. Holding it back would tell them.
  const drawings = encounter.drawings?.filter((s) => lineKnown(s.line, known, s.from === null ? secret : undefined));

  return {
    // Built up like the rest: §189 put every other map on the roster.
    roster: { entries: roster.entries, activeId: roster.activeId, encounter: encounterFor(encounter, visible) },
    ...(art && { art: { art, squares: found } }),
    // Minis after the pictures, which are smaller and get there sooner.
    faces: Object.fromEntries(
      [...shown.map((t) => t.portrait), ...shown.map((t) => t.figure)].flatMap((src) => (src ? [[faceName(src), src]] : [])),
    ),
    board: {
      ...(art && { art: mapNameOf(art) }),
      size: encounter.mapSize ?? 'medium',
      layout,
      terrain: only(encounter.terrain, known),
      elevation: only(encounter.elevation, known),
      sprung: (encounter.sprung ?? []).filter((key) => !known || known.has(key)),
      ...(ways.length && { ways }),
      ...(drawings?.length && { drawings }),
      weather: encounter.weather,
      gloom: only(gloom, known),
      zones: (encounter.zones ?? []).flatMap((zone) =>
        zoneFor({ id: zone.id, label: zone.label, tint: zone.tint, origin: zone.at, squares: zoneSquares(zone) }, visible),
      ),
      tokens: shown.map((token) => {
        const c = byId.get(token.id)!;
        return tokenFor(token, visible, c.kind === 'monster' ? c.label : undefined);
      }),
      fog:
        visible && known
          ? { visible: packSquares(visible, size), explored: packSquares(known, size) }
          : null,
      eyes,
      ...(own && { own }),
      steps: walker
        ? {
            combatantId: walker.id,
            tiles: stepsFor(
              view,
              walker,
              walkPlanFor(view, sight, walker, encounter.zones),
              knownFor(encounter, sight.dungeon, walkerSees, walker.rosterId),
              walkerSees,
            ),
          }
        : null,
      moves,
      turn: moves ? turn : null,
      /* §196: a reaction is told on a monster's turn, whose key would name a
         monster they may not know of. */
      told: told && told.turn === turnKeyOf(encounter) ? { ...told, turn: turn?.key ?? told.id } : null,
      ...(moves && asks?.length && { asks: forSeats(asks) }),
    },
  };
}

// ------------------------------------------------------- one player's share

/** How much ground a board covers, for reading its square sets. */
const extentOf = (board: PlayersBoard): Extent => ({
  ...MAP_SIZES[board.size],
  storeys: board.layout.storeys,
});

/**
 * §218: the board as one character knows it, by the rules that made the
 * party's. The same board when they share a map.
 */
export function ownBoard(board: PlayersBoard, rosterId: string | null): PlayersBoard {
  if (!board.own || !board.fog || rosterId === null) return board;
  const size = extentOf(board);
  const known = unpackSquares(board.own[rosterId] ?? '', size);
  const visible = unpackSquares(board.eyes[rosterId] ?? '', size);
  const layout = knownLayout(boardDungeon(board), known, board.sprung);
  const cut = { ...size, storeys: layout.storeys };
  const sees = packSquares(visible, cut);
  const has = packSquares(known, cut);
  return {
    ...board,
    layout,
    terrain: only(board.terrain, known),
    elevation: only(board.elevation, known),
    sprung: board.sprung.filter((key) => known.has(key)),
    ways: board.ways?.filter((at) => known.has(keyOf(at))),
    drawings: board.drawings?.filter((s) => lineKnown(s.line, known)),
    gloom: only(board.gloom, known),
    zones: board.zones.flatMap((zone) => zoneFor(zone, visible)),
    tokens: board.tokens.filter((t) => visible.has(keyOf(t.at))).map((t) => tokenFor(t, visible)),
    fog: { visible: sees, explored: has },
    eyes: { [rosterId]: sees },
    own: { [rosterId]: has },
  };
}

/** §218: and the turn order beside it, which would name what they cannot see. */
export const ownFight = (board: PlayersBoard | null, encounter: EncounterState): EncounterState =>
  board?.own && board.fog
    ? encounterFor(encounter, unpackSquares(board.fog.visible, extentOf(board)))
    : encounter;

// ------------------------------------------------------------- a step asked

/** A player asking to walk their own character somewhere. */
export interface StepAsk {
  rosterId: string;
  to: Square;
  /** §220: a door beside them to open or shut, and `to` is where they stand. */
  door?: Stretch;
  /** §227: a line to draw or to rub out, and nobody walks. `to` is where they
      stand, so a DM's screen from before this has nothing to do. */
  draw?: InkAsk;
}

/** Who a step is for, or why it cannot be taken. The ground is the caller's. */
export function whoSteps(
  encounter: EncounterState,
  ask: StepAsk,
  moves: boolean,
): { mover: Combatant } | { why: string } {
  if (!moves) return { why: 'The DM is moving the tokens just now.' };
  const mover = encounter.combatants.find(
    (c) => c.kind === 'character' && c.rosterId === ask.rosterId,
  );
  if (!mover?.at) return { why: 'You are not on the map yet.' };
  if (isRunning(encounter) && currentCombatant(encounter)?.id !== mover.id) {
    return { why: 'It is not your turn.' };
  }
  return { mover };
}

// ----------------------------------------------------------- off the wire

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isSquare = (v: unknown): v is Square =>
  isObject(v) && Number.isInteger(v.x) && Number.isInteger(v.y);
const listOf = <T>(v: unknown, is: (one: unknown) => one is T): T[] =>
  Array.isArray(v) ? v.filter(is) : [];
const isText = (v: unknown): v is string => typeof v === 'string';

export const isStepAsk = (v: unknown): v is StepAsk =>
  isObject(v) && isText(v.rosterId) && isSquare(v.to) && (v.door === undefined || isStretch(v.door)) && (v.draw === undefined || isInkAsk(v.draw));

const isStretch = (v: unknown): v is Stretch =>
  isObject(v) && [v.x, v.y, v.w, v.h].every(Number.isInteger);

const isToken = (v: unknown): v is Token =>
  isObject(v) &&
  isText(v.id) &&
  isText(v.label) &&
  isText(v.title) &&
  isSquare(v.at) &&
  (v.kind === 'character' || v.kind === 'monster') &&
  (v.face === undefined || isText(v.face)) &&
  (v.shape === undefined || isText(v.shape)) &&
  (v.conditions === undefined || (Array.isArray(v.conditions) && v.conditions.every(isObject))) &&
  (v.beast === undefined || (isObject(v.beast) && Array.isArray(v.beast.primary))) &&
  (v.walk === undefined ||
    (isObject(v.walk) && Array.isArray(v.walk.route) && v.walk.route.every(isSquare))) &&
  (v.lunge === undefined || (isObject(v.lunge) && isSquare(v.lunge.toward)));

const isZone = (v: unknown): v is MapZone =>
  isObject(v) &&
  isText(v.id) &&
  isText(v.label) &&
  Number.isInteger(v.tint) &&
  isSquare(v.origin) &&
  Array.isArray(v.squares) &&
  v.squares.every(isSquare);

/** Squares with something to say, past which a board is packed to be sent. */
const PLENTY = 6000;

/**
 * §224: the board as it goes over the wire. Spelled out square by square, eight
 * floors of a giant map are more than a relay will carry. A small one goes as
 * it always has, because an app from before this section can read no other.
 */
export function boardToSend(board: PlayersBoard): PlayersBoard & { packed?: Record<string, unknown> } {
  const { terrain, elevation, gloom } = board;
  const said = [terrain, elevation, gloom].reduce((n, map) => n + Object.keys(map).length, 0);
  if (said <= PLENTY) return board;
  const size = extentOf(board);
  return {
    ...board,
    terrain: {},
    elevation: {},
    gloom: {},
    packed: { terrain: packValues(terrain, size), elevation: packValues(elevation, size), gloom: packValues(gloom, size) },
  };
}

/** §118's rule: what a stranger could have sent is read, not believed. */
export function readBoard(raw: unknown): PlayersBoard | null {
  if (!isObject(raw)) return null;
  const size = raw.size as MapSize;
  const layout = hydrateLayout(raw.layout);
  if (!isText(size) || !Object.hasOwn(MAP_SIZES, size) || !layout) return null;
  const extent = { ...MAP_SIZES[size], storeys: layout.storeys };
  const packed = isObject(raw.packed) ? raw.packed : null;
  const spelled = (field: 'terrain' | 'elevation' | 'gloom') => (packed ? unpackValues(packed[field], extent) : raw[field]);
  const gloom = spelled('gloom');
  const steps = isObject(raw.steps) ? raw.steps : null;
  const fog = isObject(raw.fog) ? raw.fog : null;
  return {
    size,
    layout,
    terrain: hydrateTerrain(spelled('terrain')) ?? {},
    elevation: hydrateElevation(spelled('elevation')) ?? {},
    sprung: listOf(raw.sprung, isText),
    ways: listOf(raw.ways, isSquare),
    drawings: readInk(raw.drawings),
    ...(isText(raw.weather) && { weather: raw.weather }),
    gloom: Object.fromEntries(
      Object.entries(isObject(gloom) ? gloom : {}).filter(([, level]) =>
        ['dim', 'dark', 'magical-dark'].includes(level as string),
      ),
    ) as PlayersBoard['gloom'],
    zones: listOf(raw.zones, isZone),
    // An address in a token would be fetched. Faces come by themselves (§216).
    tokens: listOf(raw.tokens, isToken).map(({ portrait: _portrait, figure: _figure, miniSource: _source, ...token }) => token),
    fog:
      fog && isText(fog.visible) && isText(fog.explored)
        ? { visible: fog.visible, explored: fog.explored }
        : null,
    eyes: Object.fromEntries(
      Object.entries(isObject(raw.eyes) ? raw.eyes : {}).filter(([, seen]) => isText(seen)),
    ) as PlayersBoard['eyes'],
    ...(isObject(raw.own) && {
      own: Object.fromEntries(Object.entries(raw.own).filter(([, seen]) => isText(seen))) as PlayersBoard['eyes'],
    }),
    steps:
      steps && isText(steps.combatantId)
        ? {
            combatantId: steps.combatantId,
            tiles: listOf(steps.tiles, (t): t is Step => isObject(t) && isSquare(t.at)),
          }
        : null,
    moves: raw.moves === true,
    ...(isText(raw.art) && { art: raw.art }),
    turn: readTurn(raw.turn),
    told: readTold(raw.told),
    asks: readQuestions(raw.asks),
  };
}

/** The place as a dungeon the renderers can draw. */
export const boardDungeon = (board: Pick<PlayersBoard, 'size' | 'layout'>): Dungeon =>
  dungeonFrom('the table', board.size, 0, board.layout);
