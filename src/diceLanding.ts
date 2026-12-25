/**
 * §217: the part of the 3D board where dice can land and be seen, as shares of
 * its width, or null when there is not room.
 *
 * Asked of the page, because only the page knows: a phone may have scrolled
 * the board away, and the DM's drawers and panels lie across theirs. The card
 * asks too, and draws the dice itself when the board cannot.
 */

/** How far down the board they land: clear of the card and whoever is up. */
export const DOWN = 0.67;
const STEPS = 40;
/** Four dice abreast and still readable. */
const ROOM = 220;

export function clearStretch(board: Element): { from: number; to: number } | null {
  const { left, top, width, height } = board.getBoundingClientRect();
  let best = { from: 0, to: 0 };
  let from = 0;
  for (let i = 0; i < STEPS; i++) {
    const seen = document.elementFromPoint(left + ((i + 0.5) / STEPS) * width, top + height * DOWN) === board;
    if (!seen) from = i + 1;
    else if (i + 1 - from > best.to - best.from) best = { from, to: i + 1 };
  }
  if (((best.to - best.from) / STEPS) * width < ROOM) return null;
  return { from: best.from / STEPS, to: best.to / STEPS };
}
