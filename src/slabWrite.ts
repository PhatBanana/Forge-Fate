import type { DungeonMapFields } from './dungeons';
import { dungeonFrom } from './engine/dungeon';
import { sideBetween, sidesOf, squaresOfSide } from './engine/edges';
import { fieldOf } from './engine/field';
import { LIGHT_KINDS } from './engine/light';
import { STOREY, storeyOf } from './engine/storeys';
import { roleOf } from './slab';
import { WITHDRAWN } from './slabText';
import type { Asset, Catalogue, Piece } from './slabText';
import { keyOf, squareOf } from './terrain';
import type { TerrainKind } from './terrain';

/**
 * §272: a map from here as a TaleSpire slab.
 *
 * `slab.ts` the other way round. Which pieces there are to build with comes out
 * of the reader's own `index.json`, picked by name and size, because nothing of
 * TaleSpire's may be kept here.
 *
 * Solid rock is left empty and walled round. The walls stand in the rock, so a
 * corridor one square wide stays one square wide.
 */

// ------------------------------------------------------------- the slab text

/** The pieces as the text TaleSpire pastes. */
export async function slabText(pieces: Piece[], version = 2): Promise<string> {
  const kinds = new Map<string, Piece[]>();
  for (const piece of pieces) {
    const same = kinds.get(piece.id);
    if (same) same.push(piece);
    else kinds.set(piece.id, [piece]);
  }
  const bytes = new Uint8Array(10 + kinds.size * 20 + pieces.length * 8 + 2);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0xd1ceface, true);
  view.setUint16(4, version, true);
  view.setUint16(6, kinds.size, true);
  let head = 10;
  let at = 10 + kinds.size * 20;
  for (const [id, mine] of kinds) {
    const raw = id.match(/../g)!.map((hex) => parseInt(hex, 16));
    // .NET writes the first three groups of an id backwards.
    [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15].forEach((from, i) => (bytes[head + i] = raw[from]));
    view.setUint16(head + 16, mine.length, true);
    head += 20;
    for (const { x, y, z, turn } of mine) {
      const [a, b, c] = [x, y, z].map((n) => BigInt(Math.round(n * 100)));
      view.setBigUint64(at, a | (b << 18n) | (c << 36n) | (BigInt(turn) << 54n), true);
      at += 8;
    }
  }
  const pipe = new CompressionStream('gzip');
  const into = pipe.writable.getWriter();
  void into.write(bytes);
  void into.close();
  const from = pipe.readable.getReader();
  let packed = '';
  for (let part = await from.read(); !part.done; part = await from.read()) {
    for (const byte of part.value) packed += String.fromCharCode(byte);
  }
  return btoa(packed);
}

// -------------------------------------------------------- what to build with

/** A bit of something larger, or a worn or odd one of it. */
const PARTIAL =
  /corner|edge|\bside|\btop\b|\bmid\b|\bbase\b|filler|broken|ruin|breach|window|porthole|\bhalf|decor|carpet|grate|\bgrid|pipe|strip|crack|hatch|extra|unique|\btemp|\bvent|\bbars?\b|\bdiag|support|devider|divider|\bstub|short|\bcage|sluice|manhole|fallen|\bpart\b|\bpile|\bpiece|\bsmall wall|\bempty\b.*\bcart|\blid\b|\bopen\b|bridge|incline|pickaxe|sectional|wrapped|\bstall|\bwith\b|\bdead\b|\bevil|\bblue|\bpurple|barricade|debris|flipped|dressing|\broad/g;
/** From another sort of game. */
const MODERN =
  /sci ?fi|space ?ship|\bhull|\btech|\bsector|\bstation\b|industrial|concrete|modern|hermetic|\blab\b|cockpit|medial|cyber|sidewalk|neon|external|exterior|plastic|vending|computer|electr|office|street|\bcar\b|\bcity\b|\btri floor|\blight stair|\blgiht|\bbrick/;
/** From somewhere particular. */
const STRANGE = /lava|aberration|organic|alien|haunted|prison|snow|\bice|palace|shogun|shugun|moorgoth|jungle|burrow|sewer|\bship|harbou?r|desert|abandoned|infernal|graveyard|\bfancy|slum|\bclam|\bsofa|\bcouch|swamp/;
const PLAIN = /\bdungeon/;
const HOMELY = /\btavern|\brural|\bvillage/;

