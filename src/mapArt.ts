import { exportAll, KEY_PREFIX, read, remove, write } from './persist';
import { MAP_SIZES } from './engine/dungeon';
import type { MapSize } from './engine/dungeon';
import { MAX_STOREYS, STOREY, storeyOf } from './engine/storeys';

/**
 * §175: a picture for a map. The battle map somebody drew or bought, laid
 * under the grid.
 *
 * The picture is kept once under its own key and a map only names it, because
 * a fight is saved on every hit and a two-megabyte picture inside it would be
 * saved along with each. What the map holds is `MapArt`: which picture, and
 * which squares it covers.
 *
 * ## What the players get
 *
 * A battle map shows every room, so the whole picture is the one thing that
 * must never leave the DM's device. It is cut there, eight squares by eight,
 * with every square the party has not found painted out before the piece is
 * encoded. A piece is sent when its found squares change and not otherwise,
 * so a step into a new room costs a phone a few pieces and not the map.
 *
 * ## A picture for each floor (§179)
 *
 * A map holds a list, at most one to a floor, and a picture lies where its
 * floor does: floor 2's starts at column 1000 like everything else on it. The
 * squares found and the pieces cut from them say which floor by where they are.
 */

export interface MapArt {
  id: string;
  /** Where it lies, in squares. One with a margin starts before its floor does. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Something a map draws: a picture and the squares it covers. */
export interface ArtPiece {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const ART_KEY = `${KEY_PREFIX}map-art:`;
/** Squares along one side of a piece. */
export const PIECE = 8;
const LONG_SIDE = 4096;
const MAX_BYTES = 8_000_000;
const IS_JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

/** It becomes the address of an image, so it may only be one. */
export const isPicture = (v: unknown): v is string => typeof v === 'string' && IS_JPEG.test(v);

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Which floor a picture is for. Not `storeyOf`: a margin puts its corner
 * before its floor's own, but never half way to the floor below.
 */
export const floorOf = (art: { x: number }): number => Math.round(art.x / STOREY);

/** The picture lying on one floor. */
export const pictureOn = (arts: MapArt[] | undefined, floor: number): MapArt | undefined =>
  arts?.find((art) => floorOf(art) === floor);

/** One floor's picture replaced, or taken up. */
export function layPicture(arts: MapArt[] | undefined, floor: number, art?: MapArt): MapArt[] | undefined {
  const next = [...(arts ?? []).filter((a) => floorOf(a) !== floor), ...(art ? [art] : [])];
  return next.length ? next : undefined;
}

/** What a save says lies under the map. Before §179 that was one picture, not a list. */
export function hydrateArt(raw: unknown): MapArt[] | undefined {
  let arts: MapArt[] | undefined;
  for (const one of Array.isArray(raw) ? raw : [raw]) {
    const art = hydratePicture(one);
    if (art) arts = layPicture(arts, floorOf(art), art);
  }
  return arts;
}

export function hydratePicture(raw: unknown): MapArt | undefined {
  const art = raw as Partial<MapArt> | null | undefined;
  if (!art || typeof art.id !== 'string' || !/^[a-z0-9]{4,40}$/.test(art.id)) return undefined;
  const { id, x, y, w, h } = art;
  if (!isNumber(x) || !isNumber(y) || !isNumber(w) || !isNumber(h)) return undefined;
  const floor = floorOf({ x });
  if (floor < 0 || floor >= MAX_STOREYS) return undefined;
  if (w < 1 || h < 1 || w > 400 || h > 400 || Math.abs(x - floor * STOREY) > 400 || Math.abs(y) > 400) return undefined;
  return { id, x, y, w, h };
}

/** The DM's own copies, whole. Nothing when no picture is on this device. */
export function artOf(arts: MapArt[] | undefined): ArtPiece[] | undefined {
  const pieces = (arts ?? []).flatMap(({ id, x, y, w, h }) => {
    const src = read(ART_KEY + id);
    return src ? [{ src, x, y, w, h }] : [];
  });
  return pieces.length ? pieces : undefined;
}

/** Every picture a kept table names, wherever in it the name is written. */
export const picturesIn = (text: string): string[] => [...new Set(text.match(/\b[0-9a-f]{20}\b/g))];

export const pictureOf = (id: string): string | null => read(ART_KEY + id);

/** One from the relay. */
export function addPicture(id: string, src: unknown): boolean {
  if (!isPicture(src) || src.length > MAX_BYTES) return false;
  write(ART_KEY + id, src);
  return true;
}

/**
 * Throw away pictures nothing names any more. Run once at start-up, when no
 * undo is holding on to one: a picture is in use if its id is written
 * anywhere else in the store.
 */
export async function sweepArt(): Promise<void> {
  const { data } = await exportAll();
  const pictures = Object.keys(data).filter((key) => key.startsWith(ART_KEY));
  if (!pictures.length) return;
  const rest = Object.entries(data).filter(([key]) => !key.startsWith(ART_KEY));
  for (const key of pictures) {
    const id = key.slice(ART_KEY.length);
    if (!rest.some(([, value]) => value.includes(id))) remove(key);
  }
}

// --------------------------------------------------------- taking one in

/** Pixels a square, as battle maps are usually exported. */
const USUAL = [140, 100, 70, 256, 128, 64, 50];

/**
 * How many squares across a picture is.
 *
 * Map makers write it in the file's name ("Old Mill 30x20.jpg"), and those who
 * do not tend to export at a round number of pixels a square. Failing both it
 * is a guess, and the box to correct it is right there.
 */
export function guessAcross(name: string, width: number, height: number, fallback: number): number {
  for (const [, a, b] of name.matchAll(/(\d{1,3})\s*[x×]\s*(\d{1,3})/gi)) {
    const [across, down] = [Number(a), Number(b)];
    if (across && down && Math.abs(across / down / (width / height) - 1) < 0.04) return across;
  }
  for (const pixels of USUAL) {
    const [across, down] = [width / pixels, height / pixels];
    if (Number.isInteger(across) && Number.isInteger(down) && across >= 8 && across <= 100) return across;
  }
  return fallback;
}

/** The smallest map a picture fits on, or the largest there is. */
export function sizeFor(w: number, h: number): MapSize {
  const sizes = Object.keys(MAP_SIZES) as MapSize[];
  return sizes.find((size) => w <= MAP_SIZES[size].width && h <= MAP_SIZES[size].height) ?? 'large';
}

export type ArtResult = { ok: true; art: MapArt } | { ok: false; error: string };

type Kept = { ok: true; id: string; width: number; height: number } | { ok: false; error: string };

/** Read a file, make it a size worth keeping, and keep it. */
async function keepPicture(file: File, longSide: number, most: number): Promise<Kept> {
  if (!file.type.startsWith('image/')) return { ok: false, error: 'That is not a picture.' };
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file);
  } catch {
    return { ok: false, error: 'This browser cannot open that picture. A JPEG, PNG or WebP works.' };
  }
  const shrink = Math.min(1, longSide / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * shrink);
  canvas.height = Math.round(picture.height * shrink);
  const context = canvas.getContext('2d');
  if (!context) return { ok: false, error: 'This browser would not draw the picture.' };
  // A PNG with holes in it gets the map's own paper behind them.
  context.fillStyle = '#e6ddc8';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const { width, height } = picture;
  picture.close();
  for (const quality of [0.85, 0.7, 0.5]) {
    const src = canvas.toDataURL('image/jpeg', quality);
    if (src.length > most) continue;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    write(ART_KEY + id, src);
    return { ok: true, id, width, height };
  }
  return { ok: false, error: 'That picture is too large to keep, even made smaller.' };
}

