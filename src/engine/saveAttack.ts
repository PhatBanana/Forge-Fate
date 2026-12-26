import type { MonsterAbility } from '../data/monsters';
import type { SpellArea } from '../data/spellAreas';
import type { Ability } from '../types';
import type { SpellEffect } from './spellEffects';
import type { Casting } from '../fightSpells';
import { holdsNothing, saveRiderOf, sureHoldOf, tidy } from './monsterHolds';
import { wantsOf } from './wants';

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
 * §258: abilities whose words are too much their own to read, said again the way
 * 5.2 says things. What is left out is on the stat block and is the DM's: which
 * way a whirlwind throws somebody, and where the walk or the leap goes.
 */
const RESAID: [RegExp, { name?: string; desc: string }[]][] = [
  [/^The sphinx emits a magical roar\. Each time it roars before finishing a long rest, the roar is louder .* First Roar\. Each creature that fails a DC 18 /, [
    { name: 'First Roar', desc: 'Wisdom Saving Throw: DC 18, each creature within 500 feet of the sphinx that can hear the roar. Failure: The target has the Frightened condition for 1 minute, and it repeats the save at the end of each of its turns, ending the effect on itself on a success.' },
    { name: 'Second Roar', desc: 'Wisdom Saving Throw: DC 18, each creature within 500 feet of the sphinx that can hear the roar. Failure: The target has the Frightened and Deafened conditions for 1 minute. While Frightened, the target has the Paralyzed condition, and it repeats the save at the end of each of its turns, ending the effect on itself on a success.' },
    { name: 'Third Roar', desc: 'Constitution Saving Throw: DC 18, each creature within 500 feet of the sphinx that can hear the roar. Failure: 44 (8d10) Thunder damage, and the target has the Prone condition. Success: Half damage only.' },
  ]],
  [/^If the bulette jumps at least 15 ft\./, [
    { desc: "Strength Saving Throw: DC 16, each creature in the bulette's space, which can make a Dexterity save instead. Failure: 14 (3d6 + 4) Bludgeoning damage plus 14 (3d6 + 4) Slashing damage, and the target has the Prone condition. Success: Half damage only." },
  ]],
  [/^Each creature in the elemental's space must make a DC 13 Strength saving throw\. On a failure, a target takes 15 \(3d8 \+ 2\)/, [
    { desc: "Strength Saving Throw: DC 13, each creature in the elemental's space. Failure: 15 (3d8 + 2) Bludgeoning damage, and the target has the Prone condition. Success: Half damage only." },
  ]],
  [/^The harpy sings a magical melody\. Every humanoid and giant/, [
    { desc: "Wisdom Saving Throw: DC 11, each Humanoid and Giant within 300 feet of the harpy that can hear the song. Failure: The target has the Charmed condition until the song ends and repeats the save at the end of each of its turns. While Charmed, the target has the Incapacitated condition and ignores the Luring Song of other harpies. If the target is more than 5 feet from the harpy, the target moves on its turn toward the harpy by the most direct route. It doesn't avoid Opportunity Attacks; however, before moving into damaging terrain and whenever it takes damage from a source other than the harpy, the target repeats the save. Success: The target is immune to this harpy's Luring Song for 24 hours." },
  ]],
];

