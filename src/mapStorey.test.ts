import { describe, expect, it, vi } from 'vitest';
import { onStorey } from './mapStorey';
import { dungeonFrom } from './engine/dungeon';
import type { MapCoreProps } from './components/mapContract';

const dungeon = dungeonFrom('x', 'small', 0, {
  rooms: [
    { id: 1, x: 1, y: 1, w: 6, h: 6 },
    { id: 2, x: 1003, y: 3, w: 6, h: 6 },
  ],
  corridors: [{ points: [{ x: 1008, y: 5 }, { x: 1012, y: 5 }, { x: 1012, y: 5 }] }],
  doors: [{ x: 1008, y: 5 }],
  storeys: 2,
  flights: [{ x: 4, y: 4 }],
});
const token = (id: string, x: number, more = {}) => ({ id, label: id, title: id, kind: 'monster' as const, at: { x, y: 4 }, ...more });
const props: MapCoreProps = {
  dungeon,
  terrain: { '2,2': 'pillar', '1005,5': 'water' },
  elevation: { '1006,6': 2 },
  sprung: ['2,3', '1004,5'],
  ways: [{ at: { x: 2, y: 2 }, label: 'Out' }, { at: { x: 1003, y: 6 }, label: 'Up' }],
  tokens: [
    token('a', 3),
    token('b', 1005, { walk: { seq: 1, route: [{ x: 3, y: 4 }, { x: 4, y: 4 }, { x: 1004, y: 4 }, { x: 1005, y: 4 }] }, lunge: { seq: 1, toward: { x: 4, y: 4 } } }),
  ],
  zones: [{ id: 'z', label: 'Fog', tint: 1, origin: { x: 1, y: 1 }, squares: [{ x: 1, y: 1 }] }],
  sight: [{ from: { x: 3, y: 4 }, to: { x: 1005, y: 4 }, visible: false }],
  reach: [{ at: { x: 4, y: 4 } }, { at: { x: 1004, y: 4 }, dash: true }],
  fog: { visible: new Set(['1004,4']), explored: new Set(['3,4', '1004,4']) },
  focus: { x: 3, y: 4 },
};

describe('one storey as a map', () => {
  it('a map with one storey is handed on as it is', () => {
    const plain = { dungeon: dungeonFrom('x', 'small', 4) };
    expect(onStorey(plain, 0)).toBe(plain);
  });

  it('slides the storey to nought and leaves the rest out', () => {
    const shown = onStorey(props, 1);
    expect(shown.dungeon.rooms).toEqual([{ id: 2, x: 3, y: 3, w: 6, h: 6 }]);
    expect(shown.dungeon.doors).toEqual([{ x: 8, y: 5 }]);
    expect(shown.dungeon.corridors[0].points[1]).toEqual({ x: 12, y: 5 });
    expect(shown.terrain).toEqual({ '5,5': 'water', '4,4': 'stairs' });
    expect(shown.elevation).toEqual({ '6,6': 2 });
    expect(shown.sprung).toEqual(['4,5']);
    expect(shown.ways).toEqual([{ at: { x: 3, y: 6 }, label: 'Up' }]);
    expect(shown.zones).toEqual([]);
    expect(shown.sight).toEqual([]);
    expect(shown.reach).toEqual([{ at: { x: 4, y: 4 }, dash: true }]);
    expect(shown.fog).toEqual({ visible: new Set(['4,4']), explored: new Set(['4,4']) });
    expect(shown.focus).toBeNull();
    expect(shown.tokens).toEqual([
      { id: 'b', label: 'b', title: 'b', kind: 'monster', at: { x: 5, y: 4 }, walk: { seq: 1, route: [{ x: 4, y: 4 }, { x: 5, y: 4 }] } },
    ]);
  });

  it('§227: keeps each storey its own drawings, and moves what is drawn back', () => {
    const line = (id: string, x: number) => ({ id, by: 'DM', tint: 0, points: [{ x, y: 1 }, { x: x + 2.5, y: 1 }] });
    const draw = vi.fn();
    const shown = onStorey({ ...props, drawings: [line('low', 2), line('up', 1002)], pen: { tint: 0, draw } }, 1);
    expect(shown.drawings).toEqual([line('up', 2)]);
    shown.pen!.draw([{ x: 1.5, y: 2 }]);
    expect(draw).toHaveBeenCalledWith([{ x: 1001.5, y: 2 }]);
  });

  it('lays each floor its own picture, margin and all', () => {
    const at = (src: string, x: number) => ({ src, x, y: 0, w: 20, h: 20 });
    const art = [at('hall', -2), at('attic', 998.5)];
    expect(onStorey({ ...props, art }, 0).art).toEqual([at('hall', -2)]);
    expect(onStorey({ ...props, art }, 1).art).toEqual([at('attic', -1.5)]);
    expect(onStorey({ ...props, art: [at('hall', 0)] }, 1).art).toBeUndefined();
    expect(onStorey({ ...props, art }, 1).art).toBe(onStorey({ ...props, art }, 1).art);
  });

  it('draws the stairs on both, and leaves the painted map alone', () => {
    expect(onStorey(props, 0).terrain).toEqual({ '2,2': 'pillar', '4,4': 'stairs' });
    expect(props.terrain).not.toHaveProperty(['4,4']);
  });

  it('slides every answer back out', () => {
    const [onPaint, onMove, onHover, onPoint] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const shown = onStorey({ ...props, onPaint, onMove, onHover, onPoint }, 1);
    shown.onPaint!({ x: 2, y: 3 });
    shown.onMove!('b', { x: 2, y: 3 });
    shown.onHover!({ x: 2, y: 3 });
    shown.onHover!(null);
    shown.onPoint!({ x: 2, y: 3 });
    const at = { x: 1002, y: 3 };
    expect(onPaint).toHaveBeenCalledWith(at);
    expect(onMove).toHaveBeenCalledWith('b', at);
    expect(onHover.mock.calls).toEqual([[at], [null]]);
    expect(onPoint).toHaveBeenCalledWith(at);
  });

  it('the ground is the same ground until it changes, or the 3D board would rebuild on every mouse move', () => {
    const [one, two] = [onStorey(props, 1), onStorey({ ...props, cursor: { x: 1, y: 1 } }, 1)];
    expect(two.dungeon).toBe(one.dungeon);
    expect(two.terrain).toBe(one.terrain);
    expect(two.elevation).toBe(one.elevation);
    expect(two.fog!.visible).toBe(one.fog!.visible);
    expect(onStorey({ ...props, dungeon: { ...dungeon, flights: [] } }, 1).terrain).toEqual({ '5,5': 'water' });
  });
});
