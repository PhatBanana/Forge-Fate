import type { Ability } from '../types';

/**
 * §247: the spells a race is born with, for the races whose own magic the board
 * can pay for. Only text until now, so a tiefling fighter could cast nothing.
 *
 * 5.1's come once a long rest and no other way, some at a level of their own.
 * 5.2's are always prepared: once a long rest for nothing, and with slots too.
 */
export interface BornSpell {
  id: string;
  /** The character level it arrives at. */
  from: number;
  /** What it is cast at for nothing, where that is not its own level. */
  at?: number;
  /** As many times as their proficiency bonus, and not once. */
  often?: true;
}

export interface BornMagic {
  /** Theirs to choose where it is left out, and the app takes the best of the three. */
  ability?: Ability;
  /** Slots carry them as well. */
  slots?: true;
  spells: BornSpell[];
}

const magic = (cantrips: string[], third?: BornSpell | string, fifth?: string): BornSpell[] => [
  ...cantrips.map((id) => ({ id, from: 1 })),
  ...(third ? [typeof third === 'string' ? { id: third, from: 3 } : third] : []),
  ...(fifth ? [{ id: fifth, from: 5 }] : []),
];

export const BORN_SPELLS: Record<string, BornMagic> = {
  'elf-drow': { ability: 'cha', spells: magic(['dancing-lights'], 'faerie-fire', 'darkness') },
  // "you can cast the hellish rebuke spell as a 2nd-level spell once with this trait"
  tiefling: { ability: 'cha', spells: magic(['thaumaturgy'], { id: 'hellish-rebuke', from: 3, at: 2 }, 'darkness') },

  'aasimar-2024': { ability: 'cha', spells: magic(['light']) },
  'elf-drow-2024': { slots: true, spells: magic(['dancing-lights'], 'faerie-fire', 'darkness') },
  'elf-high-2024': { slots: true, spells: magic(['prestidigitation'], 'detect-magic', 'misty-step') },
  'elf-wood-2024': { slots: true, spells: magic(['druidcraft'], 'longstrider', 'pass-without-trace') },
  'gnome-forest-2024': { slots: true, spells: [{ id: 'minor-illusion', from: 1 }, { id: 'speak-with-animals', from: 1, often: true }] },
  'gnome-rock-2024': { spells: magic(['mending', 'prestidigitation']) },
  'tiefling-abyssal-2024': { slots: true, spells: magic(['thaumaturgy', 'poison-spray'], 'ray-of-sickness', 'hold-person') },
  'tiefling-chthonic-2024': { slots: true, spells: magic(['thaumaturgy', 'chill-touch'], 'false-life', 'ray-of-enfeeblement') },
  'tiefling-infernal-2024': { slots: true, spells: magic(['thaumaturgy', 'fire-bolt'], 'hellish-rebuke', 'darkness') },
};
