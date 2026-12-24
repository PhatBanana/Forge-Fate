import { useEffect, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import type { Square } from '../encounter';

/**
 * §172: pointing at a square.
 *
 * Alt+click, or a Point button that arms the next click - the button because a
 * phone has no Alt, the arrow keys because not everybody has a pointer.
 */

/**
 * The handlers a map spreads onto its drawing. They listen on the way *down*,
 * so a click that is pointing never also moves a token, paints or walks.
 */
export function usePointCapture(
  onPoint: ((at: Square) => void) | undefined,
  pointing: boolean | undefined,
  squareAt: (clientX: number, clientY: number) => Square | null,
) {
  const swallow = useRef(false);
  return {
    onPointerDownCapture: (e: PointerEvent) => {
      swallow.current = false;
      if (!onPoint || e.button !== 0 || !(pointing || e.altKey)) return;
      const at = squareAt(e.clientX, e.clientY);
      if (!at) return;
      e.stopPropagation();
      e.preventDefault();
      swallow.current = true;
      onPoint(at);
    },
    // The click that follows belongs to the ping, not to the token under it.
    onClickCapture: (e: MouseEvent) => {
      if (swallow.current) e.stopPropagation();
      swallow.current = false;
    },
    onDoubleClickCapture: (e: MouseEvent) => {
      if (e.altKey) e.stopPropagation();
    },
  };
}

const ARROWS: Record<string, [number, number] | undefined> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

/** The Point button's state: armed or not, and the keyboard's square. */
export function usePointer(
  ping: ((at: Square) => void) | undefined,
  size: { width: number; height: number },
  /** Where the keyboard's square first appears. */
  start: () => Square | null | undefined,
) {
  const [armed, setArmed] = useState(false);
  const [cursor, setCursor] = useState<Square | null>(null);
  const point = (at: Square) => {
    setArmed(false);
    setCursor(null);
    ping?.(at);
  };
  const latest = useRef({ cursor, point, size, start });
  latest.current = { cursor, point, size, start };

  useEffect(() => {
    if (!armed) return;
    // In the capture phase: while armed, these keys are the pointer's and the
    // battle screen's own handler does not see them.
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as Element | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { cursor, point, size, start } = latest.current;
      const move = ARROWS[e.key];
      if (move) {
        const from = cursor ?? start() ?? { x: size.width >> 1, y: size.height >> 1 };
        // The first press finds it; the next one moves it.
        setCursor(
          cursor
            ? {
                x: Math.min(size.width - 1, Math.max(0, from.x + move[0])),
                y: Math.min(size.height - 1, Math.max(0, from.y + move[1])),
              }
            : from,
        );
      } else if (e.key === 'Escape') {
        setArmed(false);
        setCursor(null);
      } else if (e.key === 'Enter' && cursor) {
        point(cursor);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [armed]);

  return {
    armed,
    cursor: armed ? cursor : null,
    toggle: () => {
      setArmed((was) => !was);
      setCursor(null);
    },
    point,
  };
}
