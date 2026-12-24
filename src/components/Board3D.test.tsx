// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import type { Orbit } from '../engine/orbit';
import type { WorldProps } from '../board3d/world';
import type { Square } from '../encounter';

/*
  jsdom has no WebGL, so the world here is a stand-in that says what is under
  the pointer. What is under test is the hands: which press is a click, which
  is a look, and what each is allowed to do.
*/
const stage = vi.hoisted(() => ({
  webgl: true,
  breaks: false,
  under: { at: null as Square | null, token: null as { id: string } | null },
  looks: [] as Orbit[],
  props: null as WorldProps | null,
  destroyed: 0,
}));
vi.mock('../engine/gl/context', async (real) => ({
  ...(await real<typeof import('../engine/gl/context')>()),
  canUseWebGl: () => stage.webgl,
}));
vi.mock('./GlIsoMap', () => ({ GlIsoMap: () => <p>the tactical view</p> }));
vi.mock('../board3d/world', () => ({
  World: class {
    ground = { cells: [{ x: 0, y: 0 }, { x: 19, y: 14 }] };
    constructor() {
      if (stage.breaks) throw new Error('no context');
    }
    update(props: WorldProps) { stage.props = props; }
    resize() {}
    look(orbit: Orbit) { stage.looks.push(orbit); }
    frame() { return false; }
    sees() { return true; }
    pick() { return stage.under; }
    destroy() { stage.destroyed++; }
  },
}));
import { Board3D } from './Board3D';
import type { Lens } from './Board3D';

const dungeon = { seed: 's', width: 20, height: 15, rooms: [], corridors: [], doors: [], traps: [] };
const wren = { id: 'k1', label: 'W', at: { x: 3, y: 3 }, kind: 'character' as const, title: 'Wren' };

const setUp = async (more: Partial<Parameters<typeof Board3D>[0]> = {}) => {
  const hands = { onPaint: vi.fn(), onMove: vi.fn(), onTokenClick: vi.fn(), onHover: vi.fn(), onTokenOpen: vi.fn() };
  const lens = createRef<Lens | null>();
  const view = render(<Board3D dungeon={dungeon} tokens={[wren]} lens={lens} {...hands} {...more} />);
  const board = screen.getByRole('img');
  await waitFor(() => expect(board).toHaveAttribute('data-ready'));
  await settle();
  return { ...hands, ...view, board, lens };
};
const settle = () => act(() => new Promise((done) => setTimeout(done, 60)));
const now = () => stage.looks[stage.looks.length - 1];

beforeEach(() => {
  Object.assign(stage, { webgl: true, breaks: false, under: { at: null, token: null }, looks: [], props: null, destroyed: 0 });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => '' });
});

