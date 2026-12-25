import { MAP_SIZES } from './engine/dungeon';
import type { MapSize } from './engine/dungeon';
import { MAX_BYTES, storePicture } from './mapArt';
import type { MapArt } from './mapArt';

/**
 * §216: taking a picture in, apart from `mapArt.ts` because the front page
 * loads that one and only two screens ever open a file.
 */

/** §219: a map from another tool, by its name. `uvtt.ts` reads them. */
export const FOREIGN = '.uvtt,.dd2vtt,.df2vtt';
export const isForeign = (name: string): boolean => /\.(uvtt|dd2vtt|df2vtt)$/i.test(name);

const LONG_SIDE = 4096;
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
    if (Number.isInteger(across) && Number.isInteger(down) && across >= 8 && across <= MAP_SIZES.giant.width) return across;
  }
  return fallback;
}

/** The smallest map a picture fits on, or the largest there is. */
export function sizeFor(w: number, h: number): MapSize {
  const sizes = Object.keys(MAP_SIZES) as MapSize[];
  return sizes.find((size) => w <= MAP_SIZES[size].width && h <= MAP_SIZES[size].height) ?? 'giant';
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
    return { ok: true, id: storePicture(src), width, height };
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
