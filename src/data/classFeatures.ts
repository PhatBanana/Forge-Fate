import type { Ability, ClassId, MoveGrant, Ruleset, SightGrant } from '../types';
import { FORGE_CLASS_FEATURES } from './forge/classes';

/**
 * What each class gives you, level by level.
 *
 * This is a display table and an engine table at once. The `summary` answers
 * "what do I get at 6"; the `tags` are what the engine reads, so facts like
 * Extra Attack live here rather than as `klass.id === 'monk'` checks scattered
 * through character.ts, defense.ts and proficiency.ts.
 *
 * Rules text is summarised, not reproduced, matching the rest of the app.
 *
 * Both editions are checked against their SRD in `srdAudit.test.ts`. A feature
 * whose rule moved in 2024 is two rows, one per edition; a row with no
 * `rulesets` says something true of both (§168).
 *
 * `Subclass.features` carries only the ones that change maths the engine
 * computes - which is exactly the set that used to be hardcoded. The rest live
 * in `subclassFeatures.ts`, keyed by subclass id, because the printed sheet
 * needs them and a curated one-line note cannot fill a Features and Traits box.
 */

export type FeatureTag =
  | 'extra-attack'
  | 'half-proficiency'
  | 'reliable-talent'
  | 'unarmored-defense'
  | 'fighting-style'
  | 'expertise'
  | 'asi'
  /**
   * The damage model's nova round doubles the Attack action once. It found
   * this by matching the string "Action Surge", which broke the day the SRD
   * audit renamed the row to carry its use count - so the fact is a tag now,
   * on every tier, and the display name is free to change.
   */
  | 'action-surge';

export type ClassOptionKind =
  | 'fighting-style'
  | 'invocation'
  | 'metamagic'
  | 'maneuver'
  | 'pact-boon'
  | 'divine-order'
  | 'primal-order'
  | 'blessed-strikes'
  | 'elemental-fury'
  | 'hunters-prey';

export interface ClassFeature {
  level: number;
  name: string;
  summary: string;
  /** Absent means both rulesets. */
  rulesets?: Ruleset[];
  tags?: FeatureTag[];
  /** Choices this feature opens: two invocations, three maneuvers, a style. */
  grants?: { kind: ClassOptionKind; count: number };
  /** §169: saving throws it makes you proficient in. */
  saves?: Ability[];
  /** §169: spells it keeps prepared for you, by id, free of the count. */
  prepared?: string[];
  /** §169: further picks from the class's own skill list. */
  skillPicks?: number;
  /** For 'expertise': how many skills this grant covers. */
  count?: number;
  /**
   * For 'unarmored-defense': the ability added on top of 10, and whether a
   * shield is allowed alongside. The Monk's forbids one, the Barbarian's
   * does not.
   */
  unarmored?: { extra: Ability; allowsShield: boolean };
  /**
   * What this feature does to your eyes: the subclasses that hand out
   * darkvision, and any that see through the magical kind.
   *
   * On the feature rather than in a list keyed by subclass id, so a feature
   * that arrives at 6th level starts working at 6th level for free - the
   * progression is already computed, and the sense rides along with it.
   */
  sight?: SightGrant;
  /**
   * What this feature does to how you get about: the climb speeds, the
   * swim speeds and the "climbing costs you nothing" waivers that a dozen
   * subclasses hand out and nothing could read until §65.
   */
  move?: MoveGrant;
  /**
   * §163: a capstone that raises scores past 20 - the Barbarian's Primal
   * Champion, the 2024 Monk's Body and Mind. Applied after every ordinary
   * increase has stopped at 20, to its own ceiling, and never lowers a score
   * that is already higher.
   */
  scoreRaise?: { abilities: Ability[]; amount: number; max: number };
}

/**
 * The Ability Score Improvement levels are already on `CharClass.asiLevels` and
 * drive the planner, so they are not repeated as features. Everything else a
 * class gives you is here.
 */
