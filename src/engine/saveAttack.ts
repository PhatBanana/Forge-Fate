import type { MonsterAbility } from '../data/monsters';
import type { SpellArea } from '../data/spellAreas';
import type { Ability } from '../types';
import type { SpellEffect } from './spellEffects';
import type { Casting } from '../fightSpells';
import { holdsNothing, saveRiderOf, sureHoldOf } from './monsterHolds';

/**
 * A dragon's breath, as something the fight can resolve. §166.
 *
 * The stat blocks carry the save and the dice as data and the shape only in
 * prose, the same split `strikes.ts` found for reach. So the shape is read out
 * of the sentence, and so is the one thing the data gets wrong: a save listed
 * beside dice does not mean the save is against the dice. A Behir's Swallow
 * lists 6d6 acid that arrives on its *next* turn, and a Sea Hag's Death Glare
 * deals damage only to whoever it did not simply drop. Both read as "save or
 * take 6d6" in the data and neither is. `onSuccess` is not trusted either: it
 * says "none" for an Adult Red Dragon's breath, whose sentence says half.
 */

export interface SaveAttack {
  effect: Extract<SpellEffect, { kind: 'save' }>;
  /** Absent where the prose names a target rather than ground. */
  area?: SpellArea & { self: boolean };
  /** §254: how far off they can be, where no shape says it. */
  range?: number;
}

