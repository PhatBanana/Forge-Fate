// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { lineKnown, MOST_POINTS, MOST_STROKES, readInk } from './ink';
import type { Stroke } from './ink';
import { addStroke, drawnFrom, INKS, keepInk, lineOf, lineOnMap, MOST_EACH, pointsOf, rubOut, tintFor } from './inkLines';
import { emptyEncounter } from './encounter';
import { activeEncounter, updateEncounter } from './storage';
import { fighter, rosterOf, wizard } from './test/factories';

const stroke = (id: string, from: string | null = null, line = [0, 0, 16, 16]): Stroke => ({ id, from, by: 'x', tint: 0, line });

describe('§227: a line', () => {
  it('keeps the corners and drops the points between', () => {
    const across = Array.from({ length: 50 }, (_, i) => ({ x: i / 10, y: 1 }));
    expect(lineOf([...across, { x: 4.9, y: 3 }])).toEqual([0, 16, 78, 16, 78, 48]);
  });

  it('is a dot when the hand did not move, and nothing for no points', () => {
    expect(lineOf([{ x: 1, y: 1 }, { x: 1, y: 1 }])).toEqual([16, 16, 16, 16]);
    expect(lineOf([{ x: 1, y: 1 }])).toEqual([16, 16, 16, 16]);
    expect(lineOf([])).toBeNull();
  });

  it('fits a long scribble in what may be sent, and that reads back', () => {
    const scribble = Array.from({ length: 4000 }, (_, i) => ({ x: 20 + 15 * Math.sin(i), y: 14 + 12 * Math.cos(i * 1.7) }));
    const line = lineOf(scribble)!;
    expect(line.length).toBeLessThanOrEqual(MOST_POINTS * 2);
    expect(readInk([stroke('a', null, line)])).toHaveLength(1);
    expect(pointsOf(line)).toHaveLength(line.length / 2);
  });

  it('has to be on the map and on one storey', () => {
    const size = { width: 36, height: 27, storeys: 2 } as never;
    expect(lineOnMap([0, 0, 36 * 16, 27 * 16], size)).toBe(true);
    expect(lineOnMap([1001 * 16, 0, 1005 * 16, 16], size)).toBe(true);
    expect(lineOnMap([16, 0, 1005 * 16, 16], size)).toBe(false);
    expect(lineOnMap([2001 * 16, 0, 2005 * 16, 16], size)).toBe(false);
  });

  it('is known by the ground under it and beside it, and never over a secret', () => {
    const known = new Set(['1,1', '2,1', '3,1']);
    const at = (...n: number[]) => n.map((v) => v * 16 + 8);
    expect(lineKnown(at(1, 1, 3, 2), known)).toBe(true);
    expect(lineKnown(at(1, 1, 9, 1), known)).toBe(false);
    // Known ends and dark ground between.
    expect(lineKnown(at(1, 1, 20, 1), new Set(['1,1', '20,1']))).toBe(false);
    expect(lineKnown(at(1, 1, 9, 1), null)).toBe(true);
    expect(lineKnown(at(1, 1, 9, 1), null, new Set(['5,1']))).toBe(false);
  });
});

describe('§227: the list of them', () => {
  it('reads only what is a line', () => {
    const bad = [null, 4, { id: 'a' }, stroke('a', null, [1, 2]), stroke('a', null, [1, 2, 3.5, 4]), stroke('a', null, [1, 2, -3, 4]), stroke('a', null, [1, 2, 3, 4, 5]), { ...stroke('a'), tint: 'red' }];
    expect(readInk([...bad, stroke('good')])).toEqual([stroke('good')]);
    expect(readInk('no')).toEqual([]);
    expect(readInk(Array.from({ length: 200 }, (_, i) => stroke(`${i}`)))).toHaveLength(MOST_STROKES);
  });

  it('lets a player keep so many, and never at the cost of the others', () => {
    let list = [stroke('dm')];
    for (let i = 0; i < MOST_EACH + 5; i++) list = addStroke(list, stroke(`p${i}`, 'c0'));
    expect(list).toHaveLength(MOST_EACH + 1);
    expect(list[0].id).toBe('dm');
    expect(list[1].id).toBe('p5');
    expect(addStroke(list, stroke('p9', 'c0'))).toBe(list);
  });

  it('rubs out one, or all of one person’s', () => {
    const list = [stroke('a', 'c0'), stroke('b', 'c0'), stroke('c', 'c1')];
    expect(rubOut(list, 'c0', 'a').map((s) => s.id)).toEqual(['b', 'c']);
    expect(rubOut(list, 'c0', 'c')).toHaveLength(3);
    expect(rubOut(list, 'c0').map((s) => s.id)).toEqual(['c']);
  });

  it('gives each their own ink, and marks what the players do not see', () => {
    const roster = rosterOf(fighter(), wizard());
    expect([null, 'c0', 'c1'].map((id) => tintFor(roster, id))).toEqual([0, 1, 2]);
    expect(tintFor({ entries: Array(40).fill(roster.entries[0]) }, 'c0')).toBeLessThan(INKS.length);
    const [a, b] = [stroke('a'), stroke('b')];
    expect(drawnFrom([a, b], [a]).map((d) => d.hidden)).toEqual([undefined, true]);
    expect(drawnFrom([a, b]).some((d) => d.hidden)).toBe(false);
  });

  it('stays through an undo on the same map, and not one to another map', () => {
    const on = (mapSeed: string, drawings?: Stroke[]) =>
      updateEncounter(rosterOf(fighter()), { ...emptyEncounter(), mapRooms: 5, mapSeed, ...(drawings && { drawings }) });
    const now = on('a', [stroke('now')]);
    expect(activeEncounter(keepInk(on('a'), now)).drawings).toEqual([stroke('now')]);
    expect(activeEncounter(keepInk(on('b', [stroke('old')]), now)).drawings).toEqual([stroke('old')]);
  });
});
