// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { clearStretch } from './diceLanding';

const board = document.createElement('canvas');
board.getBoundingClientRect = () => ({ left: 100, top: 0, width: 1000, height: 600 }) as DOMRect;
const covered = (by: (x: number) => boolean) => {
  document.elementFromPoint = vi.fn((x: number) => (by(x) ? document.body : board));
};
afterEach(() => {
  Reflect.deleteProperty(document, 'elementFromPoint');
});

it('§217: finds the widest clear part of the board', () => {
  covered(() => false);
  expect(clearStretch(board)).toEqual({ from: 0, to: 1 });
  // A drawer over the left, and something small further along.
  covered((x) => x < 400 || (x > 900 && x < 950));
  expect(clearStretch(board)).toEqual({ from: 0.3, to: 0.8 });
});

it('§217: has no landing when the board is covered or scrolled away', () => {
  covered(() => true);
  expect(clearStretch(board)).toBeNull();
  covered((x) => x > 300);
  expect(clearStretch(board)).toBeNull();
});
