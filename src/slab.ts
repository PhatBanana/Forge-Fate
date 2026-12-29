import { MAP_SIZES } from './engine/dungeon';
import type { DungeonLayout, Room, Trap } from './engine/dungeon';
import { squaresOfSide, stretchesOf } from './engine/edges';
import type { Gate, Stretch } from './engine/edges';
import { LIGHT_KINDS } from './engine/light';
import { MAX_STOREYS, STOREY, storeyOf } from './engine/storeys';
import type { DungeonMapFields, FixedLight } from './dungeons';
import { layPicture } from './mapArt';
import { sizeFor } from './mapArtTake';
import { guessed, phaseOf } from './slabText';
import type { Asset, Catalogue, Piece } from './slabText';
import { ELEVATION_MAX, ELEVATION_MIN, TERRAIN_BY_KIND, keyOf, squareOf } from './terrain';
import type { TerrainKind, TerrainMap } from './terrain';
import { crossed, nearest } from './uvtt';

/**
 * §222: a TaleSpire build as a map here.
 *
 * With the reader's own `index.json` every piece has a name and a size, and
 * walls, doors, stairs, furniture and lights come out as themselves. Without
 * it, the grid the pieces sit on still gives the ground, how high it is and
 * most walls. That is a start to draw on, and the note says so.
 *
 * One TaleSpire unit is five feet, which is one square here. Its y is up. Its
 * z runs the other way from this map's y, so rows are counted from the far end.
 */

// ----------------------------------------------------- a piece's part in it

// §223: these are looked for in a piece's name and group. Its tags also say what
// it goes with, so a coal heap can be tagged fence and a cage wall tagged door.
const ROOF = /\broof|\bshingle|\bthatch|\bgable|\bchimney/;
const RAIL = /\brail(ing|\b)|\bbanister|\bbalustrade|\bmerlon|\bbattlement|\bparapet|\bcrenn?el|\bfence|\bpalisade wall top/;
const OPENING = /door ?way|door ?frame|\barchway|\bpassage|^(?!.*\bwall).*\barch\b/;
const DOOR = /(?<!in|out|trap|trap )doors?\b|\bgate\b|\bportcullis/;
const STAIRS = /\bstair|\bsteps\b|\bladder/;
const WALL = /\bwall/;
/** As tall and thin as a wall, and hung on one or stood by it. */
const HUNG = /\bsign|\brug|\bbanner|\bcurtain|\btorch|\brack\b|\bplant|\bvine|\bivy|\bpainting|\bposter|\bpipe|\bcable|\bscaffold|\bescape\b/;

/** What the top of a tile is made of. The first that fits. */
const GROUND: [RegExp, TerrainKind][] = [
  [/water|\briver|\blake\b|\bsea\b/, 'water'],
  [/\brubble|\bdebris/, 'rubble'],
  [/grass|\bmeadow|\bmoss/, 'grass'],
  [/\bdirt|\bsoil|\bmud|\bsand|\bearth|\bswamp|\bfarmland/, 'earth'],
  [/\bwood|\bplank|\btavern|\btimber|\bdeck\b/, 'planks'],
];

const PROPS: [RegExp, TerrainKind][] = [
  [/\bbrazier|\bcamp ?fire|\bbonfire|\bfire ?pit/, 'brazier'],
  [/book ?(case|shel)|\bshelf|\bshelves|\bwardrobe|\bcupboard|\bdresser|\bcloset|\blocker/, 'bookcase'],
  [/\bbed\b|\bbunk|\bcot\b/, 'bed'],
  [/\baltar/, 'altar'],
  [/\bstatue/, 'statue'],
  [/\bwell\b/, 'well'],
  [/\bcart\b|\bwagon/, 'cart'],
  [/\bchest\b|\bcoffin|\bsarcophagus/, 'chest'],
  [/\bbarrel|\bkeg/, 'barrel'],
  [/\bcrate/, 'crates'],
  [/\bwork ?bench|\bstall\b|\banvil|\bforge\b|\btable|\bdesk|\bcounter\b/, 'table'],
  [/\bbench|\bpew\b|\bsofa|\bcouch|\bthrone/, 'bench'],
  [/\bpillar|\bcolumn/, 'pillar'],
  [/\bstump|\brubble|\bdebris/, 'rubble'],
  [/tree\b|\bpine\b|\bbirch/, 'tree'],
  [/\bbush|\bshrub|\bhedge/, 'bush'],
  [/\bfence|\brailing|\bpalisade|\bbarricade|\bstone wall\b/, 'fence'],
  [/\bboulder|\brocks?\b|\bcrystal|\bicicle|\bstalagmite|\bcliff/, 'rock'],
];

/**
 * §273: what nothing here is, and the nearest thing that acts the same: whether
 * it can be clambered over, stops the way, or hides what is behind it. Kept
 * apart from the list above, as a map going back out wants a real bench.
 */
