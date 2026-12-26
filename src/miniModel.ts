import { isMini, MINI_HEAD } from './mapArt';

/**
 * §274: a miniature from a file, as the short string this app keeps and sends.
 *
 * A sculpt off the web is anything from two thousand triangles to three
 * million, with pictures wrapped round it. A token on a table is the size of a
 * thumb. So what is kept is a shape of at most `MOST_TRIANGLES`, with one
 * colour to a corner and no pictures, which is how every other miniature on
 * the board is made (`figures.ts`) and comes to about as much as a photograph.
 *
 * The bytes: how many corners and triangles, the size of the box in squares,
 * then each corner's place in that box, the triangles, and the colours. The
 * feet are at the bottom of the box and it is centred on the square. This file
 * knows no 3D library, so what a phone does with a stranger's string can be
 * read in one place.
 */
export interface MiniShape {
  /** x, y and z for each corner, in squares. */
  at: Float32Array;
  /** Three corners to a triangle. */
  index: Uint16Array;
  /** Red, green and blue for each corner, as a screen has them. */
  rgb: Uint8Array;
}

export const MOST_TRIANGLES = 12_000;
/** As tall as a person on this board, unless that would make it too wide. */
export const TALL = 1.05;
export const WIDE = 1.25;
const STEPS = 65_535;
const HEAD = 20;

export function boxOf(at: ArrayLike<number>): { min: number[]; size: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < at.length; i++) {
    const axis = i % 3;
    if (at[i] < min[axis]) min[axis] = at[i];
    if (at[i] > max[axis]) max[axis] = at[i];
  }
  return { min, size: max.map((v, i) => v - min[i]) };
}

/** Stood on its square at the size of a person, and written down. */
export function packMini({ at, index, rgb }: MiniShape): string {
  const { min, size } = boxOf(at);
  const scale = Math.min(TALL / size[1], WIDE / Math.max(size[0], size[2]));
  if (!Number.isFinite(scale) || !(scale > 0)) throw new Error('There is no shape in that file.');
  const corners = at.length / 3;
  const bytes = new Uint8Array(HEAD + corners * 9 + index.length * 2);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, corners, true);
  view.setUint32(4, index.length / 3, true);
  size.forEach((v, axis) => view.setFloat32(8 + axis * 4, v * scale, true));
  let to = HEAD;
  for (let i = 0; i < at.length; i++, to += 2) {
    const axis = i % 3;
    view.setUint16(to, size[axis] ? Math.round(((at[i] - min[axis]) / size[axis]) * STEPS) : 0, true);
  }
  for (const corner of index) {
    view.setUint16(to, corner, true);
    to += 2;
  }
  bytes.set(rgb, to);
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return MINI_HEAD + btoa(text);
}

/** What a string says, or nothing when any of it does not add up. */
export function readMini(src: string): MiniShape | null {
  if (!isMini(src)) return null;
  let text: string;
  try {
    text = atob(src.slice(MINI_HEAD.length));
  } catch {
    return null;
  }
  if (text.length < HEAD) return null;
  const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const corners = view.getUint32(0, true);
  const triangles = view.getUint32(4, true);
  if (!corners || !triangles || corners > STEPS || triangles > MOST_TRIANGLES) return null;
  if (bytes.length !== HEAD + corners * 9 + triangles * 6) return null;
  const size = [8, 12, 16].map((from) => view.getFloat32(from, true));
  // A size of its own choosing would let one string cover the board.
  if (!size.every((v) => v >= 0 && v < WIDE + 0.01)) return null;

  const at = new Float32Array(corners * 3);
  let from = HEAD;
  for (let i = 0; i < at.length; i++, from += 2) {
    const axis = i % 3;
    at[i] = (view.getUint16(from, true) / STEPS - (axis === 1 ? 0 : 0.5)) * size[axis];
  }
  const index = new Uint16Array(triangles * 3);
  for (let i = 0; i < index.length; i++, from += 2) {
    index[i] = view.getUint16(from, true);
    if (index[i] >= corners) return null;
  }
  return { at, index, rgb: bytes.slice(from) };
}

/** Whether it is all one colour, as anything off a 3D printing site is. */
export const isPlain = ({ rgb }: MiniShape): boolean => rgb.every((v, i) => v === rgb[i % 3]);

const changed = (src: string, change: (shape: MiniShape) => void): string => {
  const shape = readMini(src);
  if (!shape) return src;
  change(shape);
  return packMini(shape);
};

/** A quarter turn on the spot, or a quarter tip forward. Files disagree about which way is up. */
export const turnMini = (src: string, how: 'turn' | 'tip'): string =>
  changed(src, ({ at }) => {
    for (let i = 0; i < at.length; i += 3) {
      const [x, y, z] = [at[i], at[i + 1], at[i + 2]];
      at.set(how === 'turn' ? [z, y, -x] : [x, -z, y], i);
    }
  });

/** `#rrggbb`, all over. */
export const paintMini = (src: string, colour: string): string =>
  changed(src, ({ rgb }) => {
    const paint = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
    for (let i = 0; i < rgb.length; i++) rgb[i] = paint[i % 3];
  });
