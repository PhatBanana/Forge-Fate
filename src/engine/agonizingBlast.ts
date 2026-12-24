import { spellById } from '../data/spells2024';
import type { Spell } from '../data/spells';
import type { Build } from '../types';
import { sourceForSpell } from './spellcasting';
import type { CastingSource } from './spellcasting';

export const AGONIZING_BLAST = 'agonizing-blast';

export function agonizingChoices(build: Build): string[] {
  if (!build.classOptionIds.includes(AGONIZING_BLAST)) return [];
  if (build.ruleset === '2024' && Array.isArray(build.agonizingBlastIds)) return build.agonizingBlastIds;
  return ['eldritch-blast'];
}

export function warlockDamageCantrip(build: Build, spell: Spell, sources?: CastingSource[]): boolean {
  return spell.level === 0 && !!spell.damage && spell.classes.includes('warlock') &&
    build.spellIds.includes(spell.id) &&
    (sources?.length
      ? sourceForSpell(spell, sources, build.spellSources?.[spell.id]).source?.classId === 'warlock'
      : !build.spellSources?.[spell.id] || build.spellSources[spell.id] === 'warlock');
}

export function agonizingBonus(spell: Spell, build: Build, cha: number, sources?: CastingSource[]): number {
  if (!agonizingChoices(build).includes(spell.id)) return 0;
  return build.ruleset === '2014' || warlockDamageCantrip(build, spell, sources) ? cha : 0;
}

export function hydrateAgonizingChoices(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return [...new Set(raw.filter((id): id is string => {
    if (typeof id !== 'string') return false;
    const spell = spellById(id, '2024');
    return !!spell && spell.level === 0 && !!spell.damage && spell.classes.includes('warlock');
  }))];
}