const NEAREST: [RegExp, TerrainKind][] = [
  [/\bfountain/, 'well'],
  [/\b(re)?fridge|\bv[ae]nding|\biron maiden/, 'bookcase'],
  [/\bcar\b|\btaxi|\bhauler|\btruck|\bspaceship|\bboat\b|\bengine\b|\bcannon (static|up)|\bcarriage/, 'cart'],
  [/\bgargoyle|\bgrotesque|\bsnowman 0|\bscarecrow|\bmonument/, 'statue'],
  [/\bstalactite|\blava chunk tall/, 'rock'],
  [/chair|\bstool|\bseat(s|ing)?\b|\btoilet|\bbidet|\bswingset/, 'bench'],
  [/\boven|\bstove|\bsink|\bdishwasher|\bcountertop|\bgrill\b|\bconsole|\bterminal\b(?! pipe)|\bplinth|\bcopymachine|\bcovered furniture|desk|conferencetable|\bdistillery/, 'table'],
  [/\bcauldron|\bpottery|\burn\b|\bvase|\bbin\b|\bbuckets?\b|\bbaskets?\b|\bsacks?\b|\btank cylinder/, 'barrel'],
  [/\bsupplies|\bcargo|\bbox(es)?\b|\bbook pile|\bbattery/, 'crates'],
  [/\bsandbag|\bbarrier|\btank stopper|\bchainfence|\bstockade|\bcrenn?el/, 'fence'],
  [/\bbones?\b|\bskull pile|\bstraw|\b(log|brick|trash|dirt|treasure) pile|\bmound|\bgravestone|\bstonemoniment|\blava chunk|\bbarnacle/, 'rubble'],
  [/\bfern|\bcactus|\breed\b|\bjungle plant|\bboxwood|\brose\b|\bseaweed|\bmushroom|\bshroom|\bcorn stalk|\bthorns/, 'bush'],
];
/** On a wall or a ceiling, however low it hangs. */
const ALOFT = /\bhang|\bhung\b|\bmount\b|\bwall\b|\bceiling|\bcuff|\bbanner|\bsign\b/;

const LIGHTS: [RegExp, string][] = [
  [/\bcandle|\bcandelabra|\bchandelier/, 'candle'],
  [/lante?rn\b|\blanten/, 'lantern'],
  [/\blamp/, 'lamp'],
  [/\btorch|\bsconce/, 'torch'],
  [/\bbrazier|\bcamp ?fire|\bbonfire|\bfire ?(pit|place)|\bhearth/, 'fire'],
];

const find = <T>(all: [RegExp, T][], words: string): T | undefined => all.find(([is]) => is.test(words))?.[1];

/** The nearest thing here to a piece that is nothing here. */
const nearestTo = (title: string): TerrainKind | undefined => (ALOFT.test(title) ? undefined : find(NEAREST, title));

/** A piece as a box standing on the plan, turned. */
interface Box {
  title: string;
  tags: string;
  tile: boolean;
  /** Part of a larger tile: the floor in it, or a wall along its edge. */
  part?: 'floor' | 'wall';
  /** Its middle on the plan, and how high it reaches. */
  x: number;
  y: number;
  bottom: number;
  top: number;
  /** Its own width and depth, and the way it is turned. */
  w: number;
  d: number;
  cos: number;
  sin: number;
}

const covers = (box: Box, x: number, y: number): boolean => {
  const [dx, dy] = [x - box.x, y - box.y];
  return Math.abs(dx * box.cos + dy * box.sin) <= box.w / 2 && Math.abs(dy * box.cos - dx * box.sin) <= box.d / 2;
};

/** How far it reaches along the plan, either way from its middle. */
const reachOf = ({ w, d, cos, sin }: Pick<Box, 'w' | 'd' | 'cos' | 'sin'>) => ({
  x: (Math.abs(w * cos) + Math.abs(d * sin)) / 2,
  y: (Math.abs(w * sin) + Math.abs(d * cos)) / 2,
});

/** The line down the middle of its longer side. */
const spine = ({ x, y, w, d, cos, sin }: Box) => {
  const [dx, dy] = w >= d ? [(cos * w) / 2, (sin * w) / 2] : [(-sin * d) / 2, (cos * d) / 2];
  return [{ x: x - dx, y: y - dy }, { x: x + dx, y: y + dy }] as const;
};

