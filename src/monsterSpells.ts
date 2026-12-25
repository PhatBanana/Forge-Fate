import type { Monster, MonsterAbility } from './data/monsters';
import { parseUsage } from './data/monsters';
import { spellsIn } from './data/spells2024';
import type { Spell } from './data/spells';
import type { Ability, Ruleset } from './types';

/**
 * §204: the spells a stat block says it has, out of the sentence that says it.
 *
 * SRD 5.1 lists them in a trait, by slot level ("3rd level (3 slots):
 * counterspell, fireball") or innately ("3/day each: shield"). SRD 5.2 lists
 * them in an action, a bonus action or a reaction ("At will: ... 2/Day each:
 * Fireball"). Both are regular enough to read. One this app has no spell for is
 * left out, and the ability's own words are still on the card.
 */
export interface MonsterSpell {
  spell: Spell;
  /** What it is cast at: "(level 4 version)", or its own level. */
  level: number;
  /** Where its uses are counted, and how many there are. Absent is at will. */
  uses?: { key: string; times: number };
}

export interface MonsterCaster {
  ability: MonsterAbility;
  dc: number | null;
  toHit: number | null;
  mod: number;
  /** §241: whose modifier that is, where the block says. */
  casting?: Ability;
  casterLevel: number;
  spells: MonsterSpell[];
}

const ORDINALS = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
const ABILITIES = { intelligence: 'int', wisdom: 'wis', charisma: 'cha', constitution: 'con' } as const;
const GROUP = /(at will|(\d)(?:st|nd|rd|th) level \((\d+) slots?\)|(\d+)\/day(?: each)?)\)?\s*:\s*([^\n.]+?)(?=[\n.]|$|\s\d+\/day)/gi;
/** The mephits, whose one spell is in the sentence and not in a list. SRD 5.1
    heads it "(1/Day)", which the imported blocks have dropped. */
const ALONE = /can innately cast ([a-z' ]+?)(?: \(|,)/i;

const plain = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');
const byName = new Map<Ruleset, Map<string, Spell>>();
const spellNamed = (name: string, ruleset: Ruleset) => {
  let names = byName.get(ruleset);
  if (!names) {
    // The SRD has Acid Arrow, and the books say whose it was.
    const called = ({ name }: Spell) => [name.replace(/^\w+[’']s (?=\w+ )/, ''), name];
    names = new Map(spellsIn(ruleset).flatMap((s) => called(s).map((n) => [plain(n), s] as const)));
    byName.set(ruleset, names);
  }
  return names.get(plain(name));
};

export function casterOf(monster: Monster, ability: MonsterAbility, ruleset: Ruleset): MonsterCaster | null {
  const { desc } = ability;
  const shared = parseUsage(ability.usage);
  const spells: MonsterSpell[] = [];
  // The 5.2 dragons keep it out of the list: "Spellcasting to cast Mind Spike (level 5 version)".
  const raised = (name: string) =>
    ability.name === 'Spellcasting'
      ? monster.actions.flatMap((a) => new RegExp(`Spellcasting to cast ${name} \\(level (\\d) version\\)`, 'i').exec(a.desc)?.[1] ?? [])[0]
      : undefined;
  const alone = ALONE.exec(desc)?.[1];
  const lists = [...desc.matchAll(GROUP)].map(([, , slot, slots, perDay, list]) => ({ slot, slots, perDay, list }));
  for (const { slot, slots, perDay, list } of lists.length || !alone ? lists : [{ list: alone, slot: '', slots: '', perDay: '1' }]) {
    for (const said of list.split(',')) {
      const name = said.replace(/\(.*\)|\*/g, '').trim();
      const spell = spellNamed(name, ruleset);
      if (!spell) continue;
      const uses = slot
        ? { key: `${ORDINALS[Number(slot)]}-level slots`, times: Number(slots) }
        : perDay
          ? { key: spell.name, times: Number(perDay) }
          : shared?.kind === 'perDay'
            ? { key: ability.name, times: shared.times }
            : undefined;
      const at = /\(level (\d) version\)/i.exec(said)?.[1] ?? raised(name);
      spells.push({ spell, level: Number(at || slot || spell.level), ...(uses ? { uses } : {}) });
    }
  }
  if (!spells.length) return null;
  // A second list says "using the same spellcasting ability as Spellcasting".
  const words = /same spellcasting ability/i.test(desc)
    ? ([...monster.traits, ...monster.actions].find((a) => /^(innate )?spellcasting$/i.test(a.name))?.desc ?? desc)
    : desc;
  const named = /\b(Intelligence|Wisdom|Charisma|Constitution)\b/i.exec(words)?.[1].toLowerCase() as keyof typeof ABILITIES | undefined;
  const mod = named ? Math.floor((monster.scores[ABILITIES[named]] - 10) / 2) : 0;
  const number = (pattern: RegExp) => {
    const found = pattern.exec(words)?.[1];
    return found === undefined ? null : Number(found);
  };
  const dc = number(/spell save DC (\d+)/i);
  return {
    ability,
    dc,
    toHit: number(/\+(\d+) to hit/i) ?? (named && monster.proficiencyBonus !== null ? mod + monster.proficiencyBonus : null),
    mod,
    ...(named ? { casting: ABILITIES[named] } : {}),
    casterLevel: number(/(\d+)(?:st|nd|rd|th)-level spellcaster/i) ?? Math.max(1, Math.floor(monster.cr)),
    spells,
  };
}

/** Every list on the block, wherever it keeps them. */
export const castersOf = (monster: Monster, ruleset: Ruleset): MonsterCaster[] =>
  [...monster.traits, ...monster.actions, ...(monster.bonusActions ?? []), ...monster.reactions].flatMap(
    (ability) => casterOf(monster, ability, ruleset) ?? [],
  );
