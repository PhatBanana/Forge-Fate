import { describe, expect, it } from 'vitest';
import { isMini, MINI_HEAD } from './mapArt';
import { boxOf, isPlain, MOST_TRIANGLES, packMini, paintMini, readMini, TALL, turnMini, WIDE } from './miniModel';
import type { MiniShape } from './miniModel';

/** A leaning post, 10 across, 40 tall and 20 deep, somewhere off in its file. Its top corner is red. */
const post: MiniShape = {
  at: new Float32Array([100, 7, 50, 110, 7, 50, 100, 7, 70, 110, 47, 70]),
  index: new Uint16Array([0, 1, 2, 1, 3, 2, 0, 3, 1, 0, 2, 3]),
  rgb: new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9, 9, 200, 10, 20]),
};
const src = packMini(post);
const near = (got: ArrayLike<number>, want: number[]) =>
  want.forEach((v, i) => expect(got[i], `${i}`).toBeCloseTo(v, 3));

/** The same string with some of its bytes changed. */
const forged = (change: (view: DataView) => void, more = 0): string => {
  const bytes = Uint8Array.from(atob(src.slice(MINI_HEAD.length)), (c) => c.charCodeAt(0));
  const longer = new Uint8Array(bytes.length + more);
  longer.set(bytes.subarray(0, longer.length));
  change(new DataView(longer.buffer));
  return MINI_HEAD + btoa(String.fromCharCode(...longer));
};

describe('a miniature as a string (§274)', () => {
  it('stands on its square at the size of a person, whatever its file measured in', () => {
    const shape = readMini(src)!;
    const { min, size } = boxOf(shape.at);
    near(size, [TALL / 4, TALL, TALL / 2]);
    near(min, [-TALL / 8, 0, -TALL / 4]);
    expect(shape.index).toEqual(post.index);
    expect(shape.rgb).toEqual(post.rgb);
    expect(isMini(src)).toBe(true);
  });

  it('is kept to its square when it is wider than it is tall', () => {
    const at = post.at.map((v, i) => (i % 3 === 0 ? v * 100 : v));
    near(boxOf(readMini(packMini({ ...post, at }))!.at).size, [WIDE, WIDE / 25, WIDE / 50]);
  });

  it('may be flat, and may not be nothing', () => {
    const flat = readMini(packMini({ ...post, at: post.at.map((v, i) => (i % 3 === 2 ? 5 : v)) }))!;
    expect(boxOf(flat.at).size[2]).toBe(0);
    expect(flat.at.every(Number.isFinite)).toBe(true);
    expect(() => packMini({ ...post, at: new Float32Array(12) })).toThrow('no shape');
  });

  it('is nothing at all when any of it does not add up', () => {
    expect(readMini(forged(() => {}))).not.toBeNull();
    const bad: [string, string][] = [
      ['another kind of thing', 'data:image/jpeg;base64,AAAA'],
      ['too short', MINI_HEAD + 'AAAA'],
      ['not base64', MINI_HEAD + 'A'],
      ['no corners', forged((v) => v.setUint32(0, 0, true))],
      ['more corners than it holds', forged((v) => v.setUint32(0, 5, true))],
      ['billions of triangles', forged((v) => v.setUint32(4, 0xffffffff, true))],
      ['one byte over', forged(() => {}, 1)],
      ['as big as the map', forged((v) => v.setFloat32(8, 40, true))],
      ['no size', forged((v) => v.setFloat32(12, NaN, true))],
      ['inside out', forged((v) => v.setFloat32(12, -1, true))],
      ['a corner that is not there', forged((v) => v.setUint16(20 + 24, 4, true))],
    ];
    for (const [why, text] of bad) expect(readMini(text), why).toBeNull();
  });

  it('is never more than a phone can draw', () => {
    const index = new Uint16Array((MOST_TRIANGLES + 1) * 3).map((_, i) => i % 3);
    expect(readMini(packMini({ ...post, index }))).toBeNull();
    expect(readMini(packMini({ ...post, index: index.slice(3) }))).not.toBeNull();
  });

  it('turns on the spot, and is the same after four', () => {
    const once = turnMini(src, 'turn');
    near(boxOf(readMini(once)!.at).size, [TALL / 2, TALL, TALL / 4]);
    // The far corner on the right goes to the near one.
    const { at } = readMini(src)!;
    near(readMini(once)!.at.subarray(9, 12), [at[11], at[10], -at[9]]);
    const four = turnMini(turnMini(turnMini(once, 'turn'), 'turn'), 'turn');
    near(readMini(four)!.at, [...at]);
  });

  it('stands up when it came in lying down', () => {
    // Up is z in this one, so it lies on its back with its head away from us.
    const lying = packMini({ ...post, at: post.at.map((_, i, all) => (i % 3 === 0 ? all[i] : i % 3 === 1 ? all[i + 1] : -all[i - 1])) });
    const stood = readMini(turnMini(lying, 'tip'))!;
    near(boxOf(stood.at).size, [TALL / 4, TALL, TALL / 2]);
    near(stood.at, [...readMini(src)!.at]);
  });

  it('takes one colour all over, and says when it has only one', () => {
    expect(isPlain(readMini(src)!)).toBe(false);
    const painted = readMini(paintMini(src, '#0a64ff'))!;
    expect(isPlain(painted)).toBe(true);
    expect([...painted.rgb.subarray(9)]).toEqual([10, 100, 255]);
    near(painted.at, [...readMini(src)!.at]);
    expect(paintMini('nonsense', '#ffffff')).toBe('nonsense');
  });
});
