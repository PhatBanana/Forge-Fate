import type { ArmorProficiency, Build, CastingType, ClassId, Condition, Loadout, MoveGrant, Ruleset, ScoreRule, SightGrant, WeaponProficiency, WeaponStyle } from '../types';
import type { ClassOptionKind } from './classFeatures';
import type { SkillId } from './skills';
import type { Source } from './sources';
import { FEATS } from './feats';
import { visible } from '../originals';

// Same condition builders as the feat table, for the same reason: the rules
// below should read like sentences.
const cls = (...ids: ClassId[]): Condition => ({ kind: 'class', ids });
const sub = (...ids: string[]): Condition => ({ kind: 'subclass', ids });
const style = (...styles: WeaponStyle[]): Condition => ({ kind: 'weaponStyle', styles });
const load = (...loadouts: Loadout[]): Condition => ({ kind: 'loadout', loadouts });
const casting = (...types: CastingType[]): Condition => ({ kind: 'casting', types });
const lvl = (min?: number, max?: number): Condition => ({ kind: 'level', min, max });
const extraAttack = (): Condition => ({ kind: 'extraAttack' });
const concentrates = (): Condition => ({ kind: 'concentrates' });
const any = (...of: Condition[]): Condition => ({ kind: 'any', of });
const not = (of: Condition): Condition => ({ kind: 'not', of });

/** The half of an option that the two editions can print differently. */
export interface OptionText {
  summary: string;
  prereq?: {
    minLevel?: number;
    /** Invocations that need a specific Pact Boon. */
    pactBoon?: string;
    /** Another option it builds on: Devouring Blade needs Thirsting Blade. */
    option?: string;
    /** Free text shown in the UI when nothing else expresses it. */
    note?: string;
  };
  /** Baseline power, 0-10, before build-specific adjustments. */
  base: number;
  /**
   * What taking this option does to your eyes. Devil's Sight is the reason
   * magical darkness needs a second number: ordinary darkvision is explicitly
   * stopped by it, and this is not.
   */
  sight?: SightGrant;
  concentrationAdvantage?: boolean;
  /** What taking this option does to how you get about. */
  move?: MoveGrant;
}

/**
 * The choices a class feature hands you: a Fighting Style, an Eldritch
 * Invocation, a Metamagic, a Battle Master maneuver, a Pact Boon.
 *
 * Structurally these are feats without the ability increase - a baseline power
 * level plus conditional rules in the same Condition language - so they are
 * scored by the same code and explained in the same format. What differs is
 * that they are gated by a class feature rather than by an improvement slot.
 */
export interface ClassOption extends OptionText {
  id: string;
  name: string;
  kind: ClassOptionKind;
  /** Which class's feature offers it. */
  classId: ClassId;
  source: Source;
  /** Absent means both rulesets. */
  rulesets?: Ruleset[];
  /**
   * §184: where 2024 prints the same option differently. Read it through
   * `optionById` or `optionsFor`, which take the edition and hand back the row
   * as that edition has it.
   */
  in2024?: Partial<OptionText>;
  rules?: ScoreRule[];
  /** Skills it makes you proficient in outright. */
  skills?: SkillId[];
  /** One more swing with the pact weapon, on top of any it builds on. */
  bladeSwing?: boolean;
  /** §169: what a Divine or Primal Order trains you in, or teaches you. */
  armor?: ArmorProficiency[];
  weapons?: WeaponProficiency;
  cantrips?: number;
  /** Skills your Wisdom is added to, for at least +1. */
  wisdomOn?: SkillId[];
}

