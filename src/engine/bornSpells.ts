import { BORN_SPELLS } from '../data/bornSpells';
import { spellById } from '../data/spells2024';
import type { Spell } from '../data/spells';
import type { BuildContext } from './character';
import type { HeldResource } from './resources';
import type { CastingSource } from './spellcasting';

export interface Born {
  spell: Spell;
  /** Their race's numbers, which no class or focus has a hand in. */
  source: Pick<CastingSource, 'ability' | 'mod' | 'saveDc' | 'attackBonus'>;
  slots: boolean;
  /** Casts for nothing, for one that is not a cantrip. */
  free?: { key: string; max: number; level: number };
}

/** §247: what their race lets them cast at this level. */
export function bornSpellsOf(ctx: BuildContext): Born[] {
  const magic = BORN_SPELLS[ctx.build.raceId];
  if (!magic) return [];
  const ability = magic.ability ?? (['int', 'wis', 'cha'] as const).reduce((best, one) => (ctx.mods[one] > ctx.mods[best] ? one : best));
  const attackBonus = ctx.proficiency + ctx.mods[ability];
  const source = { ability, mod: ctx.mods[ability], attackBonus, saveDc: 8 + attackBonus };
  return magic.spells.flatMap(({ id, from, at, often }): Born[] => {
    const spell = ctx.totalLevel >= from && spellById(id, ctx.build.ruleset);
    if (!spell) return [];
    return [{
      spell, source, slots: !!magic.slots,
      ...(spell.level ? { free: { key: `race:${id}`, max: often ? ctx.proficiency : 1, level: at ?? spell.level } } : {}),
    }];
  });
}

/** The free castings, as the sheet counts anything else they spend. */
export const bornResources = (ctx: BuildContext): HeldResource[] =>
  bornSpellsOf(ctx).flatMap(({ spell, slots, free }) => (free ? [{
    key: free.key,
    className: 'race',
    classLevel: ctx.totalLevel,
    resource: {
      id: `born-${spell.id}`, name: spell.name, max: { kind: 'table', byLevel: [{ level: 1, count: free.max }] },
      recharge: 'long', display: 'pips', minLevel: 1,
      note: `From their race, at level ${free.level} without a slot${slots ? ', and with one after that' : ''}.`,
    },
    max: free.max,
    detail: null,
  } satisfies HeldResource] : []));
