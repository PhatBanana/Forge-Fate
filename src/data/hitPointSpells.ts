import type { Ruleset } from '../types';

export type HitPointSpell =
  | { word: 'sleep' | 'color-spray'; dice: string }
  | { word: 'stun' | 'kill' | 'divine'; ruleset: Ruleset; dc: number };

export function hitPointSpellOf(id: string, ruleset: Ruleset, slot: number, dc: number | null): HitPointSpell | undefined {
  const extra = 2 * Math.max(0, slot - 1);
  if (ruleset === '2014') {
    if (id === 'sleep') return { word: 'sleep', dice: `${5 + extra}d8` };
    if (id === 'color-spray') return { word: 'color-spray', dice: `${6 + extra}d10` };
  }
  if (id === 'power-word-kill') return { word: 'kill', ruleset, dc: 0 };
  if (dc === null) return undefined;
  if (id === 'power-word-stun') return { word: 'stun', ruleset, dc };
  if (id === 'divine-word') return { word: 'divine', ruleset, dc };
}
