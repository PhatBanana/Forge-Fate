import type { Build } from '../types';
import type { Spell } from '../data/spells';
import { optionsHeld } from '../data/classOptions';
import type { ClassSlice } from './character';
import type { HeldFeature } from './features';
import { sourceForSpell } from './spellcasting';
import type { CastingSource } from './spellcasting';

/**
 * §243: the dice and the modifier a class feature hands over by choice.
 *
 * 2014 gives a Cleric one of the two through the domain. 2024 lets every Cleric
 * and Druid pick at 7th, and a Hunter picks at 3rd in both. The board, the
 * damage estimate and the cantrips all read the answer from here.
 */

export interface ChosenDice {
  name: 'Divine Strike' | 'Primal Strike' | 'Colossus Slayer';
  /** How many d8. */
  dice: number;
  /** Best first against a target. None is the weapon's own. */
  types?: string[];
  /** On their own turns only. */
  own?: true;
  /** Only on somebody who has lost hit points. */
  hurt?: true;
}

interface Who {
  build: Build;
  slices: ClassSlice[];
  features: HeldFeature[];
}

const ENERGIES = /\b(acid|cold|fire|force|lightning|necrotic|poison|psychic|radiant|thunder)\b/g;

const levelIn = ({ slices }: Who, classId: string) =>
  slices.find((s) => s.klass.id === classId)?.entry.level ?? 0;

/** Held, and the feature that asks for it has arrived. */
function picked(who: Who, id: string): boolean {
  if (!optionsHeld(who.build).some((o) => o.id === id)) return false;
  switch (id) {
    case 'divine-strike':
    case 'potent-spellcasting': return levelIn(who, 'cleric') >= 7;
    case 'primal-strike':
    case 'potent-spellcasting-druid': return levelIn(who, 'druid') >= 7;
    default: return who.slices.some((s) => s.subclass?.id === 'hunter' && s.entry.level >= 3);
  }
}

/** Nothing from the domain once a 2024 Cleric has picked: the book says to use only the pick. */
const fromDomain = (who: Who, name: string) =>
  picked(who, 'divine-strike') || picked(who, 'potent-spellcasting') ? undefined : who.features.find((f) => f.name === name);

export function chosenDice(who: Who): ChosenDice[] {
  const out: ChosenDice[] = [];
  const domain = fromDomain(who, 'Divine Strike');
  if (domain || picked(who, 'divine-strike')) {
    // War's is the weapon's own type, and its line names none.
    const types = domain ? domain.summary.match(ENERGIES) : ['radiant', 'necrotic'];
    out.push({ name: 'Divine Strike', dice: levelIn(who, 'cleric') >= 14 ? 2 : 1, own: true, ...(types ? { types: [...types] } : {}) });
  }
  if (picked(who, 'primal-strike')) {
    out.push({ name: 'Primal Strike', dice: levelIn(who, 'druid') >= 15 ? 2 : 1, own: true, types: ['fire', 'cold', 'lightning', 'thunder'] });
  }
  if (picked(who, 'colossus-slayer')) out.push({ name: 'Colossus Slayer', dice: 1, hurt: true });
  return out;
}

export const breaksHordes = (who: Who): boolean => picked(who, 'horde-breaker');
export const killsGiants = (who: Who): boolean => picked(who, 'giant-killer');

/** Wisdom on the damage of a cantrip cast as the class that says so. */
export function potentBonus(spell: Spell, who: Who, sources: CastingSource[] = []): number {
  if (spell.level !== 0 || !spell.damage) return 0;
  const { source } = sourceForSpell(spell, sources, who.build.spellSources?.[spell.id]);
  const has = source?.classId === 'cleric'
    ? picked(who, 'potent-spellcasting') || !!fromDomain(who, 'Potent Spellcasting')
    : source?.classId === 'druid' && picked(who, 'potent-spellcasting-druid');
  return has ? source!.mod : 0;
}
