import type { MonsterAbility } from './data/monsters';
import { zoneConditionOf } from './data/zoneConditions';
import type { Casting } from './fightSpells';

/**
 * §270: a monster's own ability that puts ground down and leaves it there.
 *
 * Two djinn and a 2014 dretch. A 2024 dretch's cloud is one save and is over,
 * so `saveAttackOf` reads that one. The edition is in the wording, which is
 * safer than the table's: a 2014 djinni can stand in a 2024 fight.
 */
export function zoneAbilityOf(ability: MonsterAbility): Casting | null {
  const { name, save, desc } = ability;
  if (!save) return null;
  const whirlwind = /^Create Whirlwind\b/.test(name);
  if (!whirlwind && !(/^Fetid Cloud\b/.test(name) && /starts its turn in that area/.test(desc))) return null;
  const rule = zoneConditionOf(
    whirlwind ? 'djinni-whirlwind' : 'fetid-cloud',
    /Saving Throw: DC/.test(desc) ? '2024' : '2014',
  );
  if (!rule) return null;
  return {
    label: whirlwind ? 'Whirlwind' : 'Fetid Cloud',
    spell: false,
    effect: { kind: 'zone', rule, dc: save.dc },
    area: { shape: rule.shape, feet: rule.feet, self: !whirlwind, ...(rule.notYou ? { notYou: true as const } : {}) },
    ...(whirlwind ? { range: 120 } : {}),
  };
}