describe('the 3D board', () => {
  it('acts on a click when the button comes up', async () => {
    const { board, onPaint } = await setUp();
    stage.under = { at: { x: 5, y: 6 }, token: null };
    fireEvent.pointerDown(board, { button: 0, clientX: 100, clientY: 100 });
    expect(onPaint).not.toHaveBeenCalled();
    fireEvent.pointerUp(board, { button: 0, clientX: 102, clientY: 101 });
    expect(onPaint).toHaveBeenCalledExactlyOnceWith({ x: 5, y: 6 });
  });

  it('turns on a drag over the ground, and does nothing else', async () => {
    const { board, onPaint, onMove } = await setUp();
    stage.under = { at: { x: 5, y: 6 }, token: null };
    const { yaw } = now();
    fireEvent.pointerDown(board, { button: 0, clientX: 100, clientY: 100 });
    for (const x of [120, 160, 200]) fireEvent.pointerMove(board, { clientX: x, clientY: 100 });
    fireEvent.pointerUp(board, { button: 0, clientX: 200, clientY: 100 });
    await settle();
    expect(now().yaw).not.toBeCloseTo(yaw);
    expect(onPaint).not.toHaveBeenCalled();
    expect(onMove).not.toHaveBeenCalled();
  });

  it('paints along the way when the thing in hand is a brush', async () => {
    const { board, onPaint } = await setUp({ strokes: true });
    stage.under = { at: { x: 5, y: 6 }, token: null };
    fireEvent.pointerDown(board, { button: 0, clientX: 100, clientY: 100 });
    stage.under = { at: { x: 6, y: 6 }, token: null };
    fireEvent.pointerMove(board, { clientX: 140, clientY: 100 });
    fireEvent.pointerMove(board, { clientX: 141, clientY: 100 });
    fireEvent.pointerUp(board, { button: 0, clientX: 141, clientY: 100 });
    expect(onPaint.mock.calls).toEqual([[{ x: 5, y: 6 }], [{ x: 6, y: 6 }]]);
  });

  it('tells a miniature clicked from a miniature carried', async () => {
    const { board, onTokenClick, onMove } = await setUp();
    stage.under = { at: wren.at, token: wren };
    fireEvent.pointerDown(board, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(board, { button: 0, clientX: 100, clientY: 100 });
    expect(onTokenClick).toHaveBeenCalledExactlyOnceWith('k1');

    fireEvent.pointerDown(board, { button: 0, clientX: 100, clientY: 100 });
    stage.under = { at: { x: 4, y: 3 }, token: null };
    fireEvent.pointerMove(board, { clientX: 130, clientY: 100 });
    fireEvent.pointerUp(board, { button: 0, clientX: 130, clientY: 100 });
    expect(onMove).toHaveBeenCalledWith('k1', { x: 4, y: 3 });
    expect(onTokenClick).toHaveBeenCalledOnce();
  });

  it('points with Alt, at the ground or at whoever stands on it (§172)', async () => {
    const onPoint = vi.fn();
    const { board, onPaint, onTokenClick } = await setUp({ onPoint });
    stage.under = { at: { x: 5, y: 6 }, token: null };
    fireEvent.pointerDown(board, { button: 0, altKey: true, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(board, { button: 0, altKey: true, clientX: 100, clientY: 100 });
    stage.under = { at: { x: 3, y: 2 }, token: wren };
    fireEvent.pointerDown(board, { button: 0, altKey: true, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(board, { button: 0, altKey: true, clientX: 100, clientY: 100 });
    expect(onPoint.mock.calls).toEqual([[{ x: 5, y: 6 }], [{ x: 3, y: 3 }]]);
    expect(onPaint).not.toHaveBeenCalled();
    expect(onTokenClick).not.toHaveBeenCalled();
  });

  it('carries nobody off while the Point button is down', async () => {
    const { board, onPaint, onMove } = await setUp({ pointing: true });
    stage.under = { at: { x: 3, y: 2 }, token: wren };
    fireEvent.pointerDown(board, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(board, { button: 0, clientX: 100, clientY: 100 });
    expect(onPaint).toHaveBeenCalledExactlyOnceWith({ x: 3, y: 3 });
    expect(onMove).not.toHaveBeenCalled();
  });

  it('never acts on the right button, or on a second finger', async () => {
    const { board, onPaint, onTokenClick } = await setUp();
    stage.under = { at: { x: 5, y: 6 }, token: null };
    fireEvent.pointerDown(board, { button: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(board, { button: 2, clientX: 100, clientY: 100 });
    const { dist } = now();
    const touch = (id: number, x: number) => ({ pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: 100 });
    fireEvent.pointerDown(board, touch(1, 100));
    fireEvent.pointerDown(board, touch(2, 200));
    fireEvent.pointerMove(board, touch(2, 300));
    fireEvent.pointerUp(board, touch(2, 300));
    fireEvent.pointerUp(board, touch(1, 100));
    await settle();
    expect(now().dist).toBeLessThan(dist);
    expect(onPaint).not.toHaveBeenCalled();
    expect(onTokenClick).not.toHaveBeenCalled();
  });

  it('answers the buttons outside it', async () => {
    const { lens } = await setUp();
    const { yaw, dist } = now();
    act(() => lens.current!.turn(Math.PI / 4));
    act(() => lens.current!.zoom(1.5));
    await settle();
    expect(now().yaw - yaw).toBeCloseTo(Math.PI / 4);
    expect(now().dist).toBeCloseTo(dist / 1.5);
    act(() => lens.current!.fit());
    await settle();
    expect(now().dist).toBeGreaterThan(dist / 1.5);
  });

  it('names who is on the board for anybody who cannot see it', async () => {
    await setUp({ tokens: [{ ...wren, down: true }] });
    expect(screen.getByText('Wren at column 4, row 4, down')).toBeInTheDocument();
  });

  it('puts everything away when it leaves', async () => {
    const { unmount, lens } = await setUp();
    unmount();
    expect(stage.destroyed).toBe(1);
    expect(lens.current).toBeNull();
  });

  it('gives way to the tactical view without WebGL, or when it cannot start', async () => {
    stage.webgl = false;
    const { unmount } = render(<Board3D dungeon={dungeon} />);
    expect(screen.getByText('the tactical view')).toBeInTheDocument();
    unmount();
    stage.webgl = true;
    stage.breaks = true;
    render(<Board3D dungeon={dungeon} />);
    expect(await screen.findByText('the tactical view')).toBeInTheDocument();
  });
});