/** Every piece whose asset is known, on a plan that starts at nought. */
function boxesOf(pieces: Piece[], catalogue: Catalogue) {
  const placed = pieces.flatMap((piece) => {
    const asset = catalogue[piece.id];
    if (!asset) return [];
    const [title, tags, tile, w, h, d, mx, my, mz, sides = 0] = asset;
    const angle = (piece.turn * Math.PI) / 12;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const reach = reachOf({ w, d, cos, sin });
    // A tile is placed by the corner of the space it takes up, turned as it is.
    // A prop is placed by a point of its own, near its middle.
    const x = piece.x + (tile ? reach.x : mx * cos + mz * sin);
    const z = piece.z + (tile ? reach.y : mz * cos - mx * sin);
    const bottom = piece.y + (tile ? 0 : my - h / 2);
    const whole = { title, tags, tile: !!tile, x, z, bottom, top: bottom + h, w, d, cos, sin, reach };
    // Walls are two high. What is over that is the floor they came with.
    const floor = h % 1 > 0.1 ? 0.5 : 0;
    // A wall somewhere on a wide floor, and no telling where. The floor is sure.
    const lost = !!tile && !sides && !!floor && h >= 1.9 && Math.min(w, d) > 1.1 && WALL.test(title) && /\bfloor/.test(title);
    if (!sides && !lost) return [whole];
    const wall = (dx: number, dz: number, w: number, d: number) => ({
      ...whole, part: 'wall' as const, x: x + dx * cos + dz * sin, z: z + dz * cos - dx * sin,
      bottom: bottom + floor, w, d, reach: reachOf({ w, d, cos, sin }),
    });
    return [
      ...(floor ? [{ ...whole, part: 'floor' as const, top: bottom + floor }] : []),
      ...(sides & 1 ? [wall(0, 0.25 - d / 2, w, 0.5)] : []),
      ...(sides & 2 ? [wall(0.25 - w / 2, 0, 0.5, d)] : []),
      ...(sides & 4 ? [wall(0, d / 2 - 0.25, w, 0.5)] : []),
      ...(sides & 8 ? [wall(w / 2 - 0.25, 0, 0.5, d)] : []),
    ];
  });
  const tiles = placed.filter((p) => p.tile);
  const on = (tiles.length ? tiles : placed).map((p) => ({
    x0: p.x - p.reach.x, x1: p.x + p.reach.x, z0: p.z - p.reach.y, z1: p.z + p.reach.y, whole: Math.min(p.w, p.d) >= 0.9,
  }));
  const phase = phaseOf(on.filter((p) => p.whole).map((p) => ({ x: p.x0, z: p.z0 })));
  const least = (all: number[], part: number) => Math.floor(all.reduce((a, b) => Math.min(a, b), Infinity) - part + 0.02) + part;
  const most = (all: number[]) => all.reduce((a, b) => Math.max(a, b), -Infinity);
  const left = least(on.map((p) => p.x0), phase.x);
  const near = least(on.map((p) => p.z0), phase.z);
  const across = Math.ceil(most(on.map((p) => p.x1)) - left - 0.02);
  const down = Math.ceil(most(on.map((p) => p.z1)) - near - 0.02);
  const boxes = placed.map(({ x, z, reach: _, ...box }): Box => ({ ...box, x: x - left, y: down - (z - near) }));
  return { boxes, across, down };
}

// ----------------------------------------------------------- the whole build

/**
 * §271: one slab of a build that came as several. TaleSpire keeps no note of
 * where a slab stood, so whoever pastes it says: how many squares across and
 * down from the corner of the whole, and how many up.
 */
export interface SlabPart {
  pieces: Piece[];
  x: number;
  y: number;
  up: number;
}

/** What the pieces are, by the reader's own index, or by guessing at all of them. */
function knownBy(pieces: Piece[], known: Catalogue) {
  // A few strangers are from a mod. Mostly strangers is the wrong file, or none.
  const strangers = pieces.filter((p) => !known[p.id]).length;
  const guess = strangers * 2 > pieces.length;
  return { strangers, guess, catalogue: guess ? guessed(pieces) : known };
}

/** How many squares each slab takes up, when they are read together. */
export function sizesOf(slabs: Piece[][], known: Catalogue): { across: number; down: number }[] {
  const { catalogue } = knownBy(slabs.flat(), known);
  return slabs.map((pieces) => {
    const { boxes, across, down } = boxesOf(pieces, catalogue);
    return boxes.length ? { across, down } : { across: 0, down: 0 };
  });
}

export interface SlabFloor {
  terrain: TerrainMap;
  /** Whole steps from the height most of the floor is at. */
  elevation: Record<string, number>;
  walls: Stretch[];
  gates: Gate[];
  lights: FixedLight[];
  traps: Trap[];
  /** The squares with stairs to the floor after this one. */
  flights: { x: number; y: number }[];
  /** The largest clear oblong on it. A map with a room is solid where nothing is. */
  room: { x: number; y: number; w: number; h: number };
}

export interface SlabMap {
  across: number;
  down: number;
  floors: SlabFloor[];
  /** Pieces whose asset is not known. */
  unknown: number;
  /** §273: large pieces on the floor that nothing here is like, by name, the most first. */
  left: [name: string, count: number][];
  hazardsLeft: [name: string, count: number][];
  guess: boolean;
}

/** Somewhere to stand: how high it is, and what it is. */
interface Stand {
  top: number;
  kind: TerrainKind;
  /** The top of the stairs, where this is some. */
  peak?: number;
}

const LARGEST = MAP_SIZES.giant;
/** Headroom, in squares. Under this, and it is the inside of something. */
const CLEAR = 1;
/** Fewer squares than this is a shelf or the top of a chimney. */
const LEAST = 6;
const MOST_LIGHTS = 200;
const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Its name first. Tags are a guess, and stone is often tagged with the moss on it. */
const groundOf = ({ title, tags }: Box): TerrainKind =>
  find(GROUND, title) ?? (/\bstone|\bmoss/.test(tags) ? 'floor' : (find(GROUND, tags) ?? 'floor'));