/** The save and the dice, out of 5.2's own way of saying them. */
function fromWords(desc: string): Pick<MonsterAbility, 'save' | 'damage'> {
  const [, ability, dc] = /^(\w+) Saving Throw: DC (\d+)/.exec(desc)!;
  const damage = [...desc.matchAll(/\(([^)]*\dd\d[^)]*)\) (\w+) damage/g)].map(([, dice, type]) => ({
    dice: dice.replace(/ /g, ''), type: type.toLowerCase(),
  }));
  return {
    save: { ability: ability.slice(0, 3).toLowerCase(), dc: Number(dc), onSuccess: /Success: Half/.test(desc) ? 'half' : 'none' },
    ...(damage.length ? { damage } : {}),
  };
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
  const again = RESAID.find(([pattern]) => pattern.test(tidy(ability.desc).replace(/\bft\b(?!\.)/g, 'ft.')))?.[1];
  if (again) return again.map(({ name, desc }) => ({ ...ability, ...(name ? { name } : {}), desc, ...fromWords(desc) }));
  // §258: whoever a centaur runs over is told apart in the sentence before.
  const over = /^(.*) Each creature whose space the (\w+) enters is targeted once by the following effect\. (\w+ Saving Throw: DC \d+)\. /.exec(ability.desc);
  if (over) return [{ ...ability, desc: `${over[1]} ${over[3]}, each creature in the ${over[2]}'s path. ${ability.desc.slice(over[0].length)}` }];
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
  const wants = wantsOf(desc);
  const bare = { kind: 'save' as const, ability: 'con' as const, dc: 0, half: false, many: false, noSave: true as const, ...(wants ? { wants } : {}) };
  // §258: hauled in, with nothing to save against. Only by what holds them.
  const [, feet] = /^The [a-z]+ pulls (?:each|one) creature [^.]*? up to (\d+) (?:feet|ft\.) straight toward it(?:self)?\.$/i.exec(desc.trim()) ?? [];
  if (!save && feet && wants) {
    const [, within] = /one creature within (\d+) feet/i.exec(desc) ?? [];
    return { effect: { ...bare, rolls: [], many: /each creature/i.test(desc), pull: Number(feet) }, ...(within ? { range: Number(within) } : {}) };
  }
  // §258: and what an aboleth takes from whoever it has charmed.
  if (!save && damage?.length && wants && /, and the [a-z]+ regains hit points equal to the damage the creature takes\.$/i.test(desc.trim())) {
    return { effect: { ...bare, rolls: damage, feeds: true } };
  }
  if (!save || ability.toHit !== undefined) return null;
  // §200: a gaze or a wail has a condition and no dice, or dice that come later.
  const rider = saveRiderOf(ability);
  const hold = rider && !holdsNothing(rider.hold) ? rider.hold : undefined;
  const drains = rider?.drains;
  // §255: "Otherwise, the target takes", for whoever an incubus cannot put to sleep.
  // §258: a sea hag's glare, on anybody or on whoever is nearly gone.
  const [, few] = /If the target has (\d+) Hit Points or fewer, it drops to 0 Hit Points\. Otherwise, the target takes/i.exec(desc) ?? [];
  const downs = few ? Number(few) : /saving throw against this magic or drop to 0 hit points\.$/i.test(desc.trim()) ? Number.MAX_SAFE_INTEGER : undefined;
  const atOnce = !!damage?.length && (!!hold?.frail || !!few || AT_ONCE.some((pattern) => pattern.test(desc)));
  // §264: what a failed save does to where they are standing.
  const back = Number(/(?:Failure:|On a failed save,)[^.]*? pushed (?:up to )?(\d+) (?:feet|ft) (?:straight )?away from the /i.exec(tidy(desc))?.[1] ?? 0);
  // §265: a chain devil's chain.
  const [, reeled] = /moves the target up to (\d+) feet straight toward itself/i.exec(desc) ?? [];
  if (!atOnce && !hold && downs === undefined && !back) return null;

  // §254: whoever the cube went over, and they are where it stopped or beside it.
  const cube = !!hold?.within?.cube;
  // §255: or whoever the elemental is on top of.
  const near = cube || /each creature in the [a-z]+['’]s space/i.test(desc);
  const many = cube || /\beach (?:[\w-]+ )?(?:creature|enemy|target|humanoid)\b|three bolts/i.test(desc);
  // §213: a golem picks who it slows, so its 10 ft is a reach and no burst.
  const area = many && !near && !/targets one or more/i.test(desc) ? groundOf(desc) : null;
  // §258: a trample or a glare is for one of them, and only so far off.
  const [, within] = (wants || downs !== undefined) && /within (\d+) (?:feet|ft)/i.exec(desc.split(/Failure:/)[0]) || [];
  return {
    effect: {
      kind: 'save',
      ability: save.ability as Ability,
      dc: save.dc,
      half: /half as much damage|Success: Half damage/i.test(desc),
      rolls: atOnce ? damage : [],
      many,
      ...(hold ? { inflicts: hold } : {}),
      ...(back ? { push: back } : reeled ? { push: Number(reeled), toward: true as const } : {}),
      ...(drains && atOnce ? { drains } : {}),
      ...(wants ? { wants } : {}),
      ...(downs === undefined ? {} : { downs }),
      ...(/which can make a Dexterity save instead/.test(desc) ? { or: 'dex' as const } : {}),
      ...(/\bthat can hear\b|\bable to hear\b/i.test(desc) ? { heard: true as const } : {}),
    },
    ...(area ? { area } : {}),
    ...(near ? { range: 5 } : !area && within ? { range: Number(within) } : {}),
  };
}

/** §202: legendary rows enter the same aiming flow as ordinary saves. */
export function legendarySaveOf(ability: MonsterAbility, actions: readonly MonsterAbility[] = []): Casting | null {
  const { desc = '', save } = ability;
  // §258: the shock wave at the end of a tarrasque's walk.
  const [, wave] = /shock wave in a (\d+)-foot Emanation[^.]*\. Creatures in that area lose Concentration and, if Medium or smaller, have the Prone condition\./.exec(desc) ?? [];
  if (wave) {
    return {
      label: ability.name, spell: false, area: { shape: 'sphere', feet: Number(wave), self: true },
      effect: {
        kind: 'save', ability: 'con', dc: 0, half: false, rolls: [], many: true, noSave: true,
        inflicts: { conditions: ['prone'], save: 'con', concentration: false, upTo: 'Medium', jolts: 'always' },
      },
    };
  }
  // §258: "it uses Consume Memories and regains 5 (1d10) Hit Points."
  const [, used, dice] = /, it uses ([A-Z][\w ]+?) and regains \d+ \(([^)]+)\) Hit Points\.$/.exec(desc.trim()) ?? [];
  const same = used && actions.find((a) => a.name === used);
  if (same) {
    const casting = legendarySaveOf(same);
    return casting?.effect.kind === 'save' ? { ...casting, label: ability.name, effect: { ...casting.effect, feeds: dice.replace(/ /g, '') } } : null;
  }
  if (!save) {
    const sure = saveAttackOf(ability);
    return sure?.effect.feeds ? { label: ability.name, spell: false, ...sure } : null;
  }
  if ( /ends its turn there|teleports.*destination space/i.test(desc)) return null;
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
