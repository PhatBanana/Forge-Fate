// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SeatBoard } from './SeatBoard';
import { packSquares } from '../playersView';
import type { PlayersBoard } from '../playersView';

/** §170. A small blank map, the player at 2,2 and an orc at 5,2. */
const board = (over: Partial<PlayersBoard> = {}): PlayersBoard => ({
  size: 'small',
  layout: { rooms: [], corridors: [], doors: [], traps: [] },
  terrain: {},
  elevation: {},
  sprung: [],
  gloom: {},
  zones: [],
  tokens: [
    { id: 'me', label: 'W', at: { x: 2, y: 2 }, kind: 'character', title: 'Wren' },
    { id: 'orc', label: 'O', at: { x: 5, y: 2 }, kind: 'monster', title: 'Orc' },
  ],
  fog: null,
  eyes: {},
  steps: { combatantId: 'me', tiles: [{ at: { x: 3, y: 2 } }, { at: { x: 9, y: 2 }, dash: true }] },
  moves: true,
  ...over,
});

const mount = (over: Partial<Parameters<typeof SeatBoard>[0]> = {}) => {
  const onStep = vi.fn();
  const props = {
    board: board(),
    rosterId: 'c0',
    combatantId: 'me',
    running: true,
    linkUp: true,
    onStep,
    refusal: null,
    ...over,
  };
  const view = render(<SeatBoard {...props} />);
  const map = () => document.querySelector('.dmap') as SVGSVGElement;
  /** 36 by 27 squares at ten pixels each. */
  const tap = (x: number, y: number) => {
    map().getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270 }) as DOMRect;
    fireEvent.pointerDown(map(), { clientX: x * 10 + 5, clientY: y * 10 + 5, button: 0 });
    fireEvent.pointerUp(map());
  };
  return { onStep, tap, again: (next: Partial<typeof props>) => view.rerender(<SeatBoard {...props} {...next} />) };
};

const said = () => screen.getByRole('status').textContent;

describe('moving from the seat', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('takes two taps: one to choose and one to go', () => {
    const { onStep, tap } = mount();
    tap(3, 2);
    expect(onStep).not.toHaveBeenCalled();
    tap(3, 2);
    expect(onStep).toHaveBeenCalledWith({ rosterId: 'c0', to: { x: 3, y: 2 } });
  });

  it('says so when the square costs a Dash, and will not choose one out of reach', () => {
    const { onStep, tap } = mount();
    tap(9, 2);
    expect(screen.getByRole('button', { name: 'Dash there' })).toBeTruthy();
    tap(20, 20);
    expect(said()).toMatch(/too far/i);
    expect(screen.queryByRole('button', { name: /there$/ })).toBeNull();
    expect(onStep).not.toHaveBeenCalled();
  });

  it('waits for the DM’s screen, then says what it said', () => {
    const { tap, again } = mount();
    tap(3, 2);
    tap(3, 2);
    expect(said()).toMatch(/asking/i);
    again({ refusal: { why: 'Something is in the way.' } });
    expect(said()).toBe('Something is in the way.');
  });

  it('stops waiting when nobody answers', () => {
    vi.useFakeTimers();
    const { tap } = mount();
    tap(3, 2);
    tap(3, 2);
    act(() => void vi.advanceTimersByTime(6000));
    expect(said()).toMatch(/no answer/i);
  });

  it('does nothing on somebody else’s turn, with the tokens held, or off the line', () => {
    for (const over of [
      { board: board({ steps: { combatantId: 'other', tiles: [] } }) },
      { board: board({ moves: false }) },
      { linkUp: false },
    ]) {
      const { onStep, tap } = mount(over);
      tap(3, 2);
      tap(3, 2);
      expect(onStep).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('roams outside a fight', () => {
    const { onStep, tap } = mount({ running: false, board: board({ steps: null }) });
    tap(20, 20);
    tap(20, 20);
    expect(onStep).toHaveBeenCalledWith({ rosterId: 'c0', to: { x: 20, y: 20 } });
  });
});

describe('whose eyes', () => {
  afterEach(cleanup);

  it('starts with the character’s own and can show the party’s', () => {
    const all = ['2,2', '3,2', '5,2'];
    const pack = (keys: string[]) => packSquares(keys, 36, 27);
    mount({
      board: board({
        fog: { visible: pack(all), explored: pack(all) },
        eyes: { c0: pack(['2,2', '3,2']) },
      }),
    });
    const orc = () => document.querySelector('.dmap-token.monster');
    expect(orc()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'The party' }));
    expect(orc()).not.toBeNull();
  });
});