function standOn(box: Box): Stand {
  const { title, top, bottom, part } = box;
  if (!part && STAIRS.test(title)) return { top: (top + bottom) / 2, kind: 'stairs', peak: top };
  const high = top - bottom;
  // A tall one that is called floor as well is a wall with a bit of floor at its foot.
  const wall = !part && WALL.test(title) && high >= (/\bfloor/.test(title) ? 1.9 : 0.9);
  return { top, kind: wall ? 'wall' : groundOf(box) };
}

/** Every place to stand in every square, from the lowest up. */
function standsOf(tiles: Box[], across: number, down: number): Map<string, Stand[]> {
  const over = new Map<string, Box[]>();
  for (const box of tiles) {
    const reach = reachOf(box);
    for (let y = Math.max(0, Math.floor(box.y - reach.y)); y < Math.min(down, box.y + reach.y); y++) {
      for (let x = Math.max(0, Math.floor(box.x - reach.x)); x < Math.min(across, box.x + reach.x); x++) {
        // A hair off the middle, so two half tiles do not both claim it.
        if (!covers(box, x + 0.51, y + 0.52)) continue;
        const here = over.get(`${x},${y}`);
        if (here) here.push(box);
        else over.set(`${x},${y}`, [box]);
      }
    }
  }
  const out = new Map<string, Stand[]>();
  for (const [key, boxes] of over) {
    boxes.sort((a, b) => a.bottom - b.bottom || a.top - b.top);
    const tops: Box[] = [];
    for (const box of boxes) {
      const last = tops.at(-1);
      if (!last || box.bottom - last.top >= CLEAR) tops.push(box);
      else if (box.top >= last.top) tops[tops.length - 1] = box;
    }
    out.set(key, tops.map(standOn));
  }
  return out;
}

/** The height most of a floor is at. */
function commonHeight(stands: Iterable<Stand>): number {
  const seen = new Map<number, number>();
  for (const { top, kind } of stands) {
    if (kind === 'wall' || kind === 'stairs') continue;
    const at = Math.round(top * 2) / 2;
    seen.set(at, (seen.get(at) ?? 0) + 1);
  }
  return [...seen].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
}

/** Whole steps up or down. Half of one is a doorstep, and is none. */
const stepsUp = (by: number): number => Math.sign(by) * Math.round(Math.abs(by) - 0.01);

/** The largest oblong of squares that are all open. */
function largestRoom(isOpen: (x: number, y: number) => boolean, across: number, down: number) {
  let best = { x: 0, y: 0, w: 0, h: 0 };
  const above = Array<number>(across).fill(0);
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) above[x] = isOpen(x, y) ? above[x] + 1 : 0;
    for (let x = 0; x < across; x++) {
      let h = above[x];
      for (let to = x; to < across && h; to++) {
        h = Math.min(h, above[to]);
        if (h * (to - x + 1) > best.w * best.h) best = { x, y: y - h + 1, w: to - x + 1, h };
      }
    }
  }
  return best;
}

/**
 * Where the stairs on one floor come out on the next: the highest square of
 * each flight that is beside the upper floor. Nothing is usually built over
 * stairs, so that square is given a landing.
 */
function stairsUp(level: Map<string, Stand>, next?: Map<string, Stand>): { x: number; y: number }[] {
  if (!next) return [];
  const out: { x: number; y: number }[] = [];
  const landings = new Map<string, Stand>();
  const seen = new Set<string>();
  for (const [start, { kind }] of level) {
    if (kind !== 'stairs' || seen.has(start)) continue;
    const queue = [start];
    seen.add(start);
    let best: { x: number; y: number; peak: number; top: number } | undefined;
    for (let key = queue.pop(); key; key = queue.pop()) {
      const { x, y } = squareOf(key);
      const peak = level.get(key)!.peak!;
      for (const [dx, dy] of [[0, 0], ...BESIDE]) {
        const beside = `${x + dx},${y + dy}`;
        const onto = next.get(beside);
        if (onto && onto.kind !== 'wall' && Math.abs(onto.top - peak) <= 0.75 && peak > (best?.peak ?? -1)) {
          best = { x, y, peak, top: onto.top };
        }
        if (level.get(beside)?.kind === 'stairs' && !seen.has(beside)) {
          seen.add(beside);
          queue.push(beside);
        }
      }
    }
    if (!best) continue;
    out.push({ x: best.x, y: best.y });
    landings.set(keyOf(best), { top: best.top, kind: 'floor' });
  }
  for (const [key, stand] of landings) if (!next.has(key) || next.get(key)!.kind === 'wall') next.set(key, stand);
  return out;
}

/**
 * Without names a tile of two squares by two can pass for one of one by one,
 * and leaves gaps round it. A square with ground on two opposite sides is taken
 * for ground too. It never makes the build wider.
 */
