import type { EncounterState } from './encounter';
import { noteDice } from './fightDice';
import { parseNotation, rollNotation } from './engine/dice';
import type { Rng } from './engine/dice';

/** §249: a d4 a spell adds to an attack roll or a save, or takes off it. */
export interface Swing {
  label: string;
  sign: 1 | -1;
}

/** One for each spell by name: two clerics' Blesses are still one d4. */
export function swingsOn(encounter: EncounterState, id: string | undefined): Swing[] {
  const found = new Map<string, Swing>();
  for (const a of encounter.afflictions ?? []) {
    if (a.on === id && a.d4) found.set(a.label, { label: a.label, sign: a.d4 });
  }
  return [...found.values()];
}

/** Rolled next to the d20 noted a moment ago as `what`, whose dice these join. */
export function rollSwings(swings: Swing[], who: string | undefined, what: string, rng: Rng): { total: number; notes: string[] } {
  const notes: string[] = [];
  let total = 0;
  for (const { label, sign } of swings) {
    const d4 = rollNotation(parseNotation('1d4')!, rng);
    noteDice(who, what, { groups: d4.groups, total: sign * d4.total }, true);
    total += sign * d4.total;
    notes.push(`${label} ${sign > 0 ? '+' : '−'}${d4.total}`);
  }
  return { total, notes };
}

/** What they are worth on average, for a number worked out beforehand. */
export const swingWorth = (swings: Swing[]): number => swings.reduce((sum, { sign }) => sum + sign * 2.5, 0);