/** How little it suits, by its name alone. */
function against(title: string, tags: string): number {
  const said = `${title} | ${tags}`;
  return (
    (title.match(PARTIAL)?.length ?? 0) * 10 +
    (MODERN.test(said) ? 40 : 0) +
    (STRANGE.test(said) ? 8 : 0) +
    (tags.startsWith(WITHDRAWN) ? 1000 : 0) +
    title.length / 100
  );
}

interface Pick {
  id: string;
  asset: Asset;
}

const near = (n: number, want: number) => Math.abs(n - want) < 0.06;

/** Everything a map can call for, and the piece that does it best. */
function kitOf(known: Catalogue) {
  const all = Object.entries(known).flatMap(([id, asset]) => {
    // The index is somebody's file. Anything else would make a slab of nonsense.
    if (!/^[\da-f]{32}$/.test(id) || asset[1].startsWith(WITHDRAWN)) return [];
    const role = roleOf(asset);
    return role ? [{ id, asset, role, score: against(asset[0], asset[1]) }] : [];
  });
  type One = (typeof all)[number];
  /** The lowest score wins. `fits` answers how far off it is, or null when it will not do. */
  const best = (fits: (one: One) => number | null): Pick | undefined => {
    let [pick, least]: [One | undefined, number] = [undefined, Infinity];
    for (const one of all) {
      const off = fits(one);
      if (off !== null && one.score + off < least) [pick, least] = [one, one.score + off];
    }
    return pick;
  };
  /** Better by this much when its own name says so, and not only its tags or its group. */
  const called = (title: string, kind: string) => (title.split(' | ')[0].includes(kind.replace(/s$/, '')) ? 8 : 0);
  const flat = (kind: TerrainKind) =>
    best(({ role, asset: [title, , , w, h, d] }) =>
      role.as === 'ground' && role.kind === kind && near(w, 1) && near(d, 1) && h >= 0.2 && h <= 1.05
        ? Math.abs(h - 0.5) * 20 - called(title, kind) - ((kind === 'planks' ? HOMELY : PLAIN).test(title) ? 5 : 0)
        : null,
    );
  const thing = (kind: TerrainKind, long: number) =>
    best(({ role, asset: [title, , , w, h, d] }) => {
      const [wide, thin] = [Math.max(w, d), Math.min(w, d)];
      if (role.as !== 'props' || role.kind !== kind || wide < 0.4) return null;
      // Much over its squares and it would be read as standing on the next one too.
      if (kind !== 'tree' && wide > long + 0.45) return null;
      // Two squares of table are one long table, or else two of them.
      if (long > 1 && (wide < 1.5 || wide > 2.4 || thin > 1.2)) return null;
      const tall = kind === 'tree' ? 4 : kind === 'pillar' || kind === 'bookcase' || kind === 'statue' ? 2 : 1;
      return Math.abs(wide - long * 0.9) * 8 + Math.abs(h - tall) * 2 + (Math.min(thin, h) < 0.25 ? 8 : 0) - called(title, kind);
    });
  const door = (long: number) =>
    best(({ role, asset: [title, , , w, h, d] }) => {
      const [wide, thin] = [Math.max(w, d), Math.min(w, d)];
      if (role.as !== 'doors' || thin > 0.6 || Math.abs(wide - long) > 0.45 || h < 1.4 || h > 3.1) return null;
      return Math.abs(wide - long) * 10 + Math.abs(h - 2) * 6 - (PLAIN.test(title) ? 5 : 0) + (/\bgate\b|portcullis/.test(title) ? 5 : 0);
    });
  const light = (kind: string) =>
    best(({ role, asset: [title, , , w, h, d] }) =>
      role.as === 'props' && role.light === kind && Math.max(w, d) < 1.3 && h < 2.6
        ? Math.max(w, d) * 4 - called(title, kind) + (/\bwall|hang|ceiling|chandelier/.test(title) ? 15 : 0) + (role.kind && role.kind !== 'brazier' ? 10 : 0)
        : null,
    );
  return {
    flat,
    thing,
    door,
    light,
    wall: best(({ role, asset: [title, , , w, h, d] }) =>
      role.as === 'uprights' && /\bwall|\bdungeon/.test(title) && near(Math.max(w, d), 1) && Math.min(w, d) <= 0.55 && h >= 1 && h <= 3
        ? Math.abs(h - 2) * 20 - (PLAIN.test(title) ? 5 : 0)
        : null,
    ),
    stair: best(({ role, asset: [title, , , w, h, d] }) =>
      role.as === 'ground' && role.kind === 'stairs' && near(w, 1) && near(d, 1) && near(h, 1)
        ? (/block|box|flat|rail/.test(title) ? 20 : 0) - (PLAIN.test(title) ? 5 : 0)
        : null,
    ),
  };
}

