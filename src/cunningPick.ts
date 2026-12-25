import { isRunning, turnKeyOf } from './encounter';
import type { EncounterState } from './encounter';
import type { Strike } from './engine/strikes';
import type { PlayState } from './play';
import type { Trade } from './engine/cunning';

/** §242: what may be chosen for this swing, before it is made. `used`: the
    turn's Sneak Attack has gone, so there is nothing to give up. */
export function tradesOf(strike: Strike, used = false): { trades: Trade[]; most: number; dice: number } | null {
  const sneak = strike.onceATurn?.find((o) => o.trades?.length);
  return sneak && !used ? { trades: sneak.trades!, most: sneak.most ?? 1, dice: parseInt(sneak.dice, 10) } : null;
}

/** Used already on the turn that is running. */
export const sneakGone = (play: PlayState, enc: EncounterState): boolean =>
  isRunning(enc) && play.turn.onceUsed?.['Sneak Attack'] === turnKeyOf(enc);

export const picksOf = (strike: Strike): string[] => strike.onceATurn?.find((o) => o.picked)?.picked ?? [];

/** The same swing with those chosen, or null when they may not be. */
export function withTrades(strike: Strike, ids: string[]): Strike | null {
  if (!ids.length) return picksOf(strike).length ? put(strike, undefined) : strike;
  const open = tradesOf(strike);
  if (!open || ids.length > open.most || new Set(ids).size !== ids.length) return null;
  const chosen = ids.map((id) => open.trades.find((t) => t.id === id));
  if (!chosen.every((t) => t !== undefined)) return null;
  return chosen.reduce((n, t) => n + t.cost, 0) <= open.dice ? put(strike, ids) : null;
}

const put = (strike: Strike, picked: string[] | undefined): Strike => ({
  ...strike,
  onceATurn: strike.onceATurn?.map((o) => (o.trades ? { ...o, picked } : o)),
});
