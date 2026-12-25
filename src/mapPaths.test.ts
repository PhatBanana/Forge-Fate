import { describe, expect, it } from 'vitest';
import { CELL, regionPath } from './mapPaths';

/** Every square a path covers, read back out of it. */
const covered = (path: string) =>
  [...path.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)v([\d.]+)h-([\d.]+)z/g)].flatMap(([, x, y, w, h, back]) => {
    expect(Number(h)).toBe(CELL);
    expect(back).toBe(w);
    return Array.from({ length: Number(w) / CELL }, (_, i) => `${Number(x) / CELL + i},${Number(y) / CELL}`);
  });

describe('a region drawn as one path (§225)', () => {
  it('covers each square once, whatever order they come in', () => {
    const squares = [{ x: 3, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 5, y: 1 }, { x: 1, y: 0 }];
    expect(covered(regionPath(squares)).sort()).toEqual(['1,0', '1,1', '2,1', '3,1', '5,1']);
  });

  it('joins neighbours in a row, and nothing across a row end', () => {
    expect(regionPath([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 1 }]).match(/M/g)).toHaveLength(2);
    expect(regionPath([])).toBe('');
  });
});