/** The damage follows from the failed save in the same breath. */
const AT_ONCE = [
  /Failure: \d+ \(/, // 5.2
  /saving throw[^.]*(?:, taking|or take) \d+ \(/, // 5.1
  /On a failure, a target takes \d+ \(/, // 5.1's Water Elemental
  /enters the creature's space, and the creature takes \d+ \(/, // 5.1's cube
];

/** The ground it covers, or null for one creature, or for a shape unread. */
function groundOf(desc: string): SaveAttack['area'] | null {
  const find = (pattern: RegExp) => Number(pattern.exec(desc)?.[1] ?? 0);

  const cone = find(/(\d+)-foot[- ]cone/i);
  if (cone) return { shape: 'cone', feet: cone, self: true };
  const line =
    find(/(\d+)-foot(?:-long)?(?:, \d+-foot-?\s?wide)? line/i) ||
    find(/line(?: of \w+)? that is (\d+) ft\. long/i);
  if (line) return { shape: 'line', feet: line, self: true };
  // Before the burst around it: a thrown bolt also says how far "of it" it goes.
  // §200: a cloud that "extends out from" the creature is its own, not thrown.
  const ball =
    find(/(\d+)-foot[- ]radius/i) || find(/within (\d+) (?:ft\.|feet) of (?:that point|the flash)/i);
  if (ball) return { shape: 'sphere', feet: ball, self: /extends out from the/i.test(desc) };
  const around =
    find(/(\d+)-foot Emanation/i) || find(/within (\d+) (?:ft\.|feet) of /i);
  if (around) return { shape: 'sphere', feet: around, self: true };
  const cube = find(/(\d+)-foot Cube/i);
  return cube ? { shape: 'cube', feet: cube, self: false } : null;
}

/**
 * §207: 5.1's metallic dragons have one ability that says "uses one of the
 * following breath weapons", with the save and the dice only in the prose. Each
 * of them by itself, and anything else as it is. The use they share is the
 * ability's: spend that one, whichever was breathed.
 *
 * §238: and 5.1's succubus, whose kiss has its dice as data and its save only
 * in the prose.
 */
export function breathsOf(ability: MonsterAbility): MonsterAbility[] {
  if (!ability.save && ability.toHit === undefined && ability.damage?.length) {
    const [, dc, save] = /^[^.]*\. The target must make a DC (\d+) (\w+) saving throw against this magic, taking /.exec(ability.desc) ?? [];
    if (dc) return [{ ...ability, save: { ability: save.slice(0, 3).toLowerCase(), dc: Number(dc), onSuccess: 'half' } }];
  }
  if (!/^Breath Weapons/.test(ability.name)) return [ability];
  const found = ability.desc.split('\n').flatMap((part): MonsterAbility[] => {
    const [, name, desc] = /^([A-Z][a-z]+ Breath)\. (.+)$/.exec(part) ?? [];
    const [, dc, save] = /DC (\d+) (\w+) saving throw/.exec(desc ?? '') ?? [];
    if (!name || !dc) return [];
    const [, dice, type] = /taking \d+ \(([^)]+)\) (\w+) damage/.exec(desc) ?? [];
    return [{
      name, desc, usage: ability.usage,
      save: { ability: save.slice(0, 3).toLowerCase(), dc: Number(dc), onSuccess: dice ? 'half' : 'none' },
      ...(dice ? { damage: [{ dice: dice.replace(/ /g, ''), type }] } : {}),
    }];
  });
  return found.length ? found : [ability];
}

/** Null when it is not one, or when the save gives neither damage nor a condition read. */
export function saveAttackOf(ability: MonsterAbility): SaveAttack | null {
  const { save, damage, desc = '' } = ability;
  const sure = sureHoldOf(ability);
  if (sure) {
    return { effect: { kind: 'save', ability: sure.save, dc: 0, half: false, rolls: [], many: false, noSave: true, inflicts: sure } };
  }
  if (!save || ability.toHit !== undefined) return null;
  // §200: a gaze or a wail has a condition and no dice, or dice that come later.
  const rider = saveRiderOf(ability);
  const hold = rider && !holdsNothing(rider.hold) ? rider.hold : undefined;
  const drains = rider?.drains;
  // §255: "Otherwise, the target takes", for whoever an incubus cannot put to sleep.
  const atOnce = !!damage?.length && (!!hold?.frail || AT_ONCE.some((pattern) => pattern.test(desc)));
  if (!atOnce && !hold) return null;

  // §254: whoever the cube went over, and they are where it stopped or beside it.
  const cube = !!hold?.within?.cube;
  // §255: or whoever the elemental is on top of.
  const near = cube || /each creature in the [a-z]+['’]s space/i.test(desc);
  const many = cube || /\beach (?:[\w-]+ )?(?:creature|enemy|target)|three bolts/i.test(desc);
  // §213: a golem picks who it slows, so its 10 ft is a reach and no burst.
  const area = many && !near && !/targets one or more/i.test(desc) ? groundOf(desc) : null;
  return {
    effect: {
      kind: 'save',
      ability: save.ability as Ability,
      dc: save.dc,
      half: /half as much damage|Success: Half damage/i.test(desc),
      rolls: atOnce ? damage : [],
      many,
      ...(hold ? { inflicts: hold } : {}),
      ...(drains && atOnce ? { drains } : {}),
    },
    ...(area ? { area } : {}),
    ...(near ? { range: 5 } : {}),
  };
}

/** §202: legendary rows enter the same aiming flow as ordinary saves. */
export function legendarySaveOf(ability: MonsterAbility): Casting | null {
  const { desc = '', save } = ability;
  if (!save || /ends its turn there|teleports.*destination space/i.test(desc)) return null;
  const immediate = saveAttackOf(ability);
  if (!immediate && (ability.damage?.length || ability.toHit !== undefined)) return null;
  // "Each creature", not the "each of its turns" a gaze talks about.
  const many = /\beach (?:[\w-]+ )?(?:creature|enemy|target)\b/i.test(desc);
  const area = immediate?.area ?? (many ? groundOf(desc) ?? undefined : undefined);
  const range = Number(/within (\d+) (?:ft\.|feet)/i.exec(desc)?.[1]) || undefined;
  const effect = immediate?.effect ?? {
    kind: 'save' as const, ability: save.ability as Ability, dc: save.dc, half: false,
    rolls: [], many, rollOnly: true as const,
  };
  return {
    label: ability.name, spell: false, effect,
    ...(area ? { area: /searing burst/i.test(ability.name) ? { ...area, self: true } : area } : {}),
    ...(range ? { range } : {}),
    ...(/living creature|isn.t an Undead|non-undead/i.test(desc) ? { excludesUndead: true } : {}),
  };
}
