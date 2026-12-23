import type { Spell, SpellDamage } from '../data/spells';
import { averageDice, cantripMultiplier, parseDice } from './dpr';

/**
 * What a spell's dice come to, for one particular casting. §165, §166.
 *
 * The table records a spell at its base level and says how it grows. Turning
 * that into dice was done inside the damage forecast and nowhere else, so the
 * sheet, the picker and the fight had no way to ask. This is that arithmetic
 * on its own: the forecast averages it, the cards print it, the fight rolls it.
 */

/** One roll of damage: `{ dice: '10d6+40', type: 'force' }`. */
export interface SpellRoll {
  dice: string;
  type: string;
}

export interface CastAt {
  /** The slot spent. Absent means the spell's own level. */
  slotLevel?: number;
  /** Cantrips grow with the character, not with a slot. */
  characterLevel: number;
  /** The casting ability's modifier, for the few spells that add it. */
  castingMod: number;
}

const above = (spell: Spell, at: CastAt) =>
  Math.max(0, (at.slotLevel ?? spell.level) - spell.level);

/** `2d8` and three levels of `1d8` -> `5d8`. Different dice are written side by side. */
function grow(dice: string, extra: string | undefined, times: number): string {
  if (!extra || !times) return dice;
  const from = parseDice(dice);
  const by = parseDice(extra);
  return from.die === by.die
    ? `${from.count + by.count * times}d${from.die}`
    : `${dice}+${by.count * times}d${by.die}`;
}

const plus = (dice: string, flat: number) =>
  flat > 0 ? `${dice}+${flat}` : flat < 0 ? `${dice}${flat}` : dice;

/** How this spell's damage arrives. An attack roll unless it says otherwise. */
export const landsAs = (damage: SpellDamage): 'attack' | 'save' | 'auto' | 'later' | 'table' =>
  damage.lands ?? (damage.save ? 'save' : 'attack');

/** Everything one casting rolls against one target, one entry per damage type. */
export function damageRolls(spell: Spell, at: CastAt): SpellRoll[] {
  const damage = spell.damage;
  if (!damage) return [];
  const levels = above(spell, at);

  let dice = damage.dice;
  if (damage.scaling === 'cantrip') {
    const { count, die } = parseDice(dice);
    dice = `${count * cantripMultiplier(at.characterLevel)}d${die}`;
  } else if (damage.scaling === 'slot') {
    dice = grow(dice, damage.perSlot, levels);
  }
  const flat =
    (damage.flat ?? 0) +
    (damage.flatPerSlot ?? 0) * levels +
    (damage.addsModifier ? at.castingMod : 0);

  return [
    { dice: plus(dice, flat), type: damage.type },
    ...(damage.more ?? []).map((part) => ({
      dice: grow(part.dice, part.perSlot, levels),
      type: part.type,
    })),
  ];
}

/** The average of a roll written the way this module writes them. */
export function averageRoll(dice: string): number {
  return dice
    .replace(/-/g, '+-')
    .split('+')
    .reduce((sum, term) => {
      if (!term.includes('d')) return sum + Number(term);
      const { count, die } = parseDice(term);
      return sum + averageDice(count, die);
    }, 0);
}

/**
 * `5d6 fire + 5d6 radiant`, for a card. The caster's modifier is named rather
 * than filled in, because a card in the picker is about the spell.
 */
export function describeDamage(spell: Spell): string {
  const damage = spell.damage;
  if (!damage) return '';
  const type = (t: string) => (t === 'varies' ? 'of a type that varies' : t);
  const main = `${plus(damage.dice, damage.flat ?? 0)}${damage.addsModifier ? ' + modifier' : ''}`;
  return [
    `${main} ${type(damage.type)}`,
    ...(damage.more ?? []).map((part) => `${part.dice} ${type(part.type)}`),
  ].join(' + ');
}

/** `2d8 + modifier`, and how many it reaches. */
export function describeHealing(spell: Spell): string {
  const healing = spell.healing;
  if (!healing) return '';
  const amount = [healing.dice, healing.flat, healing.addsModifier ? 'modifier' : undefined]
    .filter(Boolean)
    .join(' + ');
  return (healing.targets ?? 1) > 1 ? `${amount}, up to ${healing.targets} creatures` : amount;
}