export const CLASS_FEATURES: Record<ClassId, ClassFeature[]> = {
  /*
    The app's own four. Spread in rather than typed here so that `forge/` stays
    the one directory you delete to remove every trace of them - the same rule
    the subclasses follow.

    This record is the only hard `Record<ClassId, ...>` in the app, which is
    why a new class cannot be added without landing here: TypeScript refuses
    the file until all seventeen keys are present. That is the check working,
    not an obstacle.
  */
  ...FORGE_CLASS_FEATURES,

  artificer: [
    { level: 1, name: 'Magical Tinkering', summary: 'Give tiny properties to objects: light, a recorded message, a smell.' },
    { level: 1, name: 'Spellcasting', summary: 'Half caster on Intelligence, preparing from the Artificer list.' },
    { level: 2, name: 'Infuse Item', summary: 'Permanent magic items for you and the party, reworked on every long rest. The reason to play the class.' },
    { level: 3, name: 'The Right Tool for the Job', summary: 'Conjure any set of artisan\'s tools in an hour.' },
    { level: 6, name: 'Tool Expertise', summary: 'Double proficiency on every tool you are proficient with.' },
    { level: 7, name: 'Flash of Genius', summary: 'Add Intelligence to an ally\'s check or save as a reaction. Excellent and easy to forget.' },
    { level: 10, name: 'Magic Item Adept', summary: 'A fourth attunement slot and faster crafting.' },
    { level: 11, name: 'Spell-Storing Item', summary: 'Load a 1st or 2nd level spell into an item for the party to use all day.' },
    { level: 14, name: 'Magic Item Savant', summary: 'A fifth attunement slot; ignore class, race and level requirements on items.' },
    { level: 18, name: 'Magic Item Master', summary: 'A sixth attunement slot.' },
    { level: 20, name: 'Soul of Artifice', summary: '+1 to all saves per attunement, and drop to 1 HP once per long rest.' },
  ],

  barbarian: [
    { level: 1, name: 'Rage', summary: 'Resistance to bludgeoning, piercing and slashing, bonus melee damage, advantage on Strength checks and saves.', rulesets: ['2014'] },
    { level: 1, name: 'Unarmored Defense', summary: 'AC 10 + Dexterity + Constitution while wearing no armor. A shield still works.', tags: ['unarmored-defense'], unarmored: { extra: 'con', allowsShield: true } },
    { level: 1, name: 'Rage', summary: 'Resistance to bludgeoning, piercing and slashing, bonus damage on Strength attacks, advantage on Strength checks and saves. A short rest returns one use, a long rest all of them.', rulesets: ['2024'] },
    { level: 1, name: 'Weapon Mastery', summary: 'The mastery property of two kinds of simple or martial melee weapon, rising to four by 10. Swap one on a long rest.', rulesets: ['2024'] },
    { level: 2, name: 'Reckless Attack', summary: 'Advantage on your Strength attacks, and everyone gets advantage on you. Usually worth it.' },
    { level: 2, name: 'Danger Sense', summary: 'Advantage on Dexterity saves against effects you can see.', rulesets: ['2014'] },
    { level: 2, name: 'Danger Sense', summary: 'Advantage on Dexterity saves unless you are incapacitated.', rulesets: ['2024'] },
    { level: 3, name: 'Primal Knowledge', summary: 'Another skill from the Barbarian list, and while raging Acrobatics, Intimidation, Perception, Stealth and Survival can be Strength checks.', rulesets: ['2024'], skillPicks: 1 },
    { level: 5, name: 'Extra Attack', summary: 'Attack twice with the Attack action.', tags: ['extra-attack'] },
    { level: 5, name: 'Fast Movement', summary: '+10 feet of speed while not in heavy armor.' },
    { level: 7, name: 'Feral Instinct', summary: 'Advantage on initiative, and you can act while surprised if you rage first.', rulesets: ['2014'] },
    { level: 7, name: 'Feral Instinct', summary: 'Advantage on initiative.', rulesets: ['2024'] },
    { level: 7, name: 'Instinctive Pounce', summary: 'Move up to half your speed as part of the bonus action that starts a rage.', rulesets: ['2024'] },
    // 2024 replaced Brutal Critical outright with Brutal Strike, so the whole
    // ladder is 2014-only. Untagged, a 2024 Barbarian was handed both.
    { level: 9, name: 'Brutal Critical (1 die)', summary: 'An extra damage die on a critical hit. Underwhelming - crits are rare.', rulesets: ['2014'] },
    { level: 9, name: 'Brutal Strike', summary: 'Trade Reckless Attack\'s advantage for extra damage and a rider.', rulesets: ['2024'] },
    { level: 11, name: 'Relentless Rage', summary: 'A Constitution save keeps you at 1 HP instead of dropping while raging.', rulesets: ['2014'] },
    { level: 11, name: 'Relentless Rage', summary: 'A DC 10 Constitution save turns a drop to 0 into twice your level in hit points while raging. The DC rises by 5 each time until you rest.', rulesets: ['2024'] },
    { level: 13, name: 'Brutal Critical (2 dice)', summary: 'A second extra damage die on a critical hit.', rulesets: ['2014'] },
    { level: 13, name: 'Improved Brutal Strike', summary: 'Two more Brutal Strike effects: spoil the target\'s next save and its opportunity attacks, or give the next other creature to attack it +5 to hit.', rulesets: ['2024'] },
    { level: 15, name: 'Persistent Rage', summary: 'Rage no longer ends early from not attacking or taking damage.', rulesets: ['2014'] },
    { level: 15, name: 'Persistent Rage', summary: 'Regain every use of Rage when you roll initiative, once per long rest, and a rage lasts its 10 minutes without extending it.', rulesets: ['2024'] },
    { level: 17, name: 'Brutal Critical (3 dice)', summary: 'A third extra damage die on a critical hit.', rulesets: ['2014'] },
    { level: 17, name: 'Improved Brutal Strike', summary: 'Brutal Strike deals 2d10, and you can use two different effects at once.', rulesets: ['2024'] },
    { level: 18, name: 'Indomitable Might', summary: 'A Strength check below your Strength score counts as your score.', rulesets: ['2014'] },
    { level: 18, name: 'Indomitable Might', summary: 'A Strength check or save below your Strength score counts as your score.', rulesets: ['2024'] },
    { level: 20, name: 'Primal Champion', summary: '+4 Strength and Constitution, to a maximum of 24.', rulesets: ['2014'], scoreRaise: { abilities: ['str', 'con'], amount: 4, max: 24 } },
    { level: 20, name: 'Primal Champion', summary: '+4 Strength and Constitution, to a maximum of 25.', rulesets: ['2024'], scoreRaise: { abilities: ['str', 'con'], amount: 4, max: 25 } },
  ],

  bard: [
    { level: 1, name: 'Bardic Inspiration', summary: 'A die an ally adds to a check, attack or save. Scales from d6 to d12.' },
    { level: 1, name: 'Spellcasting', summary: 'Full caster on Charisma, with spells known rather than prepared.', rulesets: ['2014'] },
    { level: 1, name: 'Spellcasting', summary: 'Full caster on Charisma, preparing from the Bard list. You can replace one spell each time you gain a level.', rulesets: ['2024'] },
    { level: 2, name: 'Jack of All Trades', summary: 'Half your proficiency bonus on any check you are not already proficient in.', rulesets: ['2014'], tags: ['half-proficiency'] },
    { level: 2, name: 'Song of Rest', summary: 'Extra healing for the party on a short rest.', rulesets: ['2014'] },
    { level: 2, name: 'Expertise', summary: 'Double proficiency on two skills.', rulesets: ['2024'], tags: ['expertise'], count: 2 },
    { level: 2, name: 'Jack of All Trades', summary: 'Half your proficiency bonus on any check that uses a skill you lack.', rulesets: ['2024'], tags: ['half-proficiency'] },
    { level: 3, name: 'Expertise', summary: 'Double proficiency on two skills.', rulesets: ['2014'], tags: ['expertise'], count: 2 },
    { level: 5, name: 'Font of Inspiration', summary: 'Bardic Inspiration comes back on a short rest, not just a long one. The class\'s real power spike.', rulesets: ['2014'] },
    { level: 5, name: 'Bardic Inspiration (d8)', summary: 'The inspiration die grows to a d8.' },
    { level: 5, name: 'Font of Inspiration', summary: 'Bardic Inspiration comes back on a short rest, not just a long one, and a spell slot buys back one use. The class\'s real power spike.', rulesets: ['2024'] },
    { level: 6, name: 'Countercharm', summary: 'Advantage against being frightened or charmed for you and nearby allies.', rulesets: ['2014'] },
    { level: 7, name: 'Countercharm', summary: 'When you or a creature within 30 feet fails a save against being charmed or frightened, your reaction rerolls it with advantage.', rulesets: ['2024'] },
    { level: 9, name: 'Song of Rest (d8)', summary: 'The short-rest healing die grows to a d8.', rulesets: ['2014'] },
    { level: 9, name: 'Expertise', summary: 'Double proficiency on two more skills.', rulesets: ['2024'], tags: ['expertise'], count: 2 },
    { level: 10, name: 'Magical Secrets', summary: 'Two spells from any class list. This is what makes a Bard able to do anything.', rulesets: ['2014'] },
    { level: 10, name: 'Expertise', summary: 'Double proficiency on two more skills.', rulesets: ['2014'], tags: ['expertise'], count: 2 },
    { level: 10, name: 'Bardic Inspiration (d10)', summary: 'The inspiration die grows to a d10.' },
    { level: 10, name: 'Magical Secrets', summary: 'From here on, new prepared spells can come from the Bard, Cleric, Druid and Wizard lists. This is what makes a Bard able to do anything.', rulesets: ['2024'] },
    { level: 13, name: 'Song of Rest (d10)', summary: 'The short-rest healing die grows to a d10.', rulesets: ['2014'] },
    // 2014 grants Magical Secrets three times; 2024 folded the later two into
    // the level-10 grant, so these two rows are the older edition's.
    { level: 14, name: 'Magical Secrets', summary: 'Two more spells from any class list.', rulesets: ['2014'] },
    { level: 15, name: 'Bardic Inspiration (d12)', summary: 'The inspiration die grows to a d12.' },
    { level: 17, name: 'Song of Rest (d12)', summary: 'The short-rest healing die grows to a d12.', rulesets: ['2014'] },
    { level: 18, name: 'Magical Secrets', summary: 'Two more spells from any class list.', rulesets: ['2014'] },
    { level: 18, name: 'Superior Inspiration', summary: 'Roll initiative with fewer than two uses of Bardic Inspiration and you go back up to two.', rulesets: ['2024'] },
    { level: 20, name: 'Superior Inspiration', summary: 'Regain Bardic Inspiration uses when you roll initiative.', rulesets: ['2014'] },
    { level: 20, name: 'Words of Creation', summary: 'Power Word Heal and Power Word Kill are always prepared, and each can take a second target within 10 feet of the first.', rulesets: ['2024'], prepared: ['power-word-heal', 'power-word-kill'] },
  ],

  cleric: [
    { level: 1, name: 'Spellcasting', summary: 'Full caster on Wisdom, preparing from the whole Cleric list every day.' },
    { level: 1, name: 'Divine Domain', summary: 'Your subclass, chosen at 1st level.', rulesets: ['2014'] },
    { level: 1, name: 'Divine Order', summary: 'Protector for martial weapons and heavy armor, or Thaumaturge for a cantrip and your Wisdom on Arcana and Religion checks.', rulesets: ['2024'], grants: { kind: 'divine-order', count: 1 } },
    { level: 2, name: 'Channel Divinity (1/rest)', summary: 'One use of Channel Divinity, back on a short rest.', rulesets: ['2014'] },
    { level: 2, name: 'Channel Divinity: Turn Undead', summary: 'Undead within 30 feet that fail a Wisdom save flee for a minute.', rulesets: ['2014'] },
    { level: 2, name: 'Channel Divinity', summary: 'Two uses, rising to four by 18. A short rest returns one, a long rest all of them.', rulesets: ['2024'] },
    // SRD 5.2 prints these two inside Channel Divinity. They are what it is spent
    // on, so they get rows here, like the things a Monk spends Focus on (§168).
    { level: 2, name: 'Channel Divinity: Divine Spark', summary: '1d8 plus Wisdom at a creature within 30 feet, as healing or as necrotic or radiant damage. More dice at 7, 13 and 18.', rulesets: ['2024'] },
    { level: 2, name: 'Channel Divinity: Turn Undead', summary: 'Undead within 30 feet that fail a Wisdom save are frightened and incapacitated for a minute, or until they take damage.', rulesets: ['2024'] },
    { level: 5, name: 'Destroy Undead (CR 1/2 or below)', summary: 'Turned undead of low enough CR are destroyed outright.', rulesets: ['2014'] },
    { level: 5, name: 'Sear Undead', summary: 'Turn Undead also deals radiant damage: a d8 for each point of your Wisdom modifier.', rulesets: ['2024'] },
    { level: 6, name: 'Channel Divinity (2/rest)', summary: 'A second use of Channel Divinity per rest.', rulesets: ['2014'] },
    { level: 7, name: 'Blessed Strikes', summary: '1d8 extra damage on one weapon hit each turn, or your Wisdom modifier on Cleric cantrip damage.', rulesets: ['2024'], grants: { kind: 'blessed-strikes', count: 1 } },
    { level: 8, name: 'Destroy Undead (CR 1 or below)', summary: 'Destroy turned undead up to CR 1.', rulesets: ['2014'] },
    { level: 10, name: 'Divine Intervention', summary: 'Ask your deity for help. A percentile roll at first, automatic at 20.', rulesets: ['2014'] },
    { level: 10, name: 'Divine Intervention', summary: 'Cast any Cleric spell of 5th level or lower without a slot or materials, once per long rest.', rulesets: ['2024'] },
    { level: 11, name: 'Destroy Undead (CR 2 or below)', summary: 'Destroy turned undead up to CR 2.', rulesets: ['2014'] },
    { level: 14, name: 'Destroy Undead (CR 3 or below)', summary: 'Destroy turned undead up to CR 3.', rulesets: ['2014'] },
    { level: 14, name: 'Improved Blessed Strikes', summary: 'The weapon hit grows to 2d8, or a damaging cantrip also gives temporary hit points equal to twice your Wisdom modifier.', rulesets: ['2024'] },
    { level: 17, name: 'Destroy Undead (CR 4 or below)', summary: 'Destroy turned undead up to CR 4.', rulesets: ['2014'] },
    { level: 18, name: 'Channel Divinity (3/rest)', summary: 'A third use of Channel Divinity per rest.', rulesets: ['2014'] },
    { level: 20, name: 'Divine Intervention Improvement', summary: 'Divine Intervention always works.', rulesets: ['2014'] },
    { level: 20, name: 'Greater Divine Intervention', summary: 'Divine Intervention can cast Wish. It then takes 2d4 long rests to come back.', rulesets: ['2024'] },
  ],

  druid: [
    { level: 1, name: 'Druidic', summary: 'A secret language, and you can leave hidden messages in it.', rulesets: ['2014'] },
    { level: 1, name: 'Spellcasting', summary: 'Full caster on Wisdom, preparing from the whole Druid list every day.' },
    { level: 1, name: 'Druidic', summary: 'A secret language you can leave hidden messages in, and Speak with Animals is always prepared.', rulesets: ['2024'], prepared: ['speak-with-animals'] },
    { level: 1, name: 'Primal Order', summary: 'Warden for martial weapons and medium armor, or Magician for a cantrip and your Wisdom on Arcana and Nature checks.', rulesets: ['2024'], grants: { kind: 'primal-order', count: 1 } },
    { level: 2, name: 'Wild Shape', summary: 'Turn into a beast twice per short rest. Circle of the Moon makes this a combat form; otherwise it is utility.', rulesets: ['2014'] },
    { level: 2, name: 'Wild Shape', summary: 'Turn into one of four known beasts as a bonus action. Two uses, rising to four by 17. A short rest returns one, a long rest all of them.', rulesets: ['2024'] },
    { level: 2, name: 'Wild Companion', summary: 'Spend a spell slot or a use of Wild Shape to cast Find Familiar.', rulesets: ['2024'] },
    // The 2014 Wild Shape ladder: the CR cap rises and the movement bans lift.
    // 2024 has its own two steps, below.
    { level: 4, name: 'Wild Shape (CR 1/2, no flying speed)', summary: 'Beasts up to CR 1/2, and swimming forms are allowed.', rulesets: ['2014'] },
    // The 2024 Beast Shapes table still raises the CR cap at 4 and 8, and the
    // number of known forms with it (§168).
    { level: 4, name: 'Wild Shape (CR 1/2, no Fly Speed)', summary: 'Six known forms, up to CR 1/2.', rulesets: ['2024'] },
    { level: 5, name: 'Wild Resurgence', summary: 'With no Wild Shape left, trade a spell slot for a use. Once per long rest, trade a use for a 1st level slot.', rulesets: ['2024'] },
    { level: 7, name: 'Elemental Fury', summary: '1d8 extra elemental damage on one weapon or beast attack each turn, or your Wisdom modifier on Druid cantrip damage.', rulesets: ['2024'], grants: { kind: 'elemental-fury', count: 1 } },
    { level: 8, name: 'Wild Shape (CR 1)', summary: 'Beasts up to CR 1, flying forms included.', rulesets: ['2014'] },
    { level: 8, name: 'Wild Shape (CR 1)', summary: 'Eight known forms, up to CR 1, flying forms included.', rulesets: ['2024'] },
    { level: 15, name: 'Improved Elemental Fury', summary: 'The extra elemental damage grows to 2d8, or your cantrips reach 300 feet further.', rulesets: ['2024'] },
    { level: 18, name: 'Timeless Body', summary: 'You age more slowly.', rulesets: ['2014'] },
    { level: 18, name: 'Beast Spells', summary: 'Cast spells while wild shaped.' },
    { level: 20, name: 'Archdruid', summary: 'Unlimited Wild Shape, and ignore the verbal and somatic components of Druid spells.', rulesets: ['2014'] },
    { level: 20, name: 'Archdruid', summary: 'Regain a use of Wild Shape when you roll initiative with none left, and once per long rest turn uses into one spell slot at 2 levels each. You also age slowly.', rulesets: ['2024'] },
  ],

  fighter: [
    { level: 1, name: 'Fighting Style', summary: 'A combat specialisation you keep for the whole character.', rulesets: ['2014'], tags: ['fighting-style'], grants: { kind: 'fighting-style', count: 1 } },
    { level: 1, name: 'Second Wind', summary: 'Heal 1d10 + level as a bonus action, once per short rest.', rulesets: ['2014'] },
    { level: 1, name: 'Fighting Style', summary: 'A Fighting Style feat, which you can swap for another each time you gain a level.', rulesets: ['2024'], tags: ['fighting-style'], grants: { kind: 'fighting-style', count: 1 } },
    { level: 1, name: 'Second Wind', summary: 'Heal 1d10 + level as a bonus action. Two uses, rising to four by 10. A short rest returns one, a long rest all of them.', rulesets: ['2024'] },
    { level: 1, name: 'Weapon Mastery', summary: 'The mastery property of three kinds of simple or martial weapon, rising to six by 16. Swap one on a long rest.', rulesets: ['2024'] },
    { level: 2, name: 'Action Surge (1 use)', summary: 'One extra action on your turn, once per short rest. The single best action-economy feature in the game.', rulesets: ['2014'], tags: ['action-surge'] },
    { level: 2, name: 'Action Surge (1 use)', summary: 'One extra action on your turn, but not the Magic action, once per short rest. The single best action-economy feature in the game.', rulesets: ['2024'], tags: ['action-surge'] },
    { level: 2, name: 'Tactical Mind', summary: 'Spend a Second Wind to add 1d10 to a failed ability check. It is not spent if the check still fails.', rulesets: ['2024'] },
    { level: 5, name: 'Extra Attack', summary: 'Attack twice with the Attack action.', tags: ['extra-attack'] },
    { level: 5, name: 'Tactical Shift', summary: 'Second Wind also lets you move half your speed without provoking opportunity attacks.', rulesets: ['2024'] },
    { level: 9, name: 'Indomitable (1 use)', summary: 'Reroll a failed saving throw, once per long rest.', rulesets: ['2014'] },
    { level: 9, name: 'Indomitable (1 use)', summary: 'Reroll a failed saving throw with a bonus equal to your level, once per long rest.', rulesets: ['2024'] },
    { level: 9, name: 'Tactical Master', summary: 'Swap a mastered weapon\'s property for Push, Sap or Slow on any attack.', rulesets: ['2024'] },
    { level: 11, name: 'Extra Attack (2)', summary: 'Attack three times. Only the Fighter gets this.', tags: ['extra-attack'] },
    { level: 13, name: 'Indomitable (2 uses)', summary: 'A second Indomitable reroll per long rest.' },
    { level: 13, name: 'Studied Attacks', summary: 'Miss a creature and your next attack against it has advantage, until the end of your next turn.', rulesets: ['2024'] },
    { level: 17, name: 'Action Surge (2 uses)', summary: 'A second Action Surge per short rest.', tags: ['action-surge'] },
    { level: 17, name: 'Indomitable (3 uses)', summary: 'A third Indomitable reroll per long rest.' },
    { level: 20, name: 'Extra Attack (3)', summary: 'Attack four times.', tags: ['extra-attack'] },
  ],

  monk: [
    { level: 1, name: 'Unarmored Defense', summary: 'AC 10 + Dexterity + Wisdom while wearing no armor and no shield.', tags: ['unarmored-defense'], unarmored: { extra: 'wis', allowsShield: false } },
    { level: 1, name: 'Martial Arts', summary: 'Dexterity on unarmed and monk weapon attacks, a scaling damage die, and a bonus-action unarmed strike.' },
    { level: 2, name: 'Ki', summary: 'Points for Flurry of Blows, Patient Defense and Step of the Wind, back on a short rest.', rulesets: ['2014'] },
    /*
      The three things ki is actually for. The Ki row above named them in its
      summary and the table listed none of them, so the Class features panel
      and the printed sheet both told a level-2 Monk they had a pool of points
      and nothing to spend it on. All three survive into 2024, but two of them
      gained a free version there, so each edition has its own rows (§168).
    */
    { level: 2, name: 'Flurry of Blows', summary: 'Spend 1 ki after the Attack action for two bonus-action unarmed strikes.', rulesets: ['2014'] },
    { level: 2, name: 'Patient Defense', summary: 'Spend 1 ki to Dodge as a bonus action.', rulesets: ['2014'] },
    { level: 2, name: 'Step of the Wind', summary: 'Spend 1 ki to Dash or Disengage as a bonus action, and double your jump.', rulesets: ['2014'] },
    { level: 2, name: 'Unarmored Movement', summary: '+10 feet of speed unarmored, rising to +30 by 18.' },
    { level: 2, name: 'Monk\'s Focus', summary: 'Focus Points for Flurry of Blows, Patient Defense and Step of the Wind, back on a short rest.', rulesets: ['2024'] },
    { level: 2, name: 'Flurry of Blows', summary: 'Spend 1 Focus Point for two unarmed strikes as a bonus action.', rulesets: ['2024'] },
    { level: 2, name: 'Patient Defense', summary: 'Disengage as a bonus action for free, or spend 1 Focus Point to Disengage and Dodge.', rulesets: ['2024'] },
    { level: 2, name: 'Step of the Wind', summary: 'Dash as a bonus action for free, or spend 1 Focus Point to Disengage and Dash with your jump doubled.', rulesets: ['2024'] },
    { level: 2, name: 'Uncanny Metabolism', summary: 'Regain all your Focus Points when you roll initiative, and heal your Martial Arts die + level. Once per long rest.', rulesets: ['2024'] },
    { level: 3, name: 'Deflect Missiles', summary: 'Reduce ranged weapon damage as a reaction, and throw it back for ki.', rulesets: ['2014'] },
    { level: 3, name: 'Deflect Attacks', summary: 'Reduce a bludgeoning, piercing or slashing hit by 1d10 + Dexterity + level as a reaction, and send it back for 1 Focus Point if nothing gets through.', rulesets: ['2024'] },
    { level: 4, name: 'Slow Fall', summary: 'Reduce falling damage by five times your level as a reaction.' },
    { level: 5, name: 'Extra Attack', summary: 'Attack twice with the Attack action.', tags: ['extra-attack'] },
    { level: 5, name: 'Stunning Strike', summary: 'Spend ki to stun on a failed Constitution save. The Monk\'s best turn, and the reason Wisdom matters.', rulesets: ['2014'] },
    { level: 5, name: 'Stunning Strike', summary: 'Once per turn, spend 1 Focus Point to stun on a failed Constitution save. Even a success halves its speed and gives the next attack advantage.', rulesets: ['2024'] },
    { level: 6, name: 'Ki-Empowered Strikes', summary: 'Unarmed strikes count as magical.', rulesets: ['2014'] },
    { level: 6, name: 'Empowered Strikes', summary: 'Your unarmed strikes can deal force damage.', rulesets: ['2024'] },
    { level: 7, name: 'Evasion', summary: 'No damage on a successful Dexterity save, half on a failure.' },
    { level: 7, name: 'Stillness of Mind', summary: 'End a charm or fear on yourself as an action.', rulesets: ['2014'] },
    // 2024 gives level 9 Acrobatic Movement instead of a second speed bump.
    { level: 9, name: 'Unarmored Movement (improvement)', summary: 'Run up walls and across water on your turn.', rulesets: ['2014'] },
    { level: 9, name: 'Acrobatic Movement', summary: 'Run up walls and across water on your turn, while unarmored and without a shield.', rulesets: ['2024'] },
    { level: 10, name: 'Purity of Body', summary: 'Immune to disease and poison.', rulesets: ['2014'] },
    { level: 10, name: 'Heightened Focus', summary: 'Flurry of Blows makes three strikes, Patient Defense gives temporary hit points, and Step of the Wind brings a creature with you.', rulesets: ['2024'] },
    { level: 10, name: 'Self-Restoration', summary: 'Shed charmed, frightened or poisoned at the end of each of your turns, and never tire from hunger or thirst.', rulesets: ['2024'] },
    { level: 13, name: 'Tongue of the Sun and Moon', summary: 'Understand and be understood in any language.', rulesets: ['2014'] },
    { level: 13, name: 'Deflect Energy', summary: 'Deflect Attacks works against every damage type.', rulesets: ['2024'] },
    { level: 14, name: 'Diamond Soul', summary: 'Proficiency in every saving throw, and reroll failures for ki.', rulesets: ['2014'], saves: ['str', 'dex', 'con', 'int', 'wis', 'cha'] },
    { level: 14, name: 'Disciplined Survivor', summary: 'Proficiency in every saving throw, and reroll a failure for 1 Focus Point.', rulesets: ['2024'], saves: ['str', 'dex', 'con', 'int', 'wis', 'cha'] },
    { level: 15, name: 'Timeless Body', summary: 'You stop ageing and no longer need food.', rulesets: ['2014'] },
    { level: 15, name: 'Perfect Focus', summary: 'Roll initiative with 3 or fewer Focus Points and you go back up to 4, if you do not use Uncanny Metabolism.', rulesets: ['2024'] },
    { level: 18, name: 'Empty Body', summary: 'Invisibility and resistance for ki, and Astral Projection.', rulesets: ['2014'] },
    { level: 18, name: 'Superior Defense', summary: 'Spend 3 Focus Points for a minute of resistance to everything except force damage.', rulesets: ['2024'] },
    { level: 20, name: 'Perfect Self', summary: 'Regain 4 ki when you roll initiative with none left.', rulesets: ['2014'] },
    { level: 20, name: 'Body and Mind', summary: '+4 Dexterity and Wisdom, to a maximum of 25.', rulesets: ['2024'], scoreRaise: { abilities: ['dex', 'wis'], amount: 4, max: 25 } },
  ],

  paladin: [
    { level: 1, name: 'Divine Sense', summary: 'Detect celestials, fiends and undead nearby.', rulesets: ['2014'] },
    { level: 1, name: 'Lay on Hands', summary: 'A pool of healing equal to five times your level, and it cures disease and poison.', rulesets: ['2014'] },
    { level: 1, name: 'Lay on Hands', summary: 'A pool of healing equal to five times your level, used as a bonus action. 5 points of it end the poisoned condition instead.', rulesets: ['2024'] },
    { level: 1, name: 'Spellcasting', summary: 'Half caster on Charisma, preparing from the Paladin list.', rulesets: ['2024'] },
    { level: 1, name: 'Weapon Mastery', summary: 'The mastery property of two kinds of weapon you are proficient with. Swap them on a long rest.', rulesets: ['2024'] },
    { level: 2, name: 'Fighting Style', summary: 'A combat specialisation you keep for the whole character.', tags: ['fighting-style'], grants: { kind: 'fighting-style', count: 1 } },
    { level: 2, name: 'Spellcasting', summary: 'Half caster on Charisma, preparing from the Paladin list.', rulesets: ['2014'] },
    { level: 2, name: 'Divine Smite', summary: 'Burn a spell slot on a hit for 2d8 radiant, more against undead and fiends. Nova damage on demand.', rulesets: ['2014'] },
    { level: 2, name: 'Paladin\'s Smite', summary: 'Divine Smite is always prepared, and you can cast it without a slot once per long rest.', rulesets: ['2024'], prepared: ['divine-smite'] },
    { level: 3, name: 'Divine Health', summary: 'Immune to disease.', rulesets: ['2014'] },
    { level: 3, name: 'Channel Divinity', summary: 'Your Oath\'s two Channel Divinity options, once per short rest.', rulesets: ['2014'] },
    { level: 3, name: 'Channel Divinity', summary: 'Two uses, and a third at 11. A short rest returns one, a long rest all of them.', rulesets: ['2024'] },
    { level: 3, name: 'Channel Divinity: Divine Sense', summary: 'For 10 minutes, know where every celestial, fiend and undead within 60 feet is.', rulesets: ['2024'] },
    { level: 5, name: 'Extra Attack', summary: 'Attack twice with the Attack action.', tags: ['extra-attack'] },
    { level: 5, name: 'Faithful Steed', summary: 'Find Steed is always prepared, and you can cast it without a slot once per long rest.', rulesets: ['2024'], prepared: ['find-steed'] },
    { level: 6, name: 'Aura of Protection', summary: 'You and nearby allies add your Charisma to every saving throw. Arguably the strongest defensive feature in 5e.' },
    { level: 9, name: 'Abjure Foes', summary: 'Spend a Channel Divinity to frighten up to your Charisma modifier in creatures within 60 feet. Each can only move, act or take a bonus action on its turn.', rulesets: ['2024'] },
    { level: 10, name: 'Aura of Courage', summary: 'You and nearby allies cannot be frightened.' },
    { level: 11, name: 'Improved Divine Smite', summary: '+1d8 radiant on every melee weapon hit, for free.', rulesets: ['2014'] },
    { level: 11, name: 'Radiant Strikes', summary: '+1d8 radiant on every melee weapon or unarmed hit, for free.', rulesets: ['2024'] },
    { level: 14, name: 'Cleansing Touch', summary: 'End a spell on yourself or an ally.', rulesets: ['2014'] },
    { level: 14, name: 'Restoring Touch', summary: 'Lay on Hands can also end blinded, charmed, deafened, frightened, paralyzed or stunned, for 5 points each.', rulesets: ['2024'] },
    // The Paladin's list stopped at 14 for as long as it existed, so the
    // strongest defensive aura in the game silently never grew. 2024 renames
    // this Aura Expansion.
    { level: 18, name: 'Aura Improvements', summary: 'Aura of Protection and Aura of Courage reach 30 feet instead of 10.', rulesets: ['2014'] },
    { level: 18, name: 'Aura Expansion', summary: 'Aura of Protection reaches 30 feet, and Aura of Courage with it.', rulesets: ['2024'] },
  ],

  ranger: [
    { level: 1, name: 'Favored Enemy', summary: 'Advantage on tracking one creature type, and a language. Weak, and 2024 replaced it.', rulesets: ['2014'] },
    { level: 1, name: 'Natural Explorer', summary: 'Travel benefits in one terrain type. Heavily campaign-dependent.', rulesets: ['2014'] },
    { level: 1, name: 'Favored Enemy', summary: 'Hunter\'s Mark is always prepared, with two free castings per long rest, rising to six by 17.', rulesets: ['2024'], prepared: ['hunters-mark'] },
    { level: 1, name: 'Spellcasting', summary: 'Half caster on Wisdom, preparing from the Ranger list. You can replace one spell on a long rest.', rulesets: ['2024'] },
    { level: 1, name: 'Weapon Mastery', summary: 'The mastery property of two kinds of weapon you are proficient with. Swap them on a long rest.', rulesets: ['2024'] },
    { level: 2, name: 'Fighting Style', summary: 'A combat specialisation you keep for the whole character.', tags: ['fighting-style'], grants: { kind: 'fighting-style', count: 1 } },
    { level: 2, name: 'Spellcasting', summary: 'Half caster on Wisdom, with spells known rather than prepared.', rulesets: ['2014'] },
    // 2024 folded Natural Explorer into Deft Explorer, which hands over an
    // Expertise instead of a terrain type - a much better trade.
    { level: 2, name: 'Deft Explorer', summary: 'Expertise in one skill, plus two languages.', rulesets: ['2024'], tags: ['expertise'], count: 1 },
    { level: 3, name: 'Primeval Awareness', summary: 'Spend a slot to sense whether favoured enemy types are within a mile.', rulesets: ['2014'] },
    { level: 5, name: 'Extra Attack', summary: 'Attack twice with the Attack action.', tags: ['extra-attack'] },
    { level: 6, name: 'Favored Enemy (2 types)', summary: 'A second favoured enemy type, and another language.', rulesets: ['2014'] },
    { level: 6, name: 'Natural Explorer (2 terrain types)', summary: 'A second favoured terrain.', rulesets: ['2014'] },
    { level: 6, name: 'Roving', summary: '+10 feet of speed while not in heavy armor, and a climb and swim speed equal to your speed.', rulesets: ['2024'], move: { climb: 'walk', swim: 'walk' } },
    { level: 9, name: 'Expertise', summary: 'Double proficiency on two more skills.', rulesets: ['2024'], tags: ['expertise'], count: 2 },
    { level: 8, name: 'Land\'s Stride', summary: 'Difficult terrain costs no extra movement; advantage against entangling plants.', rulesets: ['2014'] },
    { level: 10, name: 'Hide in Plain Sight', summary: 'Camouflage yourself for a large Stealth bonus while you stay still. Rarely useful.', rulesets: ['2014'] },
    { level: 10, name: 'Natural Explorer (3 terrain types)', summary: 'A third favoured terrain.', rulesets: ['2014'] },
    { level: 10, name: 'Tireless', summary: '1d8 + Wisdom temporary hit points as an action, as many times a day as your Wisdom modifier, and a short rest removes a level of exhaustion.', rulesets: ['2024'] },
    { level: 13, name: 'Relentless Hunter', summary: 'Damage cannot break your concentration on Hunter\'s Mark.', rulesets: ['2024'] },
    { level: 14, name: 'Favored Enemy (3 enemies)', summary: 'A third favoured enemy type, and another language.', rulesets: ['2014'] },
    { level: 14, name: 'Vanish', summary: 'Hide as a bonus action, and you cannot be tracked non-magically.', rulesets: ['2014'] },
    { level: 14, name: 'Nature\'s Veil', summary: 'Turn invisible as a bonus action until the end of your next turn, as many times a day as your Wisdom modifier.', rulesets: ['2024'] },
    { level: 17, name: 'Precise Hunter', summary: 'Advantage on attacks against the target of your Hunter\'s Mark.', rulesets: ['2024'] },
    { level: 18, name: 'Feral Senses', summary: 'Fight invisible creatures without disadvantage.', rulesets: ['2014'] },
    { level: 18, name: 'Feral Senses', summary: 'Blindsight out to 30 feet.', rulesets: ['2024'], sight: { blindsight: 30 } },
    { level: 20, name: 'Foe Slayer', summary: 'Add Wisdom to one attack or damage roll each turn.', rulesets: ['2014'] },
    { level: 20, name: 'Foe Slayer', summary: 'Hunter\'s Mark deals a d10 instead of a d6.', rulesets: ['2024'] },
  ],

  rogue: [
    { level: 1, name: 'Sneak Attack', summary: 'Extra damage once per turn with advantage or an adjacent ally. Scales to 10d6 and costs nothing.' },
    { level: 1, name: 'Expertise', summary: 'Double proficiency on two skills.', tags: ['expertise'], count: 2 },
    { level: 1, name: 'Thieves\' Cant', summary: 'A secret code of slang and symbols.', rulesets: ['2014'] },
    { level: 1, name: 'Thieves\' Cant', summary: 'A secret code of slang and symbols, plus one other language.', rulesets: ['2024'] },
    { level: 1, name: 'Weapon Mastery', summary: 'The mastery property of two kinds of weapon you are proficient with. Swap them on a long rest.', rulesets: ['2024'] },
    { level: 2, name: 'Cunning Action', summary: 'Dash, Disengage or Hide as a bonus action, every turn.' },
    { level: 3, name: 'Steady Aim', summary: 'Give up your movement this turn for advantage on your next attack, as a bonus action.', rulesets: ['2024'] },
    { level: 5, name: 'Uncanny Dodge', summary: 'Halve the damage of one attack you can see, as a reaction.' },
    { level: 5, name: 'Cunning Strike', summary: 'Trade a Sneak Attack die to poison the target, trip it, or move away without provoking.', rulesets: ['2024'] },
    { level: 6, name: 'Expertise', summary: 'Double proficiency on two more skills.', tags: ['expertise'], count: 2 },
    { level: 7, name: 'Evasion', summary: 'No damage on a successful Dexterity save, half on a failure.' },
    { level: 7, name: 'Reliable Talent', summary: 'Treat any d20 of 9 or lower as a 10 on a skill or tool you are proficient in.', rulesets: ['2024'], tags: ['reliable-talent'] },
    { level: 11, name: 'Reliable Talent', summary: 'Treat any d20 of 9 or lower as a 10 on a skill you are proficient in.', rulesets: ['2014'], tags: ['reliable-talent'] },
    { level: 11, name: 'Improved Cunning Strike', summary: 'Use two Cunning Strike effects on one Sneak Attack.', rulesets: ['2024'] },
    { level: 14, name: 'Blindsense', summary: 'Sense hidden and invisible creatures within 10 feet.', rulesets: ['2014'] },
    { level: 14, name: 'Devious Strikes', summary: 'Three more Cunning Strike effects: daze for 2 dice, blind for 3, knock out for 6.', rulesets: ['2024'] },
    { level: 15, name: 'Slippery Mind', summary: 'Proficiency in Wisdom saving throws.', rulesets: ['2014'], saves: ['wis'] },
    { level: 15, name: 'Slippery Mind', summary: 'Proficiency in Wisdom and Charisma saving throws.', rulesets: ['2024'], saves: ['wis', 'cha'] },
    { level: 18, name: 'Elusive', summary: 'No attack roll has advantage against you while you are not incapacitated.' },
    { level: 20, name: 'Stroke of Luck', summary: 'Turn a miss into a hit or a failed check into a 20, once per short rest.', rulesets: ['2014'] },
    { level: 20, name: 'Stroke of Luck', summary: 'Turn a failed attack, check or save into a 20, once per short rest.', rulesets: ['2024'] },
  ],

  sorcerer: [
    { level: 1, name: 'Spellcasting', summary: 'Full caster on Charisma, with very few spells known. Every pick matters.', rulesets: ['2014'] },
    { level: 1, name: 'Spellcasting', summary: 'Full caster on Charisma, preparing from the Sorcerer list. You can replace one spell each time you gain a level.', rulesets: ['2024'] },
    { level: 1, name: 'Innate Sorcery', summary: 'For a minute, +1 to your Sorcerer spell save DC and advantage on your Sorcerer spell attacks. Two uses per long rest.', rulesets: ['2024'] },
    { level: 2, name: 'Font of Magic', summary: 'Sorcery points, convertible to and from spell slots.' },
    // The app has modelled both directions of the trade since §2.2; the table
    // never named the feature that grants it. The SRD lists the two directions
    // as separate rows, and the audit's alias maps both onto this one.
    { level: 2, name: 'Flexible Casting', summary: 'Spend sorcery points to make a spell slot, or burn a slot for points.', rulesets: ['2014'] },
    { level: 2, name: 'Metamagic', summary: 'Two ways to bend your spells. This is the class.', rulesets: ['2024'], grants: { kind: 'metamagic', count: 2 } },
    { level: 3, name: 'Metamagic', summary: 'Two ways to bend your spells. This is the class.', rulesets: ['2014'], grants: { kind: 'metamagic', count: 2 } },
    { level: 5, name: 'Sorcerous Restoration', summary: 'Regain sorcery points up to half your level on a short rest, once per long rest.', rulesets: ['2024'] },
    { level: 7, name: 'Sorcery Incarnate', summary: 'Spend 2 sorcery points for another Innate Sorcery when you are out, and use two Metamagic options on a spell while it lasts.', rulesets: ['2024'] },
    { level: 10, name: 'Metamagic', summary: 'A third Metamagic option.', rulesets: ['2014'], grants: { kind: 'metamagic', count: 1 } },
    { level: 10, name: 'Metamagic', summary: 'Two more Metamagic options.', rulesets: ['2024'], grants: { kind: 'metamagic', count: 2 } },
    { level: 17, name: 'Metamagic', summary: 'A fourth Metamagic option.', rulesets: ['2014'], grants: { kind: 'metamagic', count: 1 } },
    { level: 17, name: 'Metamagic', summary: 'Two more Metamagic options.', rulesets: ['2024'], grants: { kind: 'metamagic', count: 2 } },
    { level: 20, name: 'Sorcerous Restoration', summary: 'Regain sorcery points on a short rest.', rulesets: ['2014'] },
    { level: 20, name: 'Arcane Apotheosis', summary: 'While Innate Sorcery is active, one Metamagic option each turn costs nothing.', rulesets: ['2024'] },
  ],

  warlock: [
    { level: 1, name: 'Otherworldly Patron', summary: 'Your subclass, chosen at 1st level.', rulesets: ['2014'] },
    { level: 1, name: 'Pact Magic', summary: 'A handful of slots, always at your highest level, back on a short rest.' },
    // 2024 has no Pact Boon: Blade, Chain and Tome are invocations like any other,
    // and the ladder starts a level earlier and ends at ten (§168).
    { level: 1, name: 'Eldritch Invocations', summary: 'Where the customisation lives. One to start, swappable as you level, and the pacts are on the list.', rulesets: ['2024'], grants: { kind: 'invocation', count: 1 } },
    { level: 2, name: 'Eldritch Invocations', summary: 'Where the customisation lives. Two to start, swappable as you level.', rulesets: ['2014'], grants: { kind: 'invocation', count: 2 } },
    { level: 2, name: 'Eldritch Invocations', summary: 'A second and a third invocation.', rulesets: ['2024'], grants: { kind: 'invocation', count: 2 } },
    { level: 2, name: 'Magical Cunning', summary: 'A minute-long rite returns half your Pact Magic slots, rounded up, once per long rest.', rulesets: ['2024'] },
    { level: 3, name: 'Pact Boon', summary: 'Blade, Chain, Tome or Talisman. It gates about a third of the invocations.', rulesets: ['2014'], grants: { kind: 'pact-boon', count: 1 } },
    { level: 5, name: 'Eldritch Invocations', summary: 'A third invocation.', rulesets: ['2014'], grants: { kind: 'invocation', count: 1 } },
    { level: 5, name: 'Eldritch Invocations', summary: 'A fourth and a fifth invocation.', rulesets: ['2024'], grants: { kind: 'invocation', count: 2 } },
    { level: 7, name: 'Eldritch Invocations', summary: 'A fourth invocation.', rulesets: ['2014'], grants: { kind: 'invocation', count: 1 } },
    { level: 7, name: 'Eldritch Invocations', summary: 'A sixth invocation.', rulesets: ['2024'], grants: { kind: 'invocation', count: 1 } },
    { level: 9, name: 'Eldritch Invocations', summary: 'A fifth invocation.', rulesets: ['2014'], grants: { kind: 'invocation', count: 1 } },
    { level: 9, name: 'Eldritch Invocations', summary: 'A seventh invocation.', rulesets: ['2024'], grants: { kind: 'invocation', count: 1 } },
    { level: 9, name: 'Contact Patron', summary: 'Contact Other Plane is always prepared, and once per long rest you cast it without a slot and pass its save.', rulesets: ['2024'], prepared: ['contact-other-plane'] },
    { level: 11, name: 'Mystic Arcanum (6th)', summary: 'One 6th level spell, once per long rest.' },
    { level: 12, name: 'Eldritch Invocations', summary: 'A sixth invocation.', rulesets: ['2014'], grants: { kind: 'invocation', count: 1 } },
    { level: 12, name: 'Eldritch Invocations', summary: 'An eighth invocation.', rulesets: ['2024'], grants: { kind: 'invocation', count: 1 } },
    { level: 13, name: 'Mystic Arcanum (7th)', summary: 'One 7th level spell, once per long rest.' },
    { level: 15, name: 'Eldritch Invocations', summary: 'A seventh invocation.', rulesets: ['2014'], grants: { kind: 'invocation', count: 1 } },
    { level: 15, name: 'Mystic Arcanum (8th)', summary: 'One 8th level spell, once per long rest.' },
    { level: 15, name: 'Eldritch Invocations', summary: 'A ninth invocation.', rulesets: ['2024'], grants: { kind: 'invocation', count: 1 } },
    { level: 17, name: 'Mystic Arcanum (9th)', summary: 'One 9th level spell, once per long rest.' },
    { level: 18, name: 'Eldritch Invocations', summary: 'An eighth invocation.', rulesets: ['2014'], grants: { kind: 'invocation', count: 1 } },
    { level: 18, name: 'Eldritch Invocations', summary: 'A tenth invocation.', rulesets: ['2024'], grants: { kind: 'invocation', count: 1 } },
    { level: 20, name: 'Eldritch Master', summary: 'Regain all Pact Magic slots once per long rest.' },
  ],

  wizard: [
    { level: 1, name: 'Spellcasting', summary: 'Full caster on Intelligence, preparing from a spellbook you keep adding to.' },
    { level: 1, name: 'Arcane Recovery', summary: 'Recover spell slots on a short rest, once per day.' },
    { level: 1, name: 'Ritual Adept', summary: 'Cast any ritual in your spellbook as a ritual without preparing it.', rulesets: ['2024'] },
    { level: 2, name: 'Scholar', summary: 'Double proficiency on one of Arcana, History, Investigation, Medicine, Nature or Religion.', rulesets: ['2024'], tags: ['expertise'], count: 1 },
    { level: 5, name: 'Memorize Spell', summary: 'Swap one prepared spell for another from your spellbook on a short rest.', rulesets: ['2024'] },
    { level: 18, name: 'Spell Mastery', summary: 'Cast one 1st and one 2nd level spell at will.' },
    { level: 20, name: 'Signature Spells', summary: 'Two 3rd level spells always prepared, free once per short rest.' },
  ],
};

/**
 * Features a class has reached at a given level, in the given ruleset.
 * Ability Score Improvements are excluded; the planner owns those.
 */
export function classFeaturesAt(
  classId: ClassId,
  level: number,
  ruleset: Ruleset,
): ClassFeature[] {
  return CLASS_FEATURES[classId].filter(
    (f) => f.level <= level && (f.rulesets ?? ['2014', '2024']).includes(ruleset),
  );
}

/** Everything a class gains at exactly this level - "what does 6 give me". */
export function classFeaturesAtExactly(
  classId: ClassId,
  level: number,
  ruleset: Ruleset,
): ClassFeature[] {
  return CLASS_FEATURES[classId].filter(
    (f) => f.level === level && (f.rulesets ?? ['2014', '2024']).includes(ruleset),
  );
}