export const CLASS_OPTIONS: ClassOption[] = [
  // ------------------------------------------- 2024's two orders (§169)
  {
    id: 'protector', name: 'Protector', kind: 'divine-order', classId: 'cleric',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Proficiency with martial weapons and training with heavy armor.',
    armor: ['heavy'],
    weapons: { categories: ['martial'] },
    base: 5,
    rules: [
      { when: style('str-melee'), delta: 3, why: 'This build fights in melee on Strength, which is who martial weapons and heavy armor are for.' },
      { when: style('spell'), delta: -1, why: 'A Cleric who casts every turn swings no weapon, so half of this goes unused.' },
    ],
  },
  {
    id: 'thaumaturge', name: 'Thaumaturge', kind: 'divine-order', classId: 'cleric',
    source: 'PHB', rulesets: ['2024'],
    summary: 'One more Cleric cantrip, and your Wisdom on Arcana and Religion checks.',
    cantrips: 1,
    wisdomOn: ['arcana', 'religion'],
    base: 5,
    rules: [
      { when: style('spell'), delta: 2, why: 'A cantrip is something this build will use every fight.' },
    ],
  },
  {
    id: 'warden', name: 'Warden', kind: 'primal-order', classId: 'druid',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Proficiency with martial weapons and training with medium armor.',
    armor: ['medium'],
    weapons: { categories: ['martial'] },
    base: 5,
    rules: [
      { when: any(style('str-melee', 'dex-melee', 'dex-ranged')), delta: 2, why: 'Martial weapons matter to a Druid who swings or shoots one.' },
    ],
  },
  {
    id: 'magician', name: 'Magician', kind: 'primal-order', classId: 'druid',
    source: 'PHB', rulesets: ['2024'],
    summary: 'One more Druid cantrip, and your Wisdom on Arcana and Nature checks.',
    cantrips: 1,
    wisdomOn: ['arcana', 'nature'],
    base: 5,
    rules: [
      { when: style('spell'), delta: 1, why: 'A cantrip is something this build will use every fight.' },
    ],
  },
  // ------------------- picked at 7th, and by a Hunter at 3rd (§243)
  {
    id: 'divine-strike', name: 'Divine Strike', kind: 'blessed-strikes', classId: 'cleric',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Once on each of your turns, a weapon hit deals an extra 1d8 radiant or necrotic damage. 2d8 from 14th.',
    base: 5,
    rules: [
      { when: any(style('str-melee', 'dex-melee', 'dex-ranged')), delta: 3, why: 'This build hits with a weapon most turns, which is all it asks.' },
      { when: style('spell'), delta: -2, why: 'A Cleric who casts every turn hits with no weapon.' },
    ],
  },
  {
    id: 'potent-spellcasting', name: 'Potent Spellcasting', kind: 'blessed-strikes', classId: 'cleric',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Your Wisdom modifier on the damage of every Cleric cantrip. From 14th, temporary hit points with it.',
    base: 5,
    rules: [
      { when: style('spell'), delta: 3, why: 'A damaging cantrip is what this build does with a turn it saves a slot on.' },
    ],
  },
  {
    id: 'primal-strike', name: 'Primal Strike', kind: 'elemental-fury', classId: 'druid',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Once on each of your turns, a weapon or beast form hit deals an extra 1d8 cold, fire, lightning or thunder damage. 2d8 from 15th.',
    base: 5,
    rules: [
      { when: sub('moon'), delta: 3, why: 'It works on a beast form\'s attacks, which is where a Moon Druid spends the fight.' },
      { when: any(style('str-melee', 'dex-melee', 'dex-ranged')), delta: 2, why: 'This build hits with a weapon most turns, which is all it asks.' },
    ],
  },
  {
    id: 'potent-spellcasting-druid', name: 'Potent Spellcasting', kind: 'elemental-fury', classId: 'druid',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Your Wisdom modifier on the damage of every Druid cantrip. From 15th, 300 feet more range on them.',
    base: 5,
    rules: [
      { when: style('spell'), delta: 3, why: 'A damaging cantrip is what this build does with a turn it saves a slot on.' },
    ],
  },
  {
    id: 'colossus-slayer', name: 'Colossus Slayer', kind: 'hunters-prey', classId: 'ranger',
    source: 'PHB',
    summary: 'Once a turn, a weapon hit on somebody who is missing hit points deals an extra 1d8.',
    base: 7,
    rules: [{ when: extraAttack(), delta: 1, why: 'A second attack is another chance to land it each turn.' }],
  },
  {
    id: 'giant-killer', name: 'Giant Killer', kind: 'hunters-prey', classId: 'ranger',
    source: 'PHB', rulesets: ['2014'],
    summary: 'When a Large or larger creature within 5 feet attacks you, use your reaction to attack it back.',
    base: 4,
    rules: [{ when: style('str-melee', 'dex-melee'), delta: 1, why: 'It wants you within 5 feet of something big, which is where this build stands.' }],
  },
  {
    id: 'horde-breaker', name: 'Horde Breaker', kind: 'hunters-prey', classId: 'ranger',
    source: 'PHB',
    summary: 'Once on each of your turns, attack again with the same weapon at somebody else within 5 feet of the first.',
    base: 6,
    rules: [],
  },
  // ------------------------------------------------------- fighting styles
  // Under 2024 these are feats, added in Phase 1b; here they are the 2014
  // class feature. The ids match the feat records, so a character switching
  // ruleset keeps the same style.
  {
    id: 'archery', name: 'Archery', kind: 'fighting-style', classId: 'fighter',
    source: 'PHB', rulesets: ['2014'],
    summary: '+2 to attack rolls with ranged weapons.',
    base: 7,
    rules: [
      { when: style('dex-ranged'), delta: 3, why: '+2 to hit is the largest accuracy bonus in the game, and this build shoots.' },
      { when: not(style('dex-ranged')), delta: -6, why: 'Only applies to ranged weapon attacks, which this build does not make.' },
    ],
  },
  {
    id: 'defense', name: 'Defense', kind: 'fighting-style', classId: 'fighter',
    source: 'PHB', rulesets: ['2014'],
    summary: '+1 AC while wearing armor.',
    base: 6,
    rules: [
      { when: style('unarmed'), delta: -4, why: 'Unarmored builds get nothing from it.' },
    ],
  },
  {
    id: 'dueling', name: 'Dueling', kind: 'fighting-style', classId: 'fighter',
    source: 'PHB', rulesets: ['2014'],
    summary: '+2 damage with a one-handed melee weapon and no second weapon.',
    base: 6,
    rules: [
      { when: load('sword-and-board'), delta: 3, why: 'Sword and board is exactly what this is for, and +2 per hit compounds with Extra Attack.' },
      { when: any(load('two-handed', 'polearm', 'dual-wield', 'ranged')), delta: -6, why: 'Needs a single one-handed weapon, which this loadout does not use.' },
    ],
  },
  {
    id: 'great-weapon-fighting', name: 'Great Weapon Fighting', kind: 'fighting-style', classId: 'fighter',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Reroll 1s and 2s on damage with a two-handed or versatile weapon.',
    base: 4,
    rules: [
      { when: any(load('two-handed', 'polearm')), delta: 2, why: 'Applies on every swing, though it averages under +1 damage per die.' },
      { when: not(any(load('two-handed', 'polearm'))), delta: -4, why: 'Needs a two-handed weapon.' },
    ],
  },
  {
    id: 'protection', name: 'Protection', kind: 'fighting-style', classId: 'fighter',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Impose disadvantage on an attack against a nearby ally, as a reaction.',
    base: 3,
    rules: [
      { when: load('sword-and-board'), delta: 1, why: 'Requires the shield you are already carrying.' },
      { when: not(load('sword-and-board')), delta: -3, why: 'Requires a shield.' },
    ],
  },
  {
    id: 'two-weapon-fighting', name: 'Two-Weapon Fighting', kind: 'fighting-style', classId: 'fighter',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Add your ability modifier to the damage of the off-hand attack.',
    base: 5,
    rules: [
      { when: load('dual-wield'), delta: 3, why: 'Without this the off-hand swing carries no modifier at all.' },
      { when: not(load('dual-wield')), delta: -5, why: 'Only applies while fighting with two weapons.' },
    ],
  },
  {
    id: 'blind-fighting', name: 'Blind Fighting', kind: 'fighting-style', classId: 'fighter',
    source: 'TCoE', rulesets: ['2014'],
    summary: 'Blindsight to 10 feet: see anything within that range even while blinded or in darkness.',
    base: 5,
    rules: [
      { when: any(style('str-melee', 'dex-melee', 'unarmed')), delta: 1, why: 'Melee range is exactly where 10 feet of blindsight pays off.' },
    ],
  },
  {
    id: 'interception', name: 'Interception', kind: 'fighting-style', classId: 'fighter',
    source: 'TCoE', rulesets: ['2014'],
    summary: 'Reduce damage to a nearby ally by 1d10 + proficiency, as a reaction.',
    base: 5,
  },
  {
    id: 'thrown-weapon-fighting', name: 'Thrown Weapon Fighting', kind: 'fighting-style', classId: 'fighter',
    source: 'TCoE', rulesets: ['2014'],
    summary: 'Draw a thrown weapon for free and add +2 to its damage.',
    base: 4,
  },
  {
    id: 'unarmed-fighting', name: 'Unarmed Fighting', kind: 'fighting-style', classId: 'fighter',
    source: 'TCoE', rulesets: ['2014'],
    summary: 'Unarmed strikes deal d6, or d8 with both hands free, and grappled creatures take damage.',
    base: 4,
    rules: [
      { when: style('unarmed'), delta: 3, why: 'This is the only way a non-Monk gets a real unarmed damage die.' },
      { when: not(style('unarmed')), delta: -3, why: 'You are not punching things.' },
    ],
  },

  // ------------------------------------------------------------- pact boons
  {
    id: 'pact-of-the-blade', name: 'Pact of the Blade', kind: 'pact-boon', classId: 'warlock',
    source: 'PHB',
    summary: 'Conjure a melee weapon you are proficient with, and it counts as magical.',
    base: 6,
    rules: [
      { when: sub('hexblade'), delta: 3, why: 'Hex Warrior lets the blade use Charisma, which is what makes a melee Warlock work.' },
      { when: any(style('str-melee', 'dex-melee')), delta: 2, why: 'This build fights in melee, which is what the pact weapon is for.' },
      { when: style('spell'), delta: -4, why: 'A caster who never swings has no use for a conjured sword.' },
    ],
    in2024: { base: 8, summary: 'Conjure a melee weapon you are proficient with, or bond with a magic one, and attack with Charisma. It can deal necrotic, psychic or radiant damage.' },
  },
  {
    id: 'pact-of-the-chain', name: 'Pact of the Chain', kind: 'pact-boon', classId: 'warlock',
    source: 'PHB',
    summary: 'A familiar that can be an imp, pseudodragon, quasit or sprite, and can attack.',
    base: 7,
    rules: [
      { when: style('spell'), delta: 1, why: 'An invisible scout costs you nothing on a turn you are casting anyway.' },
    ],
    in2024: { summary: 'Cast Find Familiar as a Magic action without a slot, for a familiar that can be an imp, quasit, sphinx of wonder or sprite, among others, and can attack.' },
  },
  {
    id: 'pact-of-the-tome', name: 'Pact of the Tome', kind: 'pact-boon', classId: 'warlock',
    source: 'PHB',
    summary: 'Three cantrips from any class list.',
    base: 7,
    rules: [
      { when: style('spell'), delta: 1, why: 'Three extra cantrips widen a spell list that is otherwise very short.' },
    ],
    in2024: { summary: 'Three cantrips and two 1st level rituals from any class list.' },
  },
  {
    id: 'pact-of-the-talisman', name: 'Pact of the Talisman', kind: 'pact-boon', classId: 'warlock',
    source: 'TCoE',
    summary: 'An amulet that adds d4 to a failed ability check, a few times per rest.',
    base: 3,
  },

  // ------------------------------------------------------ eldritch invocations
  {
    id: 'agonizing-blast', name: 'Agonizing Blast', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Add your Charisma modifier to every Eldritch Blast beam.',
    base: 10,
    rules: [
      { when: style('spell'), delta: 3, why: 'Eldritch Blast is your at-will damage, and this roughly doubles it. Close to mandatory.' },
      { when: lvl(5), delta: 2, why: 'From 5th level the blast fires twice, so the modifier is added twice per turn.' },
      { when: any(style('str-melee', 'dex-melee')), delta: -3, why: 'A blade pact Warlock swinging a weapon does not lean on Eldritch Blast.' },
    ],
    in2024: { summary: 'Add your Charisma modifier to the damage of one Warlock cantrip you know. You can take it again for another.', prereq: { minLevel: 2 } },
  },
  {
    id: 'repelling-blast', name: 'Repelling Blast', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Push a creature 10 feet away with each Eldritch Blast beam.',
    base: 7,
    rules: [
      { when: style('spell'), delta: 2, why: 'Free forced movement every turn, which is control you would otherwise spend a spell on.' },
    ],
    in2024: { summary: 'Push a Large or smaller creature 10 feet away with one Warlock cantrip that hits it. You can take it again for another.', prereq: { minLevel: 2 } },
  },
  {
    id: 'devils-sight', name: "Devil's Sight", kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'See normally in magical and non-magical darkness out to 120 feet.',
    base: 8,
    /*
      Both halves, and they are different rules. `darkvision` is the ordinary
      kind, which the Darkness spell stops; `magical` is the part that makes
      this invocation the one build in the game that fights inside its own
      Darkness. Same range, two fields, because a reader of `senses.ts` should
      not have to know that 120 happens to serve twice.
    */
    sight: { darkvision: 120, magical: 120 },
    rules: [
      { when: casting('pact', 'full'), delta: 2, why: 'Paired with Darkness this is advantage on every attack and disadvantage on theirs.' },
    ],
    in2024: { prereq: { minLevel: 2 } },
  },
  {
    id: 'eldritch-spear', name: 'Eldritch Spear', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: "Eldritch Blast's range becomes 300 feet.",
    base: 3,
    in2024: { summary: 'One Warlock cantrip reaches 30 feet further for every Warlock level you have.', prereq: { minLevel: 2 } },
  },
  {
    id: 'armor-of-shadows', name: 'Armor of Shadows', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Cast Mage Armor on yourself at will, without a slot.',
    base: 6,
    rules: [
      { when: style('spell'), delta: 1, why: 'AC 13 + Dexterity all day on a d8 class with no armor proficiency worth using.' },
    ],
  },
  {
    id: 'mask-of-many-faces', name: 'Mask of Many Faces', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Cast Disguise Self at will.',
    base: 5,
    in2024: { prereq: { minLevel: 2 } },
  },
  {
    id: 'misty-visions', name: 'Misty Visions', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Cast Silent Image at will.',
    base: 4,
    in2024: { prereq: { minLevel: 2 } },
  },
  {
    id: 'fiendish-vigor', name: 'Fiendish Vigor', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Cast False Life on yourself at will, for a flat 1d4 + 4 temporary hit points.',
    base: 4,
    in2024: { summary: 'Cast False Life on yourself at will, for 12 temporary hit points without rolling.', base: 6, prereq: { minLevel: 2 } },
  },
  {
    id: 'beast-speech', name: 'Beast Speech', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Speak with animals at will.',
    base: 3,
  },
  {
    id: 'eyes-of-the-rune-keeper', name: 'Eyes of the Rune Keeper', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Read any writing.',
    base: 3,
  },
  {
    id: 'gaze-of-two-minds', name: 'Gaze of Two Minds', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: "Perceive through a willing creature's senses.",
    base: 3,
    in2024: { summary: "Perceive through a willing creature's senses, and cast from its space while it is within 60 feet.", base: 5, prereq: { minLevel: 5 } },
  },
  {
    id: 'thief-of-five-fates', name: 'Thief of Five Fates', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Cast Bane once per long rest with a spell slot.',
    base: 1,
  },
  {
    id: 'book-of-ancient-secrets', name: 'Book of Ancient Secrets', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Two 1st level rituals, and you can add more rituals you find.',
    base: 7,
    prereq: { pactBoon: 'pact-of-the-tome' },
    rules: [
      { when: casting('pact'), delta: 1, why: 'Free ritual casting on a class with almost no slots is real utility.' },
    ],
  },
  {
    id: 'improved-pact-weapon', name: 'Improved Pact Weapon', kind: 'invocation', classId: 'warlock',
    source: 'TCoE',
    summary: 'Your pact weapon is +1, can be a ranged weapon, and counts as a spellcasting focus.',
    base: 6,
    prereq: { pactBoon: 'pact-of-the-blade' },
    rules: [
      { when: any(style('str-melee', 'dex-melee')), delta: 2, why: 'A free +1 weapon on the build that actually swings it.' },
    ],
  },
  {
    id: 'thirsting-blade', name: 'Thirsting Blade', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Attack twice with your pact weapon.',
    base: 8,
    prereq: { minLevel: 5, pactBoon: 'pact-of-the-blade' },
    rules: [
      { when: any(style('str-melee', 'dex-melee')), delta: 3, why: 'This is the Warlock\'s only Extra Attack, and a melee build is dead without it.' },
      { when: style('spell'), delta: -6, why: 'You are not making weapon attacks.' },
    ],
    bladeSwing: true,
  },
  {
    id: 'lifedrinker', name: 'Lifedrinker', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Your pact weapon deals extra necrotic damage equal to your Charisma modifier.',
    base: 7,
    prereq: { minLevel: 12, pactBoon: 'pact-of-the-blade' },
    rules: [
      { when: any(style('str-melee', 'dex-melee')), delta: 2, why: 'Charisma to damage on every swing, and you have two swings by now.' },
    ],
    in2024: { summary: 'Once per turn your pact weapon deals an extra 1d6 necrotic, psychic or radiant damage, and you can spend a Hit Die to heal.', prereq: { minLevel: 9, pactBoon: 'pact-of-the-blade' } },
  },
  {
    id: 'voice-of-the-chain-master', name: 'Voice of the Chain Master', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'See and speak through your familiar at any distance.',
    base: 6,
    prereq: { pactBoon: 'pact-of-the-chain' },
  },
  {
    id: 'investment-of-the-chain-master', name: 'Investment of the Chain Master', kind: 'invocation', classId: 'warlock',
    source: 'TCoE',
    summary: 'Your familiar gains flight or a swim speed, attacks as a bonus action, and its saves scale with you.',
    base: 8,
    prereq: { pactBoon: 'pact-of-the-chain' },
    in2024: { summary: 'Your familiar gains a fly or swim speed of 40 feet, attacks as a bonus action, and uses your spell save DC.', prereq: { minLevel: 5, pactBoon: 'pact-of-the-chain' } },
  },
  {
    id: 'aspect-of-the-moon', name: 'Aspect of the Moon', kind: 'invocation', classId: 'warlock',
    source: 'XGtE',
    summary: 'You no longer need sleep and cannot be forced to.',
    base: 4,
    prereq: { pactBoon: 'pact-of-the-tome' },
  },
  {
    id: 'ascendant-step', name: 'Ascendant Step', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Cast Levitate on yourself at will.',
    base: 5,
    prereq: { minLevel: 9 },
    in2024: { prereq: { minLevel: 5 } },
  },
  {
    id: 'one-with-shadows', name: 'One with Shadows', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Become invisible in dim light or darkness while you stay still.',
    base: 3,
    prereq: { minLevel: 5 },
    in2024: { summary: 'Cast Invisibility on yourself without a slot while in dim light or darkness.', base: 6 },
  },
  {
    id: 'mire-the-mind', name: 'Mire the Mind', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Cast Slow once per long rest with a spell slot.',
    base: 4,
    prereq: { minLevel: 5 },
  },
  {
    id: 'sign-of-ill-omen', name: 'Sign of Ill Omen', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Cast Bestow Curse once per long rest with a spell slot.',
    base: 4,
    prereq: { minLevel: 5 },
  },
  {
    id: 'dreadful-word', name: 'Dreadful Word', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Cast Confusion once per long rest with a spell slot.',
    base: 4,
    prereq: { minLevel: 7 },
  },
  {
    id: 'sculptor-of-flesh', name: 'Sculptor of Flesh', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Cast Polymorph once per long rest with a spell slot.',
    base: 7,
    prereq: { minLevel: 7 },
    rules: [
      { when: concentrates(), delta: 1, why: 'Polymorph is one of the strongest concentration spells in the game, and this is a free casting.' },
    ],
  },
  {
    id: 'whispers-of-the-grave', name: 'Whispers of the Grave', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Cast Speak with Dead at will.',
    base: 4,
    prereq: { minLevel: 9 },
    in2024: { prereq: { minLevel: 7 } },
  },
  {
    id: 'visions-of-distant-realms', name: 'Visions of Distant Realms', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Cast Arcane Eye at will.',
    base: 6,
    prereq: { minLevel: 15 },
    in2024: { prereq: { minLevel: 9 } },
  },
  {
    id: 'witch-sight', name: 'Witch Sight', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'See the true form of any shapechanger or illusion-disguised creature within 30 feet.',
    base: 4,
    prereq: { minLevel: 15 },
    in2024: { summary: 'Truesight out to 30 feet.', base: 7, sight: { blindsight: 30 } },
  },
  {
    id: 'master-of-myriad-forms', name: 'Master of Myriad Forms', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Cast Alter Self at will.',
    base: 5,
    prereq: { minLevel: 15 },
    in2024: { prereq: { minLevel: 5 } },
  },
  {
    id: 'eldritch-mind', name: 'Eldritch Mind', kind: 'invocation', classId: 'warlock',
    source: 'TCoE',
    summary: 'Advantage on Constitution saves to maintain concentration.',
    concentrationAdvantage: true,
    base: 7,
    rules: [
      { when: concentrates(), delta: 2, why: 'Your best spells are concentration, and this protects every one of them for free.' },
    ],
  },
  {
    id: 'grasp-of-hadar', name: 'Grasp of Hadar', kind: 'invocation', classId: 'warlock',
    source: 'XGtE',
    summary: 'Pull a creature 10 feet toward you once per turn with Eldritch Blast.',
    base: 5,
    rules: [
      { when: style('spell'), delta: 1, why: 'Dragging an enemy into your melee friends is control on a cantrip.' },
    ],
  },
  {
    id: 'lance-of-lethargy', name: 'Lance of Lethargy', kind: 'invocation', classId: 'warlock',
    source: 'XGtE',
    summary: "Reduce a creature's speed by 10 feet once per turn with Eldritch Blast.",
    base: 4,
  },
  {
    id: 'maddening-hex', name: 'Maddening Hex', kind: 'invocation', classId: 'warlock',
    source: 'XGtE',
    summary: 'Bonus-action psychic damage to everything near your hexed target.',
    base: 4,
    prereq: { minLevel: 5 },
  },
  {
    id: 'relentless-hex', name: 'Relentless Hex', kind: 'invocation', classId: 'warlock',
    source: 'XGtE',
    summary: 'Teleport 30 feet to a spot near your hexed target as a bonus action.',
    base: 5,
    prereq: { minLevel: 7 },
    rules: [
      { when: any(style('str-melee', 'dex-melee')), delta: 2, why: 'Free repositioning onto your target every turn on a melee build.' },
    ],
  },
  {
    id: 'tomb-of-levistus', name: 'Tomb of Levistus', kind: 'invocation', classId: 'warlock',
    source: 'XGtE',
    summary: 'As a reaction, encase yourself in ice for temporary hit points and resistance.',
    base: 6,
    rules: [
      { when: casting('pact'), delta: 1, why: 'A short-rest class can afford to spend the slot, and it can save your life.' },
    ],
  },
  {
    id: 'otherworldly-leap', name: 'Otherworldly Leap', kind: 'invocation', classId: 'warlock',
    source: 'PHB',
    summary: 'Cast Jump on yourself at will.',
    base: 3,
    prereq: { minLevel: 9 },
    in2024: { prereq: { minLevel: 2 } },
  },

  // The SRD 5.1 invocations that SRD 5.2 dropped, §184.
  {
    id: 'beguiling-influence', name: 'Beguiling Influence', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Proficiency in Deception and Persuasion.',
    skills: ['deception', 'persuasion'],
    base: 5,
  },
  {
    id: 'eldritch-sight', name: 'Eldritch Sight', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Cast Detect Magic at will.',
    base: 5,
  },
  {
    id: 'bewitching-whispers', name: 'Bewitching Whispers', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Cast Compulsion once per long rest with a spell slot.',
    base: 2,
    prereq: { minLevel: 7 },
  },
  {
    id: 'minions-of-chaos', name: 'Minions of Chaos', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Cast Conjure Elemental once per long rest with a spell slot.',
    base: 4,
    prereq: { minLevel: 9 },
  },
  {
    id: 'chains-of-carceri', name: 'Chains of Carceri', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2014'],
    summary: 'Cast Hold Monster at will on a celestial, fiend or elemental, once each per long rest.',
    base: 5,
    prereq: { minLevel: 15, pactBoon: 'pact-of-the-chain' },
  },

  // SRD 5.2's own, §184.
  {
    id: 'eldritch-smite', name: 'Eldritch Smite', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Once per turn, spend a pact slot on a pact weapon hit for 1d8 force damage plus 1d8 per slot level, and knock a Huge or smaller target prone.',
    base: 7,
    prereq: { minLevel: 5, pactBoon: 'pact-of-the-blade' },
    rules: [
      { when: any(style('str-melee', 'dex-melee')), delta: 2, why: 'Your slots come back on a short rest, and this turns one into damage on a hit you already landed.' },
    ],
  },
  {
    id: 'devouring-blade', name: 'Devouring Blade', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Thirsting Blade gives two extra attacks rather than one.',
    bladeSwing: true,
    base: 8,
    prereq: { minLevel: 12, option: 'thirsting-blade' },
    rules: [
      { when: any(style('str-melee', 'dex-melee')), delta: 3, why: 'A third swing every turn, which only a Fighter otherwise gets.' },
    ],
  },
  {
    id: 'gift-of-the-depths', name: 'Gift of the Depths', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Breathe underwater, swim at your walking speed, and cast Water Breathing once per long rest without a slot.',
    move: { swim: 'walk' },
    base: 3,
    prereq: { minLevel: 5 },
  },
  {
    id: 'gift-of-the-protectors', name: 'Gift of the Protectors', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2024'],
    summary: 'Creatures named in your Book of Shadows drop to 1 hit point rather than 0, one of them per long rest.',
    base: 7,
    prereq: { minLevel: 9, pactBoon: 'pact-of-the-tome' },
  },
  {
    id: 'lessons-of-the-first-ones', name: 'Lessons of the First Ones', kind: 'invocation', classId: 'warlock',
    source: 'PHB', rulesets: ['2024'],
    summary: 'One Origin feat of your choice. You can take it again for another.',
    base: 6,
    prereq: { minLevel: 2 },
  },

  // -------------------------------------------------------------- metamagic
  {
    id: 'quickened-spell', name: 'Quickened Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'PHB',
    summary: 'Cast a 1-action spell as a bonus action for 2 sorcery points.',
    base: 9,
    rules: [
      { when: style('spell'), delta: 2, why: 'A spell plus a cantrip in one turn is the Sorcerer\'s whole damage ceiling.' },
    ],
  },
  {
    id: 'twinned-spell', name: 'Twinned Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'PHB',
    summary: 'Target a second creature with a single-target spell, for points equal to its level.',
    base: 8,
    rules: [
      { when: concentrates(), delta: 2, why: 'Two Haste or two Polymorph on one concentration is enormous value.' },
    ],
  },
  {
    id: 'subtle-spell', name: 'Subtle Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'PHB',
    summary: 'Cast without verbal or somatic components for 1 sorcery point.',
    base: 7,
    rules: [
      { when: cls('sorcerer'), delta: 1, why: 'Cast while grappled, silenced, restrained or bound - and nobody can counterspell what they cannot see.' },
    ],
  },
  {
    id: 'heightened-spell', name: 'Heightened Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'PHB',
    summary: 'One target has disadvantage on its first save against the spell, for 3 sorcery points.',
    base: 6,
  },
  {
    id: 'careful-spell', name: 'Careful Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'PHB',
    summary: 'Chosen creatures automatically succeed on the save, for 1 sorcery point.',
    base: 5,
  },
  {
    id: 'distant-spell', name: 'Distant Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'PHB',
    summary: 'Double a spell\'s range, or give a touch spell 30 feet, for 1 sorcery point.',
    base: 4,
  },
  {
    id: 'empowered-spell', name: 'Empowered Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'PHB',
    summary: 'Reroll damage dice up to your Charisma modifier, for 1 sorcery point.',
    base: 5,
  },
  {
    id: 'extended-spell', name: 'Extended Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'PHB',
    summary: 'Double a spell\'s duration, to a maximum of 24 hours, for 1 sorcery point.',
    base: 2,
  },
  {
    id: 'seeking-spell', name: 'Seeking Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'TCoE',
    summary: 'Reroll a missed spell attack, for 2 sorcery points.',
    base: 4,
  },
  {
    id: 'transmuted-spell', name: 'Transmuted Spell', kind: 'metamagic', classId: 'sorcerer',
    source: 'TCoE',
    summary: 'Change a spell\'s damage type, for 1 sorcery point.',
    base: 4,
  },

  // -------------------------------------------------- battle master maneuvers
  {
    id: 'precision-attack', name: 'Precision Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Add the superiority die to an attack roll, after seeing it but before the result.',
    base: 9,
    rules: [
      { when: extraAttack(), delta: 1, why: 'Turning a miss into a hit is worth more the more attacks you make.' },
    ],
  },
  {
    id: 'trip-attack', name: 'Trip Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Knock a creature prone on a failed Strength save, giving everyone advantage on it.',
    base: 9,
    rules: [
      { when: extraAttack(), delta: 1, why: 'Trip with the first attack and swing at advantage with the rest.' },
    ],
  },
  {
    id: 'riposte', name: 'Riposte', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Attack as a reaction when a creature misses you in melee.',
    base: 8,
    rules: [
      { when: any(style('str-melee', 'dex-melee')), delta: 2, why: 'An extra attack every round the enemy misses, which is most rounds.' },
      { when: style('dex-ranged'), delta: -4, why: 'Requires a melee weapon.' },
    ],
  },
  {
    id: 'menacing-attack', name: 'Menacing Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Frighten a creature on a failed Wisdom save.',
    base: 6,
  },
  {
    id: 'disarming-attack', name: 'Disarming Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Knock a weapon out of a creature\'s hand on a failed Strength save.',
    base: 5,
  },
  {
    id: 'goading-attack', name: 'Goading Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Disadvantage on the target\'s attacks against anyone but you.',
    base: 6,
  },
  {
    id: 'pushing-attack', name: 'Pushing Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Push a Large or smaller creature 15 feet away.',
    base: 5,
  },
  {
    id: 'maneuvering-attack', name: 'Maneuvering Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'An ally moves half their speed without provoking an opportunity attack.',
    base: 6,
  },
  {
    id: 'feinting-attack', name: 'Feinting Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Bonus action for advantage on your next attack against that creature.',
    base: 6,
  },
  {
    id: 'commanders-strike', name: "Commander's Strike", kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Give up an attack so an ally can make one as their reaction.',
    base: 5,
    rules: [
      { when: extraAttack(), delta: -1, why: 'You trade one of your own attacks for it, which costs more the better your attacks are.' },
    ],
  },
  {
    id: 'parry', name: 'Parry', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Reduce melee damage to yourself by the die plus your Dexterity modifier.',
    base: 5,
  },
  {
    id: 'evasive-footwork', name: 'Evasive Footwork', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Add the die to your AC while you move.',
    base: 4,
  },
  {
    id: 'lunging-attack', name: 'Lunging Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Five extra feet of reach on one melee attack.',
    base: 4,
  },
  {
    id: 'sweeping-attack', name: 'Sweeping Attack', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Deal the die in damage to a second creature next to the first.',
    base: 5,
  },
  {
    id: 'rally', name: 'Rally', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'Give an ally temporary hit points equal to the die plus your Charisma modifier.',
    base: 4,
  },
  {
    id: 'distracting-strike', name: 'Distracting Strike', kind: 'maneuver', classId: 'fighter',
    source: 'PHB',
    summary: 'The next attack against that creature by anyone else has advantage.',
    base: 6,
  },
  {
    id: 'ambush', name: 'Ambush', kind: 'maneuver', classId: 'fighter',
    source: 'TCoE',
    summary: 'Add the die to a Stealth check or to initiative.',
    base: 4,
  },
  {
    id: 'bait-and-switch', name: 'Bait and Switch', kind: 'maneuver', classId: 'fighter',
    source: 'TCoE',
    summary: 'Swap places with an ally and give one of you the die as an AC bonus.',
    base: 5,
  },
];

