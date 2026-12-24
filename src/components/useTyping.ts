import { useEffect } from 'react';
import type { RefObject } from 'react';

const isField = (target: EventTarget | null) =>
  target instanceof Element && target.matches("input:not([type='checkbox'], [type='range'])");

/**
 * §188: marks the seat while something is being typed in it, so the turn pinned
 * to the bottom of a phone can stand aside.
 *
 * `:focus` said this until now, and let go too soon. Typing a number and then
 * pressing Damage takes the focus off the field on the way down, so the turn was
 * back under the finger before it came up, and the press was the turn's.
 */
export function useTyping(within: RefObject<HTMLElement | null>, on: boolean): void {
  useEffect(() => {
    const seat = within.current?.closest<HTMLElement>('.seat');
    if (!on || !seat) return;
    let pressed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      clearTimeout(timer);
      // The click comes after the finger is up, so wait for that too.
      timer = setTimeout(() => {
        if (!pressed && !isField(document.activeElement)) seat.removeAttribute('data-typing');
      }, 60);
    };
    const focus = (e: FocusEvent) => {
      if (isField(e.target)) seat.setAttribute('data-typing', '');
    };
    const down = () => {
      pressed = true;
    };
    const up = () => {
      pressed = false;
      settle();
    };
    if (isField(document.activeElement) && seat.contains(document.activeElement)) seat.setAttribute('data-typing', '');
    seat.addEventListener('focusin', focus);
    seat.addEventListener('focusout', settle);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      clearTimeout(timer);
      seat.removeAttribute('data-typing');
      seat.removeEventListener('focusin', focus);
      seat.removeEventListener('focusout', settle);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [within, on]);
}