function closed(level: Map<string, Stand>, across: number, down: number): void {
  for (let pass = 0; pass < 2; pass++) {
    const more: [string, Stand][] = [];
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        if (level.has(`${x},${y}`)) continue;
        for (const [dx, dy] of [[1, 0], [0, 1]]) {
          const [a, b] = [level.get(`${x - dx},${y - dy}`), level.get(`${x + dx},${y + dy}`)];
          if (!a || !b) continue;
          more.push([`${x},${y}`, a.top < b.top ? a : b]);
          break;
        }
      }
    }
    for (const [key, stand] of more) level.set(key, stand);
  }
}

interface Hazard {
  box: Box;
  kind: 'trap' | 'web';
  name: string;
  mounted: boolean;
}

/** Tags describe placement. A piece's own name says whether it is a hazard. */
function hazardOf(box: Box): Hazard | undefined {
  const [title] = box.title.split(' | ');
  const web = /\b(?:(?:spider|cob)\s*)?web(?:s|\s*\d+)?\b/.test(title);
  const trap = /\btraps?\b|\bpressure[ -]*plates?\b/.test(title) && !/\btrap[ -]*doors?\b/.test(title);
  if (!web && !trap) return;
  const mounted = /\b(?:wall|ceiling|corner|hanging|mounted)\b/.test(title + ' ' + box.tags) ||
    (web && box.top - box.bottom > 0.35);
  return { box, kind: web ? 'web' : 'trap', name: title.replace(/ \d+$/, ''), mounted };
}

const centreSquare = ({ x, y }: Box) => ({ x: Math.floor(x), y: Math.floor(y) });
const onPlan = ({ x, y }: { x: number; y: number }, across: number, down: number) =>
  x >= 0 && x < across && y >= 0 && y < down;

function webFootprint(box: Box, across: number, down: number): string[] {
  const reach = reachOf(box);
  const covered: string[] = [];
  for (let y = Math.max(0, Math.floor(box.y - reach.y)); y < Math.min(down, box.y + reach.y); y++) {
    for (let x = Math.max(0, Math.floor(box.x - reach.x)); x < Math.min(across, box.x + reach.x); x++) {
      if (covers(box, x + 0.51, y + 0.52)) covered.push(keyOf({ x, y }));
    }
  }
  const centre = centreSquare(box);
  if (!covered.length && onPlan(centre, across, down)) covered.push(keyOf(centre));
  return covered;
}

/** Match a prop to one supporting surface, even on tightly stacked floors. */
function supportOf(stands: Stand[] | undefined, height: number): Stand | undefined {
  let gap = 0.6;
  let support: Stand | undefined;
  for (const stand of stands ?? []) {
    const apart = Math.abs(stand.top - height);
    if (apart <= gap) {
      gap = apart;
      support = stand;
    }
  }
  return support;
}

/** What each piece is for, by its name and its size. */
function sorted(boxes: Box[]) {
  const [ground, uprights, doors, props]: Box[][] = [[], [], [], []];
  const hazards: Hazard[] = [];
  for (const box of boxes) {
    const { title, tile, part, w, d } = box;
    const [thin, long, tall] = [Math.min(w, d), Math.max(w, d), box.top - box.bottom];
    const hazard = part ? undefined : hazardOf(box);
    if (hazard) hazards.push(hazard);
    else if (part === 'floor') ground.push(box);
    else if ((ROOF.test(title) && !WALL.test(title)) || (RAIL.test(title) && tile && !DOOR.test(title))) continue;
    else if (OPENING.test(title) && thin <= 0.6) continue;
    else if (DOOR.test(title) && !OPENING.test(title) && tall >= 0.9 && thin <= 1) doors.push(box);
    else if (part) uprights.push(box);
    else if (STAIRS.test(title)) (tile ? ground : props).push(box);
    // Things hung on walls are called wall too, so a prop has to be in that group.
    else if (!tile) (/\| wall\b/.test(title) && thin <= 0.6 && long >= 0.9 && tall >= 1.5 ? uprights : props).push(box);
    // Furniture and trees come as tiles too. Nobody stands on those.
    else if (tall >= 0.5 && !/\bwall|\bfloor|\bground|\bcliff/.test(title) && (find(PROPS, title) || find(LIGHTS, title) || nearestTo(title) || HUNG.test(title))) props.push(box);
    else if (thin <= 0.6 && tall >= 0.9) {
      if (long >= 0.9 && (WALL.test(title) || (tall >= 1.5 && !HUNG.test(title)))) uprights.push(box);
    } else if (w * d >= 0.45) ground.push(box);
  }
  // §273: where two share a square the later one is drawn, and a table is worth
  // more than the chair pushed under it.
  props.sort((a, b) => Number(!!find(PROPS, a.title)) - Number(!!find(PROPS, b.title)));
  return { ground, uprights, doors, props, hazards };
}

/**
 * §272: what one asset would be taken for on its own. The map goes back out by
 * the same rules it comes in by, so a piece is only ever picked for a job it
 * would be read as doing. Null for a tile with its own walls, and for one that
 * is nothing here.
 */