/** A map's picture. It lies on the first floor until moved. */
export async function takeArt(file: File, across: number): Promise<ArtResult> {
  const kept = await keepPicture(file, LONG_SIDE, MAX_BYTES);
  if (!kept.ok) return kept;
  const { id, width, height } = kept;
  const w = guessAcross(file.name, width, height, across);
  return { ok: true, art: { id, x: 0, y: 0, w, h: Math.round(((w * height) / width) * 100) / 100 } };
}

/** §191: a handout's. It goes to the phones whole, so it has to fit a message. */
export async function takePicture(file: File): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const kept = await keepPicture(file, 1600, 900_000);
  // A photograph of a page is busy enough to need it.
  return kept.ok || !file.type.startsWith('image/') ? kept : keepPicture(file, 1100, 900_000);
}

// ------------------------------------------------------ cutting it for players

/** One piece on the wire. An empty `src` takes back a piece sent earlier. */
export interface ArtCut {
  /** The map it belongs to, so a late piece cannot land on the next one. */
  map: string;
  /** Which piece: column and row, `PIECE` squares each, counted across the floors. */
  at: [number, number];
  src: string;
}

/** Pieces from one floor's corner to the next's. */
const FLOOR_PIECES = STOREY / PIECE;

export const isArtCut = (raw: unknown): raw is ArtCut => {
  const cut = raw as Partial<ArtCut> | null;
  return (
    !!cut &&
    typeof cut.map === 'string' &&
    Array.isArray(cut.at) &&
    cut.at.length === 2 &&
    cut.at.every((n) => Number.isInteger(n) && n >= 0) &&
    cut.at[0] < MAX_STOREYS * FLOOR_PIECES &&
    cut.at[0] % FLOOR_PIECES < 32 &&
    cut.at[1] < 32 &&
    (cut.src === '' || isPicture(cut.src))
  );
};

/**
 * One name for these pictures lying where they lie. Boiled down, because the
 * players are sent it: spelled out it would say how many floors there are.
 */