/** A row as one edition prints it. */
const printedIn = (option: ClassOption, ruleset: Ruleset): ClassOption =>
  ruleset === '2024' && option.in2024 ? { ...option, ...option.in2024 } : option;

const byIdIn = (ruleset: Ruleset): Record<string, ClassOption> =>
  Object.fromEntries(
    // §221: the styles last, so a 2024 character holding one is told about the
    // 2024 one. They were found as the 2014 row, and called illegal.
    [...CLASS_OPTIONS.map((o) => printedIn(o, ruleset)), ...(ruleset === '2024' ? fightingStyleFeats() : [])].map((o) => [o.id, o]),
  );

const BY_ID: Record<Ruleset, Record<string, ClassOption>> = {
  '2014': byIdIn('2014'),
  '2024': byIdIn('2024'),
};

/**
 * The 2024 fighting styles, which live in `feats.ts` and are picked here.
 *
 * ## The bug this fixes
 *
 * 2024 turned fighting styles into feats, so every row above is tagged
 * `['2014']` and `optionsFor('fighting-style', '2024')` returned nothing. The
 * class feature that grants the slot did not move, though - a 2024 Fighter,
 * Paladin, Ranger and Marshal all still have one - so the Builder showed
 * **"0 of 1 chosen · 1 to choose" above an empty list**, on four classes,
 * under the edition this app treats as current.
 *
 * The other half was worse and quieter: because the styles are feats, they
 * were being offered as *ability score improvement* picks. A 2024 Fighter
 * could spend an improvement on Archery, which the class hands over for free.
 * `allowedInSlot` in `recommend.ts` now refuses them; this is where they went
 * instead.
 *
 * ## Why a projection rather than ten more rows
 *
 * The comment above already promised the ids match - *"so a character
 * switching ruleset keeps the same style"* - and duplicating ten rows would
 * make that promise something two files have to keep agreeing about. The feat
 * records are the source; this reshapes them.
 *
 * `Feat` and `ClassOption` differ in exactly two fields that matter here, and
 * both are constants for this kind: `kind` is `'fighting-style'` and `classId`
 * is whichever class granted the slot - which no consumer of a fighting style
 * reads, since the slot is what gates it. Everything the scorer touches -
 * `base`, `rules`, `prereq`, `summary` - is shared shape already.
 */