export function roleOf(asset: Asset): { as: 'ground' | 'uprights' | 'doors' | 'props'; kind?: TerrainKind; light?: string } | null {
  const { boxes } = boxesOf([{ id: 'one', x: 0, y: 0, z: 0, turn: 0 }], { one: asset });
  if (boxes.length !== 1) return null;
  const { hazards, ...all } = sorted(boxes);
  if (hazards.length) return null;
  const as = (Object.keys(all) as (keyof typeof all)[]).find((part) => all[part].length);
  if (!as) return null;
  if (as === 'ground') return { as, kind: standOn(boxes[0]).kind };
  const [title] = asset;
  return as === 'props' ? { as, kind: find(PROPS, title), light: find(LIGHTS, title) } : { as };
}

/** What the pieces make, floor by floor. Null when there is nowhere to stand. */
export const buildOf = (pieces: Piece[], known: Catalogue): SlabMap | null =>
  joined([{ pieces, x: 0, y: 0, up: 0 }], known);

/**
 * §271: the same, of several slabs. They are put together before anything is
 * worked out, so a wall along a seam has floor on both sides of it and stays,
 * and the parts share one ground height.
 */
export function joined(parts: SlabPart[], known: Catalogue): SlabMap | null {
  const { strangers, guess, catalogue } = knownBy(parts.flatMap((part) => part.pieces), known);
  const boxes: Box[] = [];
  const size = { across: 0, down: 0 };
  for (const { pieces, x, y, up } of parts) {
    const plan = boxesOf(pieces, catalogue);
    for (const box of plan.boxes) {
      boxes.push({ ...box, x: box.x + x, y: box.y + y, bottom: box.bottom + up, top: box.top + up });
    }
    size.across = Math.max(size.across, plan.across + x);
    size.down = Math.max(size.down, plan.down + y);
  }
  if (!boxes.length) return null;
  const [across, down] = [Math.min(LARGEST.width, size.across), Math.min(LARGEST.height, size.down)];
  const { ground, uprights, doors, props, hazards } = sorted(boxes);

  const stands = standsOf(ground, across, down);
  // Trap tiles can take the place of a floor tile. Stand at their base,
  // rather than on top of a blade. Loose props still need a floor.
  for (const { box, kind, mounted } of hazards) {
    if (kind !== 'trap' || !box.tile || mounted) continue;
    const at = centreSquare(box);
    if (!onPlan(at, across, down)) continue;
    const key = keyOf(at);
    const present = stands.get(key) ?? [];
    if (present.some((stand) => Math.abs(stand.top - box.bottom) < CLEAR)) continue;
    const foot: Stand = { top: box.bottom, kind: 'floor' };
    stands.set(key, [...present, foot].sort((a, b) => a.top - b.top));
  }
  const levels: Map<string, Stand>[] = [];
  for (let n = 0; n < (guess ? 1 : MAX_STOREYS); n++) {
    const level = new Map([...stands].flatMap(([key, all]) => (all[n] ? [[key, all[n]] as const] : [])));
    if (!level.size || (n && level.size < LEAST)) break;
    levels.push(level);
  }
  if (guess && levels[0]) closed(levels[0], across, down);
  const flights = levels.map((level, n) => stairsUp(level, levels[n + 1]));

  const strange = new Set<Box>();
  // Compute each footprint once. Importing several floors reuses it.
  const placedHazards = hazards.map((hazard) => {
    const { box, kind, mounted } = hazard;
    const squares = mounted ? [] : kind === 'web' ? webFootprint(box, across, down) : [keyOf(centreSquare(box))];
    return {
      ...hazard,
      supports: squares.flatMap((key) => {
        const support = supportOf(stands.get(key), box.bottom);
        return support ? [{ key, support }] : [];
      }),
    };
  });
  const placedByFloor = levels.map(() => new Set<Box>());
  const floors = levels.map((level, n): SlabFloor => {
    /** Does it stand on the floor between these squares, and reach past a waist? */
    const stoodOn = (box: Box, side: string): boolean => {
      const [a, b] = squaresOfSide(side).map((at) => level.get(keyOf(at)));
      if (!a || !b) return false; // The floor ends here, and an end is a wall already.
      // §272: stairs reach the floor above, and so does a wall round their well.
      // What stands on this floor is told by the square beside them.
      const foot = a.kind === 'stairs' && b.kind !== 'stairs' ? b.top : b.kind === 'stairs' && a.kind !== 'stairs' ? a.top : Math.max(a.top, b.top);
      return box.bottom <= foot + 0.6 && box.top >= foot + 0.9;
    };
    const sidesUnder = (box: Box, short = false) => {
      const [from, to] = spine(box);
      const over = crossed(from, to, across, down);
      return (over.length || !short ? over : nearest(from, to, across, down)).filter((side) => stoodOn(box, side));
    };
    const walled = new Set(uprights.flatMap((box) => sidesUnder(box)));

    const gates: Gate[] = [];
    const hung = new Set<string>();
    for (const box of doors) {
      const sides = sidesUnder(box, true).filter((side) => !hung.has(side));
      for (const side of sides) {
        hung.add(side);
        walled.delete(side);
      }
      gates.push(...stretchesOf(sides));
    }

    const terrain: TerrainMap = {};
    const elevation: Record<string, number> = {};
    const base = commonHeight(level.values());
    for (const [key, { top, kind }] of level) {
      terrain[key] = kind;
      const steps = Math.min(ELEVATION_MAX, Math.max(ELEVATION_MIN, stepsUp(top - base)));
      if (steps && kind !== 'wall') elevation[key] = steps;
    }

    const lights: FixedLight[] = [];
    for (const box of props) {
      const at = { x: Math.floor(box.x), y: Math.floor(box.y) };
      const under = level.get(keyOf(at));
      if (!under || under.kind === 'wall') continue;
      const lit = find(LIGHTS, box.title);
      const ceiling = levels[n + 1]?.get(keyOf(at))?.top ?? under.top + 4;
      if (lit && box.bottom > under.top - 0.6 && box.bottom < ceiling - 0.6) {
        const { label, bright, dim } = LIGHT_KINDS.find((kind) => kind.id === lit)!;
        if (lights.length < MOST_LIGHTS && !lights.some((l) => keyOf(l.at) === keyOf(at))) lights.push({ label, at, bright, dim });
      }
      const [wide, high] = [Math.max(box.w, box.d), box.top - box.bottom];
      if (wide < 0.4 || Math.abs(box.bottom - under.top) > 0.6) continue;
      // What only stands in has to be large enough to be in somebody's way.
      const kind = find(PROPS, box.title) ?? (wide >= 0.45 && high >= 0.4 ? nearestTo(box.title) : undefined);
      if (!kind) {
        if (!lit && wide >= 0.8 && high >= 0.5 && !ALOFT.test(box.title) && !HUNG.test(box.title)) strange.add(box);
        continue;
      }
      const squares = [at];
      // A tree is its trunk. Anything else is every square it lies over the middle of.
      const reach = kind === 'tree' ? { x: 0, y: 0 } : reachOf(box);
      for (let y = Math.floor(box.y - reach.y); y < box.y + reach.y; y++) {
        for (let x = Math.floor(box.x - reach.x); x < box.x + reach.x; x++) {
          if (covers(box, x + 0.51, y + 0.52)) squares.push({ x, y });
        }
      }
      for (const square of squares) {
        const stand = level.get(keyOf(square));
        const free = stand && stand.kind !== 'wall' && stand.kind !== 'stairs';
        if (free && Math.abs(stand.top - under.top) < 0.6) terrain[keyOf(square)] = kind;
      }
    }

    const traps = new Map<string, Trap>();
    // Webs cover plain ground. Keep stairs, water and furniture's own rules.
    for (const { box, kind, name, supports } of placedHazards) {
      for (const { key, support } of supports) {
        const on = terrain[key];
        if (!on || level.get(key) !== support || TERRAIN_BY_KIND[on].blocksMovement) continue;
        if (kind === 'web') {
          if (!/^(floor|planks|grass|earth|web)$/.test(on)) continue;
          terrain[key] = 'web';
        } else if (!traps.has(key)) {
          traps.set(key, { ...squareOf(key), note: name.charAt(0).toUpperCase() + name.slice(1) });
        }
        placedByFloor[n].add(box);
      }
    }

    const open = (x: number, y: number) => {
      const kind = terrain[`${x},${y}`];
      return !!kind && !TERRAIN_BY_KIND[kind].blocksMovement;
    };
    const room = largestRoom(open, across, down);
    return { terrain, elevation, walls: stretchesOf(walled), gates, lights, traps: [...traps.values()], flights: flights[n], room };
  });
  // A floor with nowhere open on it is the tops of things, and so is all above it.
  const shut = floors.findIndex(({ room }) => !room.w);
  if (shut >= 0) floors.splice(shut);
  if (!floors.length) return null;
  const placed = new Set(placedByFloor.slice(0, floors.length).flatMap((floor) => [...floor]));
  const left = new Map<string, number>();
  for (const { title } of strange) {
    const name = title.split(' | ')[0].replace(/[ \d]+$/, '') || 'something with no name';
    left.set(name, (left.get(name) ?? 0) + 1);
  }
  const hazardsLeft = new Map<string, number>();
  for (const { box, name, mounted } of hazards) {
    if (placed.has(box)) continue;
    const reason = mounted ? 'wall-mounted or hanging' : 'no usable floor';
    const label = name + ' (' + reason + ')';
    hazardsLeft.set(label, (hazardsLeft.get(label) ?? 0) + 1);
  }
  const byCount = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1]);
  return { ...size, floors, unknown: guess ? 0 : strangers, left: byCount(left), hazardsLeft: byCount(hazardsLeft), guess };
}

