import { useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import type { MapCoreProps } from './mapContract';
import type { Point } from '../inkLines';
import { CELL } from '../mapPaths';

/** Squares the hand must travel before it is another point. */
export const HAND = 0.04;

/**
 * §227: drawing on the plan with a pointer.
 *
 * It listens on the way down, as pointing does, so a line that starts on a
 * token does not drag it. The camera is told of every press first: a second
 * finger is a pinch, and the line it cut short is dropped.
 *
 * The line under the hand goes straight to its element. A render of the whole
 * map for each point would leave the ink behind the finger.
 */
export function useInk(
  pen: MapCoreProps['pen'],
  spotAt: (clientX: number, clientY: number) => Point | null,
  pressed: (e: PointerEvent<SVGSVGElement>) => boolean,
) {
  const line = useRef<SVGPolylineElement>(null);
  const held = useRef<{ id: number; points: Point[] } | null>(null);
  const swallow = useRef(false);

  const show = () => line.current?.setAttribute('points', inked(held.current?.points ?? []));
  const drop = () => {
    held.current = null;
    show();
  };

  return {
    line,
    drop,
    /** Whether the press was the pen's. If so nobody else should hear of it. */
    down: (e: PointerEvent<SVGSVGElement>): boolean => {
      swallow.current = false;
      if (!pen || e.altKey) return false;
      e.stopPropagation();
      if (pressed(e)) {
        drop();
        return true;
      }
      const at = spotAt(e.clientX, e.clientY);
      if (e.button !== 0 || !at) return true;
      swallow.current = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      // Twice, so a press is seen as a dot before the hand moves.
      held.current = { id: e.pointerId, points: [at, at] };
      show();
      return true;
    },
    move: (e: PointerEvent): boolean => {
      const mine = held.current;
      if (mine?.id !== e.pointerId) return false;
      const at = spotAt(e.clientX, e.clientY);
      const last = mine.points.at(-1)!;
      if (at && Math.hypot(at.x - last.x, at.y - last.y) >= HAND) {
        mine.points.push(at);
        show();
      }
      return true;
    },
    up: (e: PointerEvent) => {
      const mine = held.current;
      if (mine?.id !== e.pointerId) return;
      drop();
      pen?.draw(mine.points);
    },
    /** The click after a line is part of it, not of the token beneath. */
    click: (e: MouseEvent) => {
      if (swallow.current) e.stopPropagation();
      swallow.current = false;
    },
  };
}

/** Points in the drawing's own units, for a polyline. */
export const inked = (points: Point[]): string => points.map((p) => `${p.x * CELL},${p.y * CELL}`).join(' ');
