import { listed } from './fightAfflictions';
import type { Casting } from './fightSpells';
import { ABILITIES, ABILITY_NAMES } from './types';

type Effect = Casting['effect'];

/** §241: something the caster settles before the spell goes off. */
export interface SpellChoice {
  id: string;
  label: string;
}

/** Hex's six abilities, or the conditions a row says `either` of. */
export function choicesOf(effect: Effect): SpellChoice[] {
  if (effect.kind === 'mark') {
    return effect.ability ? ABILITIES.map((id) => ({ id, label: ABILITY_NAMES[id] })) : [];
  }
  if (effect.kind !== 'save') return [];
  return (effect.inflicts?.either ?? []).map(({ conditions }) => ({ id: conditions.join(), label: listed(conditions) }));
}

/** Which of them it does as it stands. */
export const chosenOf = (effect: Effect): string | undefined =>
  effect.kind === 'mark' ? effect.ability : effect.kind === 'save' ? effect.inflicts?.conditions.join() : undefined;

/** The same casting with that one picked, or null when it is not one of them. */
export function withChoice<E extends Effect>(effect: E, id: string): E | null {
  if (effect.kind === 'mark') {
    const ability = effect.ability && ABILITIES.find((a) => a === id);
    return ability ? { ...effect, ability } : null;
  }
  if (effect.kind !== 'save' || !effect.inflicts) return null;
  const choice = effect.inflicts.either?.find(({ conditions }) => conditions.join() === id);
  // One choice's rider must not ride along with another.
  return choice ? { ...effect, inflicts: { ...effect.inflicts, onDamage: undefined, ...choice } } : null;
}