// ------------------------------------------------------------ laying it down

const EMPTY: DungeonLayout = { rooms: [], corridors: [], doors: [] };

/** How many of its floors go in when it is laid on this one. */
export function floorsFor(draft: DungeonMapFields, map: SlabMap, floor: number): number {
  // Its upper floors are new ones, so this has to be the last there is.
  const last = floor === (draft.layout?.storeys ?? 1) - 1;
  return last ? Math.min(map.floors.length, MAX_STOREYS - floor) : 1;
}

/** The build laid on one floor in place of what was there, and its upper floors after it. */
export function laySlab(draft: DungeonMapFields, map: SlabMap, floor: number): DungeonMapFields {
  const layout = draft.layout ?? EMPTY;
  const count = floorsFor(draft, map, floor);
  const ours = (at: { x: number }) => storeyOf(at) >= floor && storeyOf(at) < floor + count;
  const others = <T extends { x: number }>(all: T[] | undefined) => (all ?? []).filter((at) => !ours(at));
  const kept = <T>(all: Record<string, T> | undefined) => Object.entries(all ?? {}).filter(([key]) => !ours(squareOf(key)));

  const rooms: Room[] = others(layout.rooms);
  const alone = !rooms.length && (layout.storeys ?? 1) === 1;
  const walls = others(layout.walls);
  const gates = others(layout.gates);
  const traps = others(layout.traps);
  // Stairs that touched this floor led somewhere that is no longer there.
  const flights = (layout.flights ?? []).filter((f) => !ours(f) && !ours({ x: f.x + STOREY }));
  const terrain = kept(draft.terrain);
  const elevation = kept(draft.elevation);
  const lights = (draft.lights ?? []).filter((l) => !ours(l.at));
  let art = draft.art;
  map.floors.slice(0, count).forEach((from, n) => {
    const by = (floor + n) * STOREY;
    const up = <T extends { x: number }>(at: T): T => ({ ...at, x: at.x + by });
    const shifted = <T>(all: Record<string, T>) =>
      Object.entries(all).map(([key, value]): [string, T] => [keyOf(up(squareOf(key))), value]);
    rooms.push({ ...up(from.room), id: rooms.reduce((most, room) => Math.max(most, room.id), 0) + 1 });
    walls.push(...from.walls.map(up));
    gates.push(...from.gates.map(up));
    traps.push(...from.traps.map(up));
    if (n < count - 1) flights.push(...from.flights.map(up));
    terrain.push(...shifted(from.terrain));
    elevation.push(...shifted(from.elevation));
    lights.push(...from.lights.map((l) => ({ ...l, at: up(l.at) })));
    art = layPicture(art, floor + n);
  });
  const fits = sizeFor(map.across, map.down);
  const larger = MAP_SIZES[fits].width > MAP_SIZES[draft.mapSize].width;
  return {
    ...draft,
    mapSize: alone || larger ? fits : draft.mapSize,
    mapRooms: draft.layout ? draft.mapRooms : 0,
    layout: {
      ...layout,
      storeys: Math.max(layout.storeys ?? 1, floor + count),
      rooms,
      corridors: layout.corridors.filter((c) => !ours(c.points[0])),
      doors: others(layout.doors),
      ...((traps.length || layout.traps) && { traps }),
      walls,
      gates,
      flights,
    },
    terrain: Object.fromEntries(terrain),
    elevation: elevation.length ? Object.fromEntries(elevation) : undefined,
    lights: lights.length ? lights : undefined,
    art,
  };
}