// ----------------------------------------------------------- the whole build

/** TaleSpire takes 30 KB at most, and its own copies are written the same way. */
const MOST_TEXT = 30_000;
const FLOOR_HIGH = 0.5;
const HEADROOM = 2;
const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** Things that are one long thing on two squares. */
const LONG = new Set<TerrainKind>(['table', 'bench', 'bed', 'bookcase', 'cart', 'altar', 'fence']);
const GROUND = new Set<TerrainKind>(['floor', 'planks', 'grass', 'earth', 'water']);

export interface SlabOut {
  text: string;
  /** Its size, and where it goes: squares from the corner of the whole, and up. */
  across: number;
  down: number;
  x: number;
  y: number;
  up: number;
}

export interface SlabsOut {
  slabs: SlabOut[];
  pieces: number;
  /** What the index has no piece for, in words. */
  missing: string[];
}

/** A piece, the square its middle is over, and the space a tile takes up. */
interface Placed extends Piece {
  col: number;
  row: number;
  box?: { x0: number; x1: number; z0: number; z1: number };
}

/** The map as slabs to paste. Null when the index has no floor to lay. */
export async function slabsOf(map: DungeonMapFields, known: Catalogue, most = MOST_TEXT): Promise<SlabsOut | null> {
  const kit = kitOf(known);
  const plain = kit.flat('floor');
  if (!plain) return null;
  const missing = new Set<string>();
  const need = <T>(pick: T | undefined, what: string): T | undefined => {
    if (!pick) missing.add(what);
    return pick;
  };

  const dungeon = dungeonFrom(map.mapSeed, map.mapSize, map.mapRooms, map.layout);
  const terrain = map.terrain ?? {};
  const elevation = map.elevation ?? {};
  const { height, storeys = 1 } = dungeon;
  const { open: drawn, keys } = fieldOf({ dungeon, terrain, elevation });
  const open = new Set(keys.filter((key, i) => drawn[i] && terrain[key] !== 'wall'));
  const is = (x: number, y: number) => open.has(`${x},${y}`);
  const kindAt = (x: number, y: number): TerrainKind => terrain[`${x},${y}`] ?? 'floor';
  const stepOf = (x: number, y: number) => elevation[`${x},${y}`] ?? 0;

  const out: Placed[] = [];
  /** A tile, by the corner of the space it takes up once turned. z runs up the map. */
  const lay = ({ id, asset }: Pick, x: number, y: number, z: number, turn = 0) => {
    const [w, d] = turn % 12 ? [asset[5], asset[3]] : [asset[3], asset[5]];
    out.push({ id, x, y, z, turn, col: Math.floor(x + w / 2), row: Math.floor(z + d / 2), box: { x0: x, x1: x + w, z0: z, z1: z + d } });
  };
  /** A prop, by its middle and the height it stands at. */
  const stand = ({ id, asset }: Pick, x: number, y: number, z: number, turn = 0) => {
    const [, , , , h, , mx, my, mz] = asset;
    const angle = (turn * Math.PI) / 12;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    out.push({
      id, x: x - (mx * cos + mz * sin), y: y - my + h / 2, z: z - (mz * cos - mx * sin), turn, col: Math.floor(x), row: Math.floor(z),
    });
  };

  // ----- how high each storey starts
  const flights = new Set((dungeon.flights ?? []).filter((f) => storeyOf(f) < storeys - 1).map(keyOf));
  const landing = (x: number, y: number) => flights.has(`${x - STOREY},${y}`);
  const bases: number[] = [];
  let next = 0;
  for (let n = 0; n < storeys; n++) {
    const steps = [...open].map(squareOf).filter((at) => storeyOf(at) === n).map((at) => stepOf(at.x, at.y));
    const low = steps.reduce((a, b) => Math.min(a, b), 0);
    bases.push(next - low);
    next += steps.reduce((a, b) => Math.max(a, b), 0) - low + FLOOR_HIGH + HEADROOM;
  }
  /** Where feet are on a square. */
  const footOf = (x: number, y: number) => bases[storeyOf({ x })] + stepOf(x, y) + FLOOR_HIGH;

  // ----- the ground
  const flats = new Map<TerrainKind, Pick>();
  const flatOf = (kind: TerrainKind): Pick => {
    let pick = flats.get(kind);
    if (!pick) flats.set(kind, (pick = need(kit.flat(kind), kind) ?? plain));
    return pick;
  };
  /** Under furniture it is whatever is beside it. */
  const groundAt = (x: number, y: number): TerrainKind => {
    const kind = kindAt(x, y);
    if (GROUND.has(kind)) return kind;
    const beside = BESIDE.map(([dx, dy]) => [x + dx, y + dy] as const).filter(([i, j]) => is(i, j)).map(([i, j]) => kindAt(i, j));
    return beside.find((k) => GROUND.has(k) && k !== 'water') ?? (/tree|bush/.test(kind) ? 'grass' : 'floor');
  };
  /** Solid from one height up to another, out of whole tiles hung from the top. */
  const fill = (pick: Pick, at: { x: number; y: number }, from: number, top: number) => {
    const high = pick.asset[4];
    let y = top;
    do {
      y -= high;
      lay(pick, at.x % STOREY, y, height - 1 - at.y);
    } while (y - from > 0.05);
  };
  // An unturned stair goes up towards the least x, and turns clockwise from there.
  const UPWARDS = new Map([['-1,0', 0], ['0,-1', 6], ['1,0', 12], ['0,1', 18]]);
  const turnTo = (way: readonly [number, number] | undefined) => UPWARDS.get(`${way ?? [-1, 0]}`)!;

  for (const key of open) {
    const at = squareOf(key);
    const { x, y } = at;
    const foot = footOf(x, y);
    const around = BESIDE.filter(([dx, dy]) => is(x + dx, y + dy));
    if (flights.has(key)) {
      const stair = need(kit.stair, 'stairs');
      if (stair) {
        const up = footOf(x + STOREY, y);
        const count = Math.floor((up - (foot - FLOOR_HIGH)) / stair.asset[4] + 0.01);
        const start = up - count * stair.asset[4];
        const off = BESIDE.find(([dx, dy]) => is(x + STOREY + dx, y + dy));
        for (let i = 0; i < count; i++) lay(stair, x % STOREY, start + i * stair.asset[4], height - 1 - y, turnTo(off));
        continue;
      }
    }
    // The stairs from below come up through here.
    if (landing(x, y) && kit.stair) continue;
    const pick = flatOf(groundAt(x, y));
    const lowest = around.reduce((least, [dx, dy]) => Math.min(least, footOf(x + dx, y + dy)), foot);
    const stair = kindAt(x, y) === 'stairs' ? need(kit.stair, 'stairs') : undefined;
    const higher = around.find(([dx, dy]) => stepOf(x + dx, y + dy) > stepOf(x, y));
    const lower = around.find(([dx, dy]) => stepOf(x + dx, y + dy) < stepOf(x, y));
    if (stair && !higher && lower) {
      // Its top is level with this square, so it stands one lower.
      fill(pick, at, Math.min(lowest, foot - 1) - FLOOR_HIGH, foot - 1);
      lay(stair, x % STOREY, foot - 1, height - 1 - y, turnTo([-lower[0], -lower[1]]));
      continue;
    }
    // A step up has a face. It is filled down to the lowest square beside it.
    fill(pick, at, lowest - FLOOR_HIGH, foot);
    if (stair) lay(stair, x % STOREY, foot, height - 1 - y, turnTo(higher));
  }

  // ----- doors, and then the walls where there are none
  /** A side, the square its wall or door stands in, and where its middle is on the plan. */
  const lineOf = (side: string, into: { x: number; y: number }) => {
    const [a, b] = squaresOfSide(side);
    const level = a.x === b.x;
    const inB = into.x === b.x && into.y === b.y;
    const [x, y] = [b.x % STOREY, height - b.y]; // The corner of b furthest up the map.
    return level ? { level, x: x + 0.5, z: y + (inB ? -0.25 : 0.25) } : { level, x: x + (inB ? 0.25 : -0.25), z: y - 0.5 };
  };
  const done = new Set<string>();
  const foots = (side: string) => squaresOfSide(side).filter((at) => is(at.x, at.y)).map((at) => footOf(at.x, at.y));
  const [one, two] = [kit.door(1), kit.door(2)];
  const hang = (sides: string[], intoOf: (side: string) => { x: number; y: number }) => {
    for (let i = 0; i < sides.length; ) {
      const pair = !!two && i + 1 < sides.length;
      const pick = pair ? two : need(one, 'doors');
      if (!pick) return; // Left open. A wall there would shut the room.
      const mine = sides.slice(i, i + (pair ? 2 : 1));
      const lines = mine.map((side) => lineOf(side, intoOf(side)));
      const mid = { x: (lines[0].x + lines.at(-1)!.x) / 2, z: (lines[0].z + lines.at(-1)!.z) / 2 };
      const [, , tile, w, , d] = pick.asset;
      const turn = w >= d === lines[0].level ? 0 : 6;
      const foot = Math.max(...mine.flatMap(foots));
      const [wide, deep] = turn ? [d, w] : [w, d];
      if (tile) lay(pick, mid.x - wide / 2, foot, mid.z - deep / 2, turn);
      else stand(pick, mid.x, foot, mid.z, turn);
      i += mine.length;
    }
  };
  for (const gate of dungeon.gates ?? []) {
    const sides = sidesOf(gate).filter((side) => !done.has(side) && foots(side).length === 2);
    sides.forEach((side) => done.add(side));
    hang(sides, (side) => squaresOfSide(side)[1]);
  }
  for (const door of dungeon.doors) {
    const { x, y } = door;
    if (!is(x, y)) continue;
    const mine = dungeon.rooms.filter((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
    for (const [dx, dy] of BESIDE) {
      const beyond = { x: x + dx, y: y + dy };
      const side = sideBetween(door, beyond)!;
      const inside = mine.some((r) => beyond.x >= r.x && beyond.x < r.x + r.w && beyond.y >= r.y && beyond.y < r.y + r.h);
      if (inside || !is(beyond.x, beyond.y) || done.has(side)) continue;
      done.add(side);
      hang([side], () => beyond);
    }
  }

  const wall = kit.wall;
  const build = (side: string, into: { x: number; y: number }) => {
    if (done.has(side)) return;
    done.add(side);
    if (!need(wall, 'walls') || !wall) return;
    const { level, x, z } = lineOf(side, into);
    const [, , , w, high, d] = wall.asset;
    const turn = w >= d === level ? 0 : 6;
    const [wide, deep] = turn ? [d, w] : [w, d];
    const feet = foots(side);
    const top = Math.max(...feet) + HEADROOM;
    for (let y = Math.min(...feet); y < top - 0.3; y += high) lay(wall, x - wide / 2, y, z - deep / 2, turn);
  };
  for (const side of (dungeon.walls ?? []).flatMap(sidesOf)) {
    if (foots(side).length === 2) build(side, squaresOfSide(side)[1]);
  }
  for (const key of open) {
    const { x, y } = squareOf(key);
    for (const [dx, dy] of BESIDE) {
      const beyond = { x: x + dx, y: y + dy };
      if (!is(beyond.x, beyond.y)) build(sideBetween({ x, y }, beyond)!, beyond);
    }
  }

  // ----- what stands on it
  const topOf = new Map<string, number>();
  const used = new Set<string>();
  for (const key of open) {
    const kind = terrain[key];
    if (!kind || GROUND.has(kind) || kind === 'stairs' || used.has(key)) continue;
    const at = squareOf(key);
    const { x, y } = at;
    if (flights.has(key) || landing(x, y)) continue;
    const foot = footOf(x, y);
    const pair = LONG.has(kind)
      ? ([[1, 0], [0, 1]] as const).find(([dx, dy]) => {
          const other = `${x + dx},${y + dy}`;
          return terrain[other] === kind && open.has(other) && !used.has(other) && footOf(x + dx, y + dy) === foot && !landing(x + dx, y + dy);
        })
      : undefined;
    const long = pair && kit.thing(kind, 2);
    const pick = long ?? need(kit.thing(kind, 1), kind);
    if (!pick) continue;
    const [dx, dy] = long ? pair! : [0, 0];
    const [, , , w, h, d] = pick.asset;
    // Along the two squares it is on, or along the row of its own kind.
    const row = long ? !!dx : [1, -1].some((i) => terrain[`${x + i},${y}`] === kind) || ![1, -1].some((i) => terrain[`${x},${y + i}`] === kind);
    stand(pick, (x % STOREY) + 0.5 + dx / 2, foot, height - 0.5 - y - dy / 2, w >= d === row ? 0 : 6);
    for (const mine of [key, `${x + dx},${y + dy}`]) {
      used.add(mine);
      topOf.set(mine, foot + (h <= 1.5 ? h : 0));
    }
  }
  const lit = new Set<string>();
  for (const { label, at } of map.lights ?? []) {
    const key = keyOf(at);
    if (!open.has(key) || lit.has(key)) continue;
    lit.add(key);
    const id = LIGHT_KINDS.find((kind) => kind.label === label)?.id ?? 'torch';
    if (id === 'darkness' || (terrain[key] === 'brazier' && used.has(key))) continue;
    const kinds = [id === 'bullseye' ? 'lantern' : id, 'torch', 'lantern', 'candle', 'fire'];
    const pick = need(kinds.map(kit.light).find(Boolean), 'lights');
    if (pick) stand(pick, (at.x % STOREY) + 0.5, topOf.get(key) ?? footOf(at.x, at.y), height - 0.5 - at.y);
  }

  return { slabs: await cut(out, most), pieces: out.length, missing: [...missing] };
}

// ------------------------------------------------------------- into parts

/** Whole squares round the tiles, as the reader measures them. */
function extentOf(pieces: Placed[]) {
  const e = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const { box } of pieces) {
    if (!box) continue;
    e.x0 = Math.min(e.x0, Math.floor(box.x0 + 0.02));
    e.z0 = Math.min(e.z0, Math.floor(box.z0 + 0.02));
    e.x1 = Math.max(e.x1, Math.ceil(box.x1 - 0.02));
    e.z1 = Math.max(e.z1, Math.ceil(box.z1 - 0.02));
  }
  return e;
}

/** As few slabs as TaleSpire will take, halved by squares until each is small enough. */
async function cut(all: Placed[], most: number): Promise<SlabOut[]> {
  const half = (n: number) => Math.floor(n * 2 + 0.01) / 2;
  const low = (pieces: Placed[], axis: 'x' | 'y' | 'z') => half(pieces.reduce((least, p) => Math.min(least, p[axis]), Infinity));
  const whole = extentOf(all);
  const ground = low(all, 'y');
  const out: SlabOut[] = [];
  const work = async (pieces: Placed[]): Promise<void> => {
    if (!pieces.length) return;
    // No number in a slab may be below nought, and TaleSpire's own start there.
    const by = { x: low(pieces, 'x'), y: low(pieces, 'y'), z: low(pieces, 'z') };
    const text = await slabText(pieces.map(({ id, x, y, z, turn }) => ({ id, x: x - by.x, y: y - by.y, z: z - by.z, turn })));
    const [cols, rows] = (['col', 'row'] as const).map((of) => {
      const [a, b] = pieces.reduce(([lo, hi], p) => [Math.min(lo, p[of]), Math.max(hi, p[of])], [Infinity, -Infinity]);
      return { of, mid: Math.floor((a + b) / 2), wide: b - a };
    });
    const { of, mid, wide } = cols.wide >= rows.wide ? cols : rows;
    if (text.length > most && wide) {
      await work(pieces.filter((p) => p[of] <= mid));
      await work(pieces.filter((p) => p[of] > mid));
      return;
    }
    const e = extentOf(pieces);
    out.push({ text, across: e.x1 - e.x0, down: e.z1 - e.z0, x: e.x0 - whole.x0, y: whole.z1 - e.z1, up: by.y - ground });
  };
  await work(all);
  return out;
}

const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** What was made, for whoever pastes it. */
export function slabsSaid({ slabs, pieces, missing }: SlabsOut, map: DungeonMapFields): string {
  const parts = slabs.length;
  const size = (n: number, one: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : `${one}s`}`;
  return [
    parts === 1
      ? `Made a slab of ${size(pieces, 'piece')}.`
      : `Made ${size(pieces, 'piece')} in ${parts} slabs, because TaleSpire takes no more than 30 KB in one. Paste each where its numbers say.`,
    ...(missing.length ? [`Your index.json has nothing that fits for ${listed(missing)}.`] : []),
    ...(map.layout?.rooms.some((room) => room.hidden) ? ['Hidden rooms are in it, so hide them on your board.'] : []),
    ...((map.layout?.storeys ?? 1) > 1 ? ['Each floor is built above the one before it, a cellar too.'] : []),
    'Traps and monsters are not in it.',
  ].join(' ');
}