export function mapNameOf(arts: MapArt[]): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const char of arts.map(({ id, x, y, w, h }) => [id, x, y, w, h].join('_')).join('+')) {
    const code = char.charCodeAt(0);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
    [a, b] = [a ^ (b >>> 15), b ^ (a >>> 13)];
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** What the DM's screen hands over: the pictures, and the squares found. */
export interface FoundArt {
  art: MapArt[];
  squares: ReadonlySet<string>;
}

/** The found squares of each piece, by piece. The list doubles as its version. */
export function foundByPiece({ art: arts, squares }: FoundArt): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const byFloor = new Map(arts.map((art) => [floorOf(art), art]));
  for (const key of squares) {
    const [x, y] = key.split(',').map(Number);
    const art = byFloor.get(storeyOf({ x }));
    if (!art || x + 1 <= art.x || y + 1 <= art.y || x >= art.x + art.w || y >= art.y + art.h) continue;
    const piece = `${Math.floor(x / PIECE)},${Math.floor(y / PIECE)}`;
    const found = out.get(piece);
    if (found) found.push(key);
    else out.set(piece, [key]);
  }
  for (const found of out.values()) found.sort();
  return out;
}

/** Paint one piece: black, and the picture only through the found squares. */
function cutPiece(picture: HTMLImageElement, art: MapArt, piece: string, found: string[]): string {
  const [column, row] = piece.split(',').map(Number);
  // Whole blocks of sixteen, or JPEG would smear a square's edge into the next.
  const px = picture.naturalWidth / art.w < 40 ? 32 : 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PIECE * px;
  const context = canvas.getContext('2d');
  if (!context) return '';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.beginPath();
  for (const key of found) {
    const [x, y] = key.split(',').map(Number);
    context.rect((x - column * PIECE) * px, (y - row * PIECE) * px, px, px);
  }
  context.clip();
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, (art.x - column * PIECE) * px, (art.y - row * PIECE) * px, art.w * px, art.h * px);
  return canvas.toDataURL('image/jpeg', 0.8);
}

export const openPicture = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });

/**
 * Keeps the players' pieces up to date.
 *
 * `show` is called on every change to the fight and sends what is new.
 * `again` sends the lot, for a phone that has just joined or come back.
 */
export function artSender(send: (cut: ArtCut) => void, paint = cutPiece, open = openPicture) {
  let sent = new Map<string, string>();
  let name = '';
  // One at a time: a floor's picture is some sixty megabytes once it is open.
  let picture: { id: string; image: HTMLImageElement } | null = null;
  let last: FoundArt | null = null;
  let want: FoundArt | null = null;
  let busy = false;

  const opened = async (art: MapArt) => {
    if (picture?.id === art.id) return picture.image;
    const src = pictureOf(art.id);
    const image = src ? await open(src).catch(() => null) : null;
    if (image) picture = { id: art.id, image };
    return image;
  };

  const work = async () => {
    if (busy) return;
    busy = true;
    try {
      while (want) {
        const now: FoundArt = want;
        want = null;
        const map = mapNameOf(now.art);
        if (map !== name) sent = new Map();
        name = map;
        const pieces = foundByPiece(now);
        for (const piece of new Set([...pieces.keys(), ...sent.keys()])) {
          const found = pieces.get(piece) ?? [];
          const version = found.join(' ');
          if (sent.get(piece) === version) continue;
          const [column, row] = piece.split(',').map(Number);
          const art = pictureOn(now.art, storeyOf({ x: column * PIECE }));
          let src = '';
          if (found.length && art) {
            const image = await opened(art);
            // This floor's is not on the device, or will not open. The others may.
            if (!image) continue;
            src = paint(image, art, piece, found);
          }
          sent.set(piece, version);
          send({ map, at: [column, row], src });
        }
      }
    } finally {
      busy = false;
    }
  };

  return {
    show: (found: FoundArt | null) => {
      last = want = found;
      void work();
    },
    again: () => {
      // Kept as names with no version, so a piece since taken back is taken
      // back again rather than forgotten.
      for (const piece of sent.keys()) sent.set(piece, '?');
      want = last;
      void work();
    },
  };
}

/** The pieces a player's device holds, for one map at a time. */
export interface HeldArt {
  map: string;
  pieces: Record<string, string>;
}

export function holdArt(held: HeldArt | null, { map, at, src }: ArtCut): HeldArt {
  const pieces = held?.map === map ? { ...held.pieces } : {};
  if (src) pieces[at.join(',')] = src;
  else delete pieces[at.join(',')];
  return { map, pieces };
}

/** Those pieces as something to draw, if they are for the map on the table. */
export function heldPieces(held: HeldArt | null | undefined, map: string | undefined): ArtPiece[] | undefined {
  if (!held || !map || held.map !== map) return undefined;
  return Object.entries(held.pieces).map(([at, src]) => {
    const [column, row] = at.split(',').map(Number);
    return { src, x: column * PIECE, y: row * PIECE, w: PIECE, h: PIECE };
  });
}