const some = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** What came of it, for whoever pasted it. */
export function slabSaid(map: SlabMap, floors: number): string {
  const { across, down, guess, unknown, left, hazardsLeft } = map;
  const count = (of: (floor: SlabFloor) => number) => map.floors.slice(0, floors).reduce((n, floor) => n + of(floor), 0);
  const squares = some(count((f) => Object.keys(f.terrain).length), 'square');
  const lights = count((f) => f.lights.length);
  const traps = count((f) => f.traps.length);
  const web = count((f) => Object.values(f.terrain).filter((kind) => kind === 'web').length);
  const firstSix = (names: SlabMap['left']) => {
    const shown = names.slice(0, 6).map(([name, n]) => n > 1 ? name + ' (' + n + ')' : name).join(', ');
    return names.length > 6 ? shown + ', and ' + (names.length - 6) + ' more kinds' : shown;
  };
  return [
    guess
      ? `Brought in ${squares} of ground. Heights and walls are worked out from where the pieces sit, so check them. Doors, furniture, hazards, lights and upper floors need TaleSpire's index.json.`
      : `Brought in ${squares} on ${some(floors, 'floor')}, with ${some(count((f) => f.gates.length), 'door')} and ${some(lights, 'light')}.`,
    ...(across > LARGEST.width || down > LARGEST.height
      ? [`It is ${across} by ${down} squares. The part past ${LARGEST.width} by ${LARGEST.height} is left off.`]
      : []),
    ...(map.floors.length > floors ? ['Its upper floors only come in on the last floor of a dungeon.'] : []),
    ...(unknown ? [`${some(unknown, 'piece')} not in your index.json ${unknown === 1 ? 'was' : 'were'} left out.`] : []),
    ...(left.length ? ['Nothing here is like these, so they were left out: ' + firstSix(left) + '.'] : []),
    ...(hazardsLeft.length ? ['The import skipped ' + firstSix(hazardsLeft) + '.'] : []),
    ...(traps ? [`Armed ${some(traps, 'trap')}. They stay hidden until sprung.`] : []),
    ...(web ? [`Laid webbing on ${some(web, 'square')} as difficult terrain.`] : []),
    ...(lights ? ['The lights show once the fight has its light set to dark.'] : []),
  ].join(' ');
}
