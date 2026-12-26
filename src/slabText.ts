import { read, write } from './persist';

/**
 * §222: what TaleSpire writes down, read as it is.
 *
 * A slab is the text TaleSpire copies when somebody shares a build: base64
 * over gzip over a list of pieces, which says which asset, where, and how far
 * it is turned. It does not say what any asset is. That is in the `index.json`
 * inside each TaleSpire install, and nobody publishes one.
 *
 * `slab.ts` makes a map of the two.
 */
export interface Piece {
  /** The asset, as 32 hex digits. */
  id: string;
  x: number;
  y: number;
  z: number;
  /** Clockwise from above, in steps of 15 degrees. */
  turn: number;
}

const MAGIC = 0xd1ceface;
/** TaleSpire stops at 30 KB packed. This is room for a quarter of a million pieces. */
const MOST_BYTES = 2_000_000;

async function unpacked(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const pipe = new DecompressionStream('gzip');
  const into = pipe.writable.getWriter();
  // A bad file fails on both ends. The reading end is where it is caught.
  void into.write(bytes).catch(() => undefined);
  void into.close().catch(() => undefined);
  const from = pipe.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (let part = await from.read(); !part.done; part = await from.read()) {
    size += part.value.length;
    if (size > MOST_BYTES) {
      void from.cancel().catch(() => undefined);
      throw new Error('too large');
    }
    parts.push(part.value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** .NET writes the first three groups of an id backwards. */
const ID_ORDER = [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15];

/** The pieces in a slab's text, or null when it is not one. */
export async function readSlab(text: string): Promise<Piece[] | null> {
  const packed = text.replace(/[`\s]/g, '');
  if (!packed) return null;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await unpacked(Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
  const view = new DataView(bytes.buffer);
  if (bytes.length < 10 || view.getUint32(0, true) !== MAGIC || view.getUint16(4, true) !== 2) return null;
  const kinds = view.getUint16(6, true);
  let at = 10 + kinds * 20;
  if (at > bytes.length) return null;
  const pieces: Piece[] = [];
  for (let k = 0; k < kinds; k++) {
    const head = 10 + k * 20;
    const id = ID_ORDER.map((i) => bytes[head + i].toString(16).padStart(2, '0')).join('');
    const count = view.getUint16(head + 16, true);
    if (at + count * 8 > bytes.length) return null;
    for (let i = 0; i < count; i++, at += 8) {
      const [low, high] = [view.getUint32(at, true), view.getUint32(at + 4, true)];
      pieces.push({
        id,
        x: (low & 0x3ffff) / 100,
        y: ((low >>> 18) | ((high & 0xf) << 14)) / 100,
        z: ((high >>> 4) & 0x3ffff) / 100,
        turn: ((high >>> 22) & 31) % 24,
      });
    }
  }
  return pieces.length ? pieces : null;
}

/**
 * Its name and group, its tags, a tile or a prop, its size, and for a prop
 * where its middle is. `sides` is for a tile with a wall along some of its
 * edges and room beside it: 1 for the edge at the least z, 2 for the least x,
 * 4 and 8 for the ones across from them.
 */
export type Asset = [
  title: string, tags: string, tile: 0 | 1, w: number, h: number, d: number, x: number, y: number, z: number, sides?: number,
];
export type Catalogue = Record<string, Asset>;

/** The tag put on a piece TaleSpire no longer offers. */
export const WITHDRAWN = 'withdrawn';

const CATALOGUE_KEY = 'dnd-forge:talespire:v1';

/** Sets whose walls are a whole square through. */
const THICK = /\bcastle wall|\bsewer|\bburrow/;

/**
 * §223: which edges of a tile have a wall.
 *
 * Many wall tiles are a square or two across because a piece of floor comes
 * with them, or because they go round a corner. A tile is put together from
 * models, and where the wall ones are says which edge they run along. A corner
 * is often one model, and those all run along the two edges nearest nought.
 */
function sidesOf(title: string, w: number, h: number, d: number, models: unknown): number {
  if (Math.min(w, d) < 0.9 || h < 1.4) return 0;
  if (THICK.test(title) && !/\bfloor/.test(title)) return 0;
  if (/corner/.test(title)) return /filler|inner/.test(title) ? 0 : 3;
  let sides = 0;
  for (const model of Array.isArray(models) ? models : []) {
    const [name, at] = [model?.LoaderData?.AssetName, model?.Position];
    if (typeof name !== 'string' || !/wall(?!base|_base)/i.test(name) || !at) continue;
    const [lowX, lowZ, highX, highZ] = [at.x <= 0.35, at.z <= 0.35, at.x >= w - 0.35, at.z >= d - 0.35];
    // One in the very corner is a post.
    if ((lowX || highX) === (lowZ || highZ)) continue;
    sides |= lowZ ? 1 : lowX ? 2 : highZ ? 4 : 8;
  }
  return sides;
}

/** TaleSpire's `index.json`, cut down to what is used here. Null when it is not one. */
export function readIndex(text: string): Catalogue | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  const out: Catalogue = {};
  const round = (n: unknown) => Math.round(Number(n) * 100) / 100;
  for (const [list, tile] of [[raw?.Tiles, 1], [raw?.Props, 0]] as const) {
    for (const one of Array.isArray(list) ? list : []) {
      const box = one?.ColliderBoundsBound;
      const [mid, half] = [box?.m_Center, box?.m_Extent];
      if (typeof one?.Id !== 'string' || !half) continue;
      const words = (all: unknown[]) =>
        all.filter((word) => typeof word === 'string').join(' | ').toLowerCase().replace(/_/g, ' ').slice(0, 120);
      const title = words([one.Name, one.GroupTag]);
      const [w, h, d] = [half.x, half.y, half.z].map((n) => round(n * 2));
      const [x, y, z] = [mid?.x, mid?.y, mid?.z].map((n) => round(n ?? 0));
      if ([w, h, d, x, y, z].every(Number.isFinite)) {
        const sides = tile && sidesOf(title, w, h, d, one.Assets);
        // §272: a withdrawn piece is still read in old builds, and never put in a new one.
        const tags = [...(one.IsDeprecated ? [WITHDRAWN] : []), ...(Array.isArray(one.Tags) ? one.Tags : [])];
        out[one.Id.replace(/-/g, '').toLowerCase()] = [
          title, words(tags), tile, w, h, d, x, y, z, ...(sides ? ([sides] as const) : ([] as const)),
        ];
      }
    }
  }
  return Object.keys(out).length ? out : null;
}

export function loadCatalogue(): Catalogue {
  try {
    const raw = JSON.parse(read(CATALOGUE_KEY) ?? '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

/** Another pack's assets put with the ones already known. Answers how many there are. */
export function addCatalogue(more: Catalogue): number {
  const all = { ...loadCatalogue(), ...more };
  write(CATALOGUE_KEY, JSON.stringify(all));
  return Object.keys(all).length;
}

// ------------------------------------------------ without the index.json

/** How far a build's own squares are off whole numbers. */
export function phaseOf(corners: { x: number; z: number }[]): { x: number; z: number } {
  const common = (axis: 'x' | 'z') => {
    const seen = new Map<number, number>();
    for (const at of corners) {
      const part = (((Math.round(at[axis] * 20) % 20) + 20) % 20) / 20;
      seen.set(part, (seen.get(part) ?? 0) + 1);
    }
    return [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  };
  return { x: common('x'), z: common('z') };
}

/** Are these two squares apart where they are neighbours, and never one? */
function spaced(all: Piece[], alongX?: boolean): boolean {
  const at = new Set(all.map((p) => `${p.x},${p.y},${p.z}`));
  let two = false;
  for (const { x, y, z, turn } of all) {
    const level = alongX === undefined ? null : alongX === (turn % 12 === 0);
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      if (level !== null && level !== !!dx) continue;
      if (at.has(`${x + dx},${y},${z + dz}`)) return false;
      if (at.has(`${x + dx * 2},${y},${z + dz * 2}`)) two = true;
    }
  }
  return two;
}

/** How far apart two of them standing one straight above the other usually are. */
function stacked(all: Piece[]): number {
  const columns = new Map<string, number[]>();
  for (const { x, y, z } of all) {
    const key = `${x},${z}`;
    const column = columns.get(key);
    if (column) column.push(y);
    else columns.set(key, [y]);
  }
  const seen = new Map<number, number>();
  for (const ys of columns.values()) {
    ys.sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) {
      const gap = Math.round((ys[i] - ys[i - 1]) * 100) / 100;
      if (gap > 0.2) seen.set(gap, (seen.get(gap) ?? 0) + 1);
    }
  }
  return [...seen].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? Infinity;
}

/**
 * What the pieces must be, going only by where they sit.
 *
 * Tiles snap to half squares and props hardly ever do. A tile half a square
 * deep, which is what a wall is, sits on a half square in one direction only,
 * and that direction turns with it. A whole square of floor does not.
 */
export function guessed(pieces: Piece[]): Catalogue {
  const kinds = new Map<string, Piece[]>();
  for (const piece of pieces) {
    const same = kinds.get(piece.id);
    if (same) same.push(piece);
    else kinds.set(piece.id, [piece]);
  }
  const on = (n: number) => Math.abs(n * 2 - Math.round(n * 2)) < 0.03;
  const tiles = [...kinds].filter(([, all]) => all.every((p) => on(p.x) && on(p.z) && p.turn % 6 === 0));
  const phase = phaseOf(tiles.flatMap(([, all]) => all));
  const out: Catalogue = {};
  for (const [id, all] of tiles) {
    // Where the half squares are, across the piece and along it, from its own side.
    let [byX, byZ] = [0, 0];
    for (const p of all) {
      const half = [Math.round((p.x - phase.x) * 2) & 1, Math.round((p.z - phase.z) * 2) & 1];
      if (p.turn % 12) half.reverse();
      byX += half[0];
      byZ += half[1];
    }
    const apart = stacked(all);
    if (byX && byZ) continue; // A post or trim. Too small to stand on or hide behind.
    if (byX + byZ > 1) {
      const h = Math.min(4, Math.max(1, apart === Infinity ? 2 : apart));
      const long = all.length > 3 && spaced(all, !!byZ) ? 2 : 1;
      out[id] = byZ ? ['wall', '', 1, long, h, 0.5, 0, 0, 0] : ['wall', '', 1, 0.5, h, long, 0, 0, 0];
    } else {
      const wide = all.length > 3 && spaced(all) ? 2 : 1;
      // Blocks of cliff are up to two high and stand on each other. Further apart
      // than that and it is one floor over another, with a room between.
      out[id] = ['ground', '', 1, wide, apart > 2 ? 0.5 : apart, wide, 0, 0, 0];
    }
  }
  return out;
}