function fightingStyleFeats(): ClassOption[] {
  return FEATS.filter(
    (feat) => feat.category === 'fighting-style' && (feat.rulesets ?? ['2014']).includes('2024'),
  ).map((feat) => ({
    id: feat.id,
    name: feat.name,
    kind: 'fighting-style' as const,
    // The slot decides who may take it, not this. Named for the class that
    // printed the list, the way the 2014 rows are.
    classId: 'fighter' as const,
    source: feat.source,
    rulesets: ['2024'] as Ruleset[],
    summary: feat.summary,
    // No `prereq`: the feats' is "a class feature that grants a Fighting
    // Style", and only that feature opens this list. Copied over, it blocked
    // every one of them (§221).
    base: feat.base,
    rules: feat.rules,
  }));
}

/**
 * Which list an option is on. SRD 5.2 has no Pact Boon: it prints Pact of the
 * Blade, Chain and Tome among the Eldritch Invocations, so in 2024 a pact takes
 * an invocation slot (§168). The rows stay one each, because the pact is the
 * same choice in both editions and only its price moved.
 */
export function kindIn(option: ClassOption, ruleset: Ruleset): ClassOptionKind {
  return ruleset === '2024' && option.kind === 'pact-boon' ? 'invocation' : option.kind;
}

export function optionsFor(kind: ClassOptionKind, ruleset: Ruleset): ClassOption[] {
  return visible(
    Object.values(BY_ID[ruleset]).filter(
      (o) => kindIn(o, ruleset) === kind && (o.rulesets ?? ['2014', '2024']).includes(ruleset),
    ),
  );
}

/**
 * One option as an edition prints it. An option the edition does not have is
 * still found, so a sheet can name what it is dropping.
 */
export function optionById(id: string, ruleset: Ruleset): ClassOption | undefined {
  return BY_ID[ruleset][id];
}

/** What this character took that this edition has: the only ones that act. */
export function optionsHeld({ ruleset, classOptionIds }: Pick<Build, 'ruleset' | 'classOptionIds'>): ClassOption[] {
  return (classOptionIds ?? []).flatMap((id) => {
    const option = optionById(id, ruleset);
    return option && (option.rulesets ?? ['2014', '2024']).includes(ruleset) ? [option] : [];
  });
}
