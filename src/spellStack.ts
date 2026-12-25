import { expectedTotal, parseNotation } from './engine/dice';
import type { Zone } from './zones';

/**
 * §212: two castings of one spell do not add up; the most potent applies.
 *
 * Only for zones a spell off the rules table made, which are the ones that
 * carry a caster. A hazard the DM drew and named the same is their own ruling.
 */
const casterOf = (zone: Zone) => zone.guardians?.by ?? zone.condition?.by;

export const sameSpell = (a: Zone, b: Zone): boolean => {
  const by = casterOf(a), other = casterOf(b);
  return !!by && !!other && by !== other && a.label === b.label;
};

export const bitByAnother = (zones: Zone[] | undefined, zone: Zone, id: string, turn: string): boolean =>
  !!zones?.some((z) => sameSpell(z, zone) && z.bit?.[id] === turn);

const average = (zone: Zone) => {
  const dice = parseNotation(zone.effect?.damage?.dice ?? '');
  return dice ? expectedTotal(dice) : 0;
};
const dcOf = (zone: Zone) => zone.effect?.save?.dc ?? zone.condition?.dc ?? 0;

/** §212: each spell stays where it stood in the list, its strongest casting
    first. A tie keeps the order they were cast in. */
export function strongestFirst(zones: Zone[]): Zone[] {
  const place = (zone: Zone) => zones.findIndex((z) => z.label === zone.label);
  return [...zones].sort((a, b) => place(a) - place(b) || average(b) - average(a) || dcOf(b) - dcOf(a));
}
