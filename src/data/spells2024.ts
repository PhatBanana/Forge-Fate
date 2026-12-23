import type { ClassId, Ruleset } from '../types';
import { SPELLS } from './spells';
import type { Spell } from './spells';
import { FACTS_2024 } from './spells2024Facts';

/**
 * The 2024 spell list, §165.
 *
 * The app had one spell table and it was the 2014 one, whichever edition a
 * character was built under. Much of the list survives that - Fireball is
 * Fireball - and the rest does not: Cure Wounds heals twice as much, Conjure
 * Animals summons no animals, Counterspell is a saving throw, Spiritual Weapon
 * costs concentration.
 *
 * So the 2024 table is the 2014 one with three things laid over it, rather than
 * a second copy of 344 entries of which most would read the same:
 *
 * 1. `FACTS_2024` - the structural facts that moved: school, class list,
 *    casting time, range, duration, concentration, components. Generated from
 *    the SRD 5.2 fixture and audited against it.
 * 2. `REWRITTEN` - the spells whose *effect* changed, where the 2014 summary or
 *    verdict would now be false. Written by hand from the SRD 5.2 text.
 * 3. `ADDED` - spells SRD 5.2 has and this app did not.
 *
 * Eighteen spells the app carries are not in SRD 5.2 - Toll the Dead, Absorb
 * Elements, some of the smites. No licensed source states what 2024 did to
 * them, so they keep their 2014 entries.
 */

const REWRITTEN: Record<string, Partial<Spell>> = {
  // --------------------------------------------------------------- cantrips
  'vicious-mockery': {
    damage: { dice: '1d6', type: 'psychic', scaling: 'cantrip', save: 'wis', halfOnSave: false },
  },
  'chill-touch': {
    summary: 'A melee spell attack for necrotic damage; the target cannot regain hit points until the end of your next turn.',
    damage: { dice: '1d10', type: 'necrotic', scaling: 'cantrip' },
    note: 'A d10 cantrip that shuts off healing, but it is touch range now. It belongs to a caster who was going to be in melee anyway.',
    base: 5,
  },
  'poison-spray': {
    summary: 'A ranged spell attack for poison damage.',
    damage: { dice: '1d12', type: 'poison', scaling: 'cantrip' },
    note: 'The biggest cantrip die there is, at a usable range, and the most-resisted damage type in the game.',
    base: 5,
  },
  'true-strike': {
    summary: 'One weapon attack using your spellcasting ability to hit and for damage, dealing radiant if you like. Extra radiant damage from 5th level.',
    note: 'A real attack rather than a wasted turn. It lets a caster swing a weapon with the ability they already raised.',
    base: 6,
  },
  shillelagh: {
    summary: 'Your club or quarterstaff deals a d8 and uses your spellcasting ability instead of Strength. The die grows at 5th, 11th and 17th level.',
    note: 'What lets a Druid ignore Strength and still swing a stick, and the die now keeps up as you level.',
  },
  guidance: {
    summary: 'An ally adds 1d4 to every ability check with one skill you choose, while you concentrate.',
    note: 'You name the skill when you cast it, so it helps the check you saw coming. Still the most-used cantrip out of combat.',
  },
  resistance: {
    summary: 'An ally takes 1d4 less damage of one type you choose, once per turn, while you concentrate.',
  },
  'acid-splash': {
    summary: 'A Dexterity save or take acid damage, for everything in a 5-foot-radius sphere.',
  },
  'produce-flame': {
    summary: 'A flame in your hand for light, lit as a bonus action. A Magic action throws it as a ranged spell attack, out to 60 feet.',
    damage: { dice: '1d8', type: 'fire', scaling: 'cantrip', lands: 'later' },
  },
  'shocking-grasp': {
    summary: 'A melee spell attack for lightning damage; the target cannot make opportunity attacks until its next turn.',
  },
  'spare-the-dying': {
    summary: 'Stabilise a creature at 0 hit points, from 15 feet away and further as you level.',
  },

  // --------------------------------------------------------------- 1st level
  'healing-word': {
    summary: 'Heal 2d4 + your ability modifier at 60 feet, as a bonus action.',
    healing: { dice: '2d4', perSlot: '2d4', addsModifier: true, bonusAction: true },
    note: 'The heal that matters. It picks an ally off the floor from across the room without costing your action.',
  },
  'cure-wounds': {
    summary: 'Heal 2d8 + your ability modifier by touch.',
    healing: { dice: '2d8', perSlot: '2d8', addsModifier: true },
    note: 'Twice the healing it used to be, which finally makes it worth an action. It still needs you adjacent.',
    base: 7,
  },
  sleep: {
    summary: 'A 5-foot-radius sphere: a Wisdom save or be incapacitated, then a second failed save and they fall unconscious. Damage wakes them.',
    note: 'Two saves and your concentration, but no hit point limit, so it no longer stops mattering as enemies grow.',
    base: 6,
  },
  'animal-friendship': {
    summary: 'A Wisdom save or one beast is charmed for a day, or until you or an ally hurts it.',
  },
  'color-spray': {
    summary: 'Everyone in a 15-foot cone makes a Constitution save or is blinded until the end of your next turn.',
    note: 'Blinded hands your whole side advantage, for one round. It is a setup spell, and it wants allies who act right after you.',
  },
  'false-life': {
    summary: '2d4+4 temporary hit points, and 5 more per slot level above 1st.',
  },
  'inflict-wounds': {
    summary: 'A touched creature takes 2d10 necrotic, half on a Constitution save, and 1d10 more per slot level above 1st.',
    damage: { dice: '2d10', type: 'necrotic', scaling: 'slot', perSlot: '1d10', save: 'con', halfOnSave: true },
    note: 'It always does something, where the attack roll it used to be could waste the slot. Constitution is a poor save to aim at.',
  },
  'ray-of-sickness': {
    summary: 'A ranged spell attack for 2d8 poison, and the target is poisoned until the end of your next turn.',
    note: 'The poisoned condition comes with the hit, no save. Poison is still the most commonly resisted damage type.',
    base: 5,
  },
  'searing-smite': {
    summary: 'Cast as you hit: an extra 1d6 fire, then 1d6 more each turn until the target passes a Constitution save.',
    note: 'No concentration, so the burn runs alongside whatever else you are holding.',
    base: 6,
  },
  'ensnaring-strike': {
    summary: 'Cast as you hit: a Strength save or the target is restrained, taking 1d6 piercing a turn, until it breaks free.',
  },
  jump: {
    summary: 'Once on each of its turns, the target can jump up to 30 feet for 10 feet of movement.',
  },
  'tashas-hideous-laughter': {
    note: 'Incapacitated is one of the harshest conditions in the game, and this puts it on one creature for a 1st-level slot, whatever its Intelligence.',
  },

  // --------------------------------------------------------------- 2nd level
  barkskin: {
    summary: "The target's AC is 17 if it would otherwise be lower.",
    note: 'A bonus action, an hour and no concentration, which is a different spell from the one people learned to skip. It suits a Wild Shape.',
    base: 5,
  },
  darkvision: {
    summary: 'The target sees in darkness out to 150 feet for eight hours.',
  },
  'arcane-lock': {
    summary: 'A door or container locks so that no nonmagical means can open it, except for you and whoever you name.',
  },
  'enhance-ability': {
    summary: "Advantage on one ability's checks for an hour. Constitution is not on the list.",
  },
  enthrall: {
    summary: 'A Wisdom save or creatures take -10 to Perception checks and passive Perception.',
  },
  'find-steed': {
    summary: 'Summons a steed with its own stat block, which grows with the slot and can fly from a 4th-level one.',
    note: 'A Paladin signature. It is an ally with hit points and an attack of its own, and being mounted keeps a heavy-armor character mobile.',
  },
  'flame-blade': {
    summary: 'A scimitar of fire you attack with for 3d6 plus your casting modifier, 1d6 more per slot level above 2nd.',
    damage: { dice: '3d6', type: 'fire', scaling: 'slot', perSlot: '1d6', addsModifier: true, lands: 'later' },
  },
  'lesser-restoration': {
    summary: 'End the blinded, deafened, paralysed or poisoned condition, as a bonus action.',
  },
  'magic-weapon': {
    note: 'An hour, as a bonus action, with no concentration. Worth a slot for as long as the party has fewer magic weapons than martials.',
    base: 6,
  },
  moonbeam: {
    summary: 'A 5-foot-radius beam: Constitution save for half radiant damage when it appears, moves over them, or they end a turn in it.',
    damage: { dice: '2d10', type: 'radiant', scaling: 'slot', perSlot: '1d10', save: 'con', halfOnSave: true },
  },
  'phantasmal-force': {
    summary: 'An Intelligence save or a creature believes in an illusion that can deal it 2d8 psychic on each of your turns.',
    damage: { dice: '2d8', type: 'psychic', scaling: 'none', save: 'int', halfOnSave: false, lands: 'later' },
    note: 'One save at the start, and after that the target has to spend its action to doubt it. What it is worth depends on how your DM adjudicates the illusion.',
  },
  'prayer-of-healing': {
    summary: 'Up to five creatures get the benefits of a short rest and 2d8 hit points, and 1d8 more per slot level.',
    healing: { dice: '2d8', perSlot: '1d8', targets: 5 },
    note: 'A short rest in ten minutes, once per creature per long rest. That is what the slot buys; the healing is a bonus.',
    base: 7,
  },
  'protection-from-poison': {
    summary: 'Ends the poisoned condition and grants advantage on saves against it, plus resistance to poison damage, for an hour.',
  },
  'ray-of-enfeeblement': {
    summary: 'A Constitution save or the target has disadvantage on Strength rolls and deals 1d8 less damage, saving again each turn.',
    note: 'It does a little even on a success - disadvantage on one attack - but it costs concentration for a modest effect.',
  },
  'spiritual-weapon': {
    summary: 'A floating weapon that attacks as a bonus action each turn. It takes concentration.',
    note: 'Still bonus-action damage every round, but it now competes with Spirit Guardians and Bless for your concentration, and usually loses.',
    base: 6,
  },

  // --------------------------------------------------------------- 3rd level
  counterspell: {
    summary: 'A creature casting a spell makes a Constitution save, or the spell fails. Its slot is not spent.',
    note: 'It costs them the action rather than the slot, and the casters worth stopping are often good at Constitution. Still the only reaction that does this.',
    base: 8,
  },
  'conjure-animals': {
    summary: 'A pack of spectral animals you move 30 feet a turn: a Dexterity save or 3d10 slashing to creatures within 10 feet of it.',
    damage: { dice: '3d10', type: 'slashing', scaling: 'slot', perSlot: '1d10', save: 'dex', halfOnSave: false, targets: 2, lands: 'later' },
    note: 'One moving hazard instead of eight extra turns. It takes no action after the first, so everything you cast next is on top of it.',
  },
  daylight: {
    summary: 'A 60-foot sphere of sunlight, which dispels weaker magical darkness.',
    note: 'It really is sunlight, so it hurts what sunlight hurts.',
  },
  'leomunds-tiny-hut': {
    summary: 'A 10-foot dome creatures outside cannot enter and spells of 3rd level or lower cannot cross, for eight hours.',
  },
  'major-image': {
    summary: 'A 20-foot illusion with sound, smell and temperature, which lasts until dispelled from a 4th-level slot.',
  },
  'mass-healing-word': {
    summary: 'Up to six creatures regain 2d4 + your casting modifier, as a bonus action.',
    healing: { dice: '2d4', perSlot: '1d4', addsModifier: true, targets: 6, bonusAction: true },
  },
  'wind-wall': {
    summary: 'A wall of wind dealing 4d8 bludgeoning and stopping arrows and gases outright.',
    damage: { dice: '4d8', type: 'bludgeoning', scaling: 'none', save: 'str', halfOnSave: true, targets: 2 },
  },

  // --------------------------------------------------------------- 4th level
  blight: {
    summary: '8d8 necrotic on a failed Constitution save, half on a success. Plant creatures fail automatically.',
  },
  'conjure-minor-elementals': {
    summary: 'Spirits in a 15-foot emanation: every attack you land inside it deals 2d8 extra, and the ground slows your enemies.',
    note: 'It pays per hit rather than per turn, so it belongs to whoever attacks most. 1d8 more per slot level makes a high slot worth it.',
    base: 8,
  },
  'conjure-woodland-beings': {
    summary: 'Spirits in a 10-foot emanation: a Wisdom save for half of 5d8 force, and you can Disengage as a bonus action.',
    damage: { dice: '5d8', type: 'force', scaling: 'slot', perSlot: '1d8', save: 'wis', halfOnSave: true, targets: 2, lands: 'later' },
    note: 'Damage to everything you walk past, every round, and nothing gets a free swing as you leave.',
    base: 8,
  },
  'evards-black-tentacles': {
    summary: 'A 20-foot square of difficult terrain; a Strength save or take 3d6 bludgeoning and be restrained.',
    damage: { dice: '3d6', type: 'bludgeoning', scaling: 'none', save: 'str', halfOnSave: false, targets: 2 },
  },
  'giant-insect': {
    summary: 'Summons one giant centipede, spider or wasp with its own stat block, which acts right after you and grows with the slot.',
  },
  'ice-storm': {
    summary: '2d10 bludgeoning and 4d6 cold in a 20-foot cylinder, half on a Dexterity save, leaving difficult terrain.',
    damage: {
      dice: '2d10', type: 'bludgeoning', scaling: 'slot', perSlot: '1d10', save: 'dex', halfOnSave: true, targets: 2,
      more: [{ dice: '4d6', type: 'cold' }],
    },
  },
  'phantasmal-killer': {
    summary: 'A Wisdom save for half of 4d10 psychic. On a failure it has disadvantage on attacks and checks, and saves against the damage again each turn.',
    damage: { dice: '4d10', type: 'psychic', scaling: 'slot', perSlot: '1d10', save: 'wis', halfOnSave: true },
    note: 'It hurts the turn you cast it, and half on a success. One target for a 4th-level slot is still a steep price.',
    base: 6,
  },
  polymorph: {
    note: "Two spells in one: a beast's hit points as temporary ones on an ally, or an enemy removed from the fight.",
  },
  stoneskin: {
    summary: 'Resistance to bludgeoning, piercing and slashing damage.',
    note: 'It covers magical attacks too, so it no longer fades at high level. The concentration and 100 gp of diamond dust are the price.',
    base: 7,
  },

  // --------------------------------------------------------------- 5th level
  'animate-objects': {
    summary: 'As many objects as your casting modifier animate and attack each round, with fewer if they are large.',
    damage: undefined,
    note: 'A handful of attackers rather than ten, with real hit points and AC 15. Strong, and far quicker at the table.',
    base: 7,
  },
  'bigbys-hand': {
    summary: 'A force hand that punches for 5d8, grapples, shoves or shields, moved with your bonus action.',
    damage: { dice: '5d8', type: 'force', scaling: 'slot', perSlot: '2d8' },
  },
  cloudkill: {
    damage: { dice: '5d8', type: 'poison', scaling: 'slot', perSlot: '1d8', save: 'con', halfOnSave: true, targets: 2 },
  },
  'conjure-elemental': {
    summary: 'A spirit that restrains one creature near it: a Dexterity save or 8d8 of its element, then 4d8 a turn until they break out.',
    damage: { dice: '8d8', type: 'varies', scaling: 'slot', perSlot: '1d8', save: 'dex', halfOnSave: false, lands: 'later' },
    note: 'It guards a space rather than fighting, and it never turns on you. Put it where something has to walk.',
  },
  'contact-other-plane': {
    summary: 'Five questions to an otherworldly mind - after an Intelligence save, or 6d6 psychic and incapacitated until a long rest.',
    note: 'A DC 15 Intelligence save on the caster. Failing costs you the day rather than the week.',
  },
  contagion: {
    summary: 'A Constitution save or 11d8 necrotic and poisoned, with disadvantage on one kind of save, until three later saves decide it.',
    damage: { dice: '11d8', type: 'necrotic', scaling: 'none', save: 'con', halfOnSave: false },
    note: 'It works the moment it lands now, and the damage is real. Touch range and nothing on a successful save are the risks.',
    base: 6,
  },
  'dominate-person': {
    note: 'Taking an enemy off the board and adding them to your side is a two-for-one swing no damage spell matches. A higher slot buys more time, up to eight hours.',
  },
  'flame-strike': {
    summary: '5d6 fire and 5d6 radiant in a 10-foot cylinder, half on a Dexterity save.',
    damage: {
      dice: '5d6', type: 'fire', scaling: 'slot', perSlot: '1d6', save: 'dex', halfOnSave: true, targets: 2,
      more: [{ dice: '5d6', type: 'radiant', perSlot: '1d6' }],
    },
  },
  'mass-cure-wounds': {
    summary: 'Heal up to six creatures for 5d8 + your ability modifier each.',
    healing: { dice: '5d8', perSlot: '1d8', addsModifier: true, targets: 6 },
    base: 8,
  },
  telekinesis: {
    summary: 'Move a creature 30 feet a turn on a failed Strength save, restraining it, or a Huge or smaller object.',
    note: 'It repeats every round for free, and a creature you lift is restrained until the end of your next turn.',
  },

  // --------------------------------------------------------------- 6th level
  'blade-barrier': {
    summary: 'A wall of spinning blades dealing 6d10 force, half on a Dexterity save, to anything in it, entering it or ending its turn there.',
    damage: { dice: '6d10', type: 'force', scaling: 'none', save: 'dex', halfOnSave: true, targets: 2 },
  },
  'circle-of-death': {
    summary: '8d8 necrotic in a 60-foot sphere, half on a Constitution save.',
    damage: { dice: '8d8', type: 'necrotic', scaling: 'slot', perSlot: '2d8', save: 'con', halfOnSave: true, targets: 3 },
    note: 'A 60-foot radius is enormous, and that area is most of what you are buying.',
  },
  'conjure-fey': {
    summary: 'A fey spirit makes a melee spell attack for 3d12 psychic plus your modifier and frightens, again each turn as a bonus action.',
    damage: { dice: '3d12', type: 'psychic', scaling: 'slot', perSlot: '1d12', addsModifier: true },
    note: 'Bonus-action damage and a frighten every round, and the spirit teleports to whoever you point at.',
  },
  'heroes-feast': {
    summary: 'Twelve creatures gain 2d10 maximum hit points, resistance to poison damage, and immunity to fear and the poisoned condition for 24 hours.',
    note: 'A day of fear immunity for the whole party. Costs 1,000 gp, which is why it comes out before the boss rather than every morning.',
  },
  'ottos-irresistible-dance': {
    summary: 'A Wisdom save or the target dances, with disadvantage on attacks and Dexterity saves, and attacks against it have advantage.',
    note: 'There is a save now, though even a success costs the target its movement. On a failure it must spend its action to try again.',
    base: 7,
  },

  // --------------------------------------------------------------- 7th level
  'conjure-celestial': {
    summary: 'A moving pillar of light: heals 4d12 plus your modifier, or 6d12 radiant with a Dexterity save for half, creature by creature.',
    damage: { dice: '6d12', type: 'radiant', scaling: 'slot', perSlot: '1d12', save: 'dex', halfOnSave: true, targets: 2 },
    note: 'You choose which light each creature gets, so it heals your side and burns theirs in the same place, every round.',
    base: 9,
  },
  'divine-word': {
    summary: 'A Charisma save or, by remaining hit points, be deafened, blinded, stunned or killed outright.',
  },
  forcecage: {
    summary: 'A cage nothing can walk out of, with no save to avoid it. It takes concentration.',
    note: 'No save to be caught. But it now holds your concentration, so it ends if somebody reaches you.',
    base: 9,
  },
  'mordenkainens-sword': {
    summary: 'A spectral blade you attack with for 4d12 force plus your modifier, again each turn as a bonus action.',
    damage: { dice: '4d12', type: 'force', scaling: 'none', addsModifier: true },
    note: 'Respectable bonus-action damage every round, if you have nothing better to concentrate on at 7th level.',
    base: 6,
  },
  'mordenkainens-faithful-hound': {
    summary: 'An invisible watchdog that barks at intruders, and bites for 4d8 force on a failed Dexterity save.',
    damage: { dice: '4d8', type: 'force', scaling: 'none', save: 'dex', halfOnSave: false, lands: 'later' },
  },
  'prismatic-spray': {
    summary: 'Each creature in a cone takes a random ray: 12d6 of one of five types, or restraint, or blinding and banishment.',
    damage: { dice: '12d6', type: 'varies', scaling: 'none', save: 'dex', halfOnSave: true, targets: 3, lands: 'table' },
  },
  regenerate: {
    summary: '4d8 + 15 hit points at once, then 1 at the start of each of its turns for an hour, and severed limbs regrow.',
  },
  simulacrum: {
    summary: 'A snow duplicate of a creature with half its hit points, obeying you absolutely. It cannot cast this spell.',
    note: 'A second copy of your own Wizard. The endless chain of copies is closed off, and casting it again destroys the last one.',
  },

  // ------------------------------------------------------------ 8th and 9th
  earthquake: {
    summary: 'A 100-foot-radius tremor: prone and concentration broken on a failed Dexterity save, fissures, and collapsing structures.',
  },
  feeblemind: {
    // Renamed in 2024. The id stays, so a character who knows it keeps it.
    name: 'Befuddlement',
    summary: '10d12 psychic, half on an Intelligence save. On a failure it cannot cast spells or take the Magic action until it saves, once every 30 days.',
    damage: { dice: '10d12', type: 'psychic', scaling: 'none', save: 'int', halfOnSave: true },
    note: 'It ends an enemy caster and hits hard doing it. Many monsters are bad at Intelligence saves.',
  },
  'holy-aura': {
    summary: 'Allies gain advantage on all saves, attackers have disadvantage against them, and fiends and undead that hit them can be blinded.',
  },
  'power-word-heal': {
    summary: 'Full hit points, ends charmed, frightened, paralysed, poisoned and stunned, and lets the target stand up.',
  },
  'power-word-kill': {
    summary: 'No save: a creature with 100 hit points or fewer dies. Anything healthier takes 12d12 psychic instead.',
    note: 'A guaranteed kill, and no longer a wasted slot when you misjudge their hit points.',
  },
  'power-word-stun': {
    summary: 'No save: a creature with 150 hit points or fewer is stunned until it passes a Constitution save. Above that, it cannot move for a turn.',
  },
  'storm-of-vengeance': {
    summary: 'A 300-foot-radius storm escalating each round: thunder, acid, lightning, hail, then freezing rain.',
  },
  weird: {
    summary: 'A 30-foot-radius sphere: a Wisdom save for half of 10d10 psychic, or frightened and 5d10 more each turn until they save.',
    damage: { dice: '10d10', type: 'psychic', scaling: 'none', save: 'wis', halfOnSave: true, targets: 3 },
    base: 8,
  },

  // ---------------------------------------------------------------- renamed
  'branding-smite': {
    name: 'Shining Smite',
    summary: 'Cast as you hit: an extra 2d6 radiant, and attacks against the target have advantage while you concentrate.',
    damage: { dice: '2d6', type: 'radiant', scaling: 'slot', perSlot: '1d6', lands: 'later' },
    note: 'The light is the point. Advantage for the whole party, with no save, on something you have already hit.',
    base: 7,
  },
};

const SORC_WIZ: ClassId[] = ['sorcerer', 'wizard'];

/** Spells in SRD 5.2 that this app had no 2014 entry for. */
const ADDED: Spell[] = [
  {
    id: 'elementalism', name: 'Elementalism', level: 0, school: 'transmutation',
    classes: ['druid', 'sorcerer', 'wizard'],
    castingTime: 'action', range: '30 feet', duration: 'Instantaneous',
    concentration: false, ritual: false,
    components: { v: true, s: true },
    summary: 'Small elemental tricks: a breeze, a puff of dust, harmless embers, a cup of water, a shaped handful of sand.',
  },
  {
    id: 'sorcerous-burst', name: 'Sorcerous Burst', level: 0, school: 'evocation',
    classes: ['sorcerer'],
    castingTime: 'action', range: '120 feet', duration: 'Instantaneous',
    concentration: false, ritual: false,
    components: { v: true, s: true },
    summary: 'A ranged spell attack for 1d8 of a type you choose. Each 8 rolls another d8, up to your casting modifier.',
    damage: { dice: '1d8', type: 'varies', scaling: 'cantrip' },
    note: 'The damage type is yours to pick on every cast, so almost nothing resists it. The extra dice are a small bonus the numbers here leave out.',
    base: 7,
  },
  {
    id: 'starry-wisp', name: 'Starry Wisp', level: 0, school: 'evocation',
    classes: ['bard', 'druid'],
    castingTime: 'action', range: '60 feet', duration: 'Instantaneous',
    concentration: false, ritual: false,
    components: { v: true, s: true },
    summary: 'A ranged spell attack for radiant damage; the target glows and cannot benefit from being invisible.',
    damage: { dice: '1d8', type: 'radiant', scaling: 'cantrip' },
    note: 'The plain ranged attack cantrip that Bards and Druids used to go without, in a damage type almost nothing resists.',
    base: 7,
  },
  {
    id: 'chromatic-orb', name: 'Chromatic Orb', level: 1, school: 'evocation',
    classes: SORC_WIZ,
    castingTime: 'action', range: '90 feet', duration: 'Instantaneous',
    concentration: false, ritual: false,
    components: { v: true, s: true, m: 'a diamond worth 50+ GP' },
    summary: 'A ranged spell attack for 3d8 of a type you choose. Matching dice make it leap to another target.',
    damage: { dice: '3d8', type: 'varies', scaling: 'slot', perSlot: '1d8' },
    note: 'You pick the damage type each time, so it is never the wrong element. More dice means more chance of a match, and a leap.',
    base: 7,
  },
  {
    id: 'dissonant-whispers', name: 'Dissonant Whispers', level: 1, school: 'enchantment',
    classes: ['bard'],
    castingTime: 'action', range: '60 feet', duration: 'Instantaneous',
    concentration: false, ritual: false,
    components: { v: true, s: false },
    summary: '3d6 psychic, half on a Wisdom save. On a failure the target spends its reaction to run from you.',
    damage: { dice: '3d6', type: 'psychic', scaling: 'slot', perSlot: '1d6', save: 'wis', halfOnSave: true },
    note: 'The running is the good half: it leaves the reach of everyone beside it, and each of them may get an opportunity attack.',
    base: 7,
  },
  {
    id: 'divine-smite', name: 'Divine Smite', level: 1, school: 'evocation',
    classes: ['paladin'],
    castingTime: 'bonus', range: 'Self', duration: 'Instantaneous',
    concentration: false, ritual: false,
    components: { v: true, s: false },
    summary: 'Cast as you hit: an extra 2d8 radiant, 1d8 more against a fiend or undead, and 1d8 more per slot level above 1st.',
    damage: { dice: '2d8', type: 'radiant', scaling: 'slot', perSlot: '1d8', lands: 'later' },
    note: 'You know the attack hit before you spend the slot. It costs a bonus action, so it is once a turn.',
    base: 8,
  },
  {
    id: 'ice-knife', name: 'Ice Knife', level: 1, school: 'conjuration',
    classes: ['druid', 'sorcerer', 'wizard'],
    castingTime: 'action', range: '60 feet', duration: 'Instantaneous',
    concentration: false, ritual: false,
    components: { v: false, s: true, m: 'a drop of water or a piece of ice' },
    summary: 'A ranged spell attack for 1d10 piercing, then hit or miss a burst: 2d6 cold within 5 feet unless they pass a Dexterity save.',
    damage: { dice: '2d6', type: 'cold', scaling: 'slot', perSlot: '1d6', save: 'dex', halfOnSave: false, targets: 2 },
    note: 'The burst happens even on a miss. Damage figures here count the burst and not the shard, which is a separate attack roll.',
    base: 6,
  },
  {
    id: 'dragons-breath', name: "Dragon's Breath", level: 2, school: 'transmutation',
    classes: SORC_WIZ,
    castingTime: 'bonus', range: 'Touch', duration: 'Concentration, up to 1 minute',
    concentration: true, ritual: false,
    components: { v: true, s: true, m: 'a hot pepper' },
    summary: 'A creature you touch can use its action to breathe a 15-foot cone: 3d6 of a type you choose, half on a Dexterity save.',
    damage: { dice: '3d6', type: 'varies', scaling: 'slot', perSlot: '1d6', save: 'dex', halfOnSave: true, targets: 2, lands: 'later' },
    note: 'It uses the action of whoever holds it, so the best holder is a familiar or anyone else with nothing better to do.',
    base: 6,
  },
  {
    id: 'mind-spike', name: 'Mind Spike', level: 2, school: 'divination',
    classes: ['sorcerer', 'warlock', 'wizard'],
    castingTime: 'action', range: '120 feet', duration: 'Concentration, up to 1 hour',
    concentration: true, ritual: false,
    components: { v: false, s: true },
    summary: '3d8 psychic, half on a Wisdom save. On a failure you know where the target is for as long as you concentrate.',
    damage: { dice: '3d8', type: 'psychic', scaling: 'slot', perSlot: '1d8', save: 'wis', halfOnSave: true },
    note: 'Reliable damage, and the quarry cannot hide from you afterwards. It costs concentration, which better spells want.',
    base: 5,
  },
  {
    id: 'aura-of-life', name: 'Aura of Life', level: 4, school: 'abjuration',
    classes: ['cleric', 'paladin'],
    castingTime: 'action', range: 'Self (30-foot emanation)', duration: 'Concentration, up to 10 minutes',
    concentration: true, ritual: false,
    components: { v: true, s: false },
    summary: 'Allies within 30 feet resist necrotic damage, cannot have their maximum hit points reduced, and get up with 1 hit point if they start a turn at 0.',
    note: 'Everyone who falls near you stands back up on their own turn, for ten minutes. It makes a hard fight very difficult to lose.',
    base: 8,
  },
  {
    id: 'charm-monster', name: 'Charm Monster', level: 4, school: 'enchantment',
    classes: ['bard', 'druid', 'sorcerer', 'warlock', 'wizard'],
    castingTime: 'action', range: '30 feet', duration: '1 hour',
    concentration: false, ritual: false,
    components: { v: true, s: true },
    summary: 'A Wisdom save or any one creature is charmed and friendly until you or your allies hurt it. It knows afterwards.',
    note: 'Charm Person without the limit to people, and no concentration. It saves with advantage if you are already fighting.',
    base: 6,
  },
  {
    id: 'vitriolic-sphere', name: 'Vitriolic Sphere', level: 4, school: 'evocation',
    classes: SORC_WIZ,
    castingTime: 'action', range: '150 feet', duration: 'Instantaneous',
    concentration: false, ritual: false,
    components: { v: true, s: true, m: 'a drop of bile' },
    summary: 'A 20-foot-radius sphere: 10d4 acid and 5d4 more a turn later, or half the first damage only on a Dexterity save.',
    damage: { dice: '10d4', type: 'acid', scaling: 'slot', perSlot: '2d4', save: 'dex', halfOnSave: true, targets: 3 },
    note: "Fireball's area with better damage on a failed save. Damage figures here leave out the 5d4 that follows.",
    base: 7,
  },
  {
    id: 'summon-dragon', name: 'Summon Dragon', level: 5, school: 'conjuration',
    classes: ['wizard'],
    castingTime: 'action', range: '60 feet', duration: 'Concentration, up to 1 hour',
    concentration: true, ritual: false,
    components: { v: true, s: true, m: 'an object with the image of a dragon engraved on it worth 500+ GP' },
    summary: 'A draconic spirit with its own stat block fights for you: two or more attacks and a breath weapon every turn. It grows with the slot.',
    note: 'A flying ally with 50 hit points that takes its whole turn right after yours, without using your action.',
    base: 9,
  },
];

/** The 2014 table with the 2024 changes laid over it, then what is new. */
export const SPELLS_2024: Spell[] = [
  ...SPELLS.map((spell) => ({ ...spell, ...FACTS_2024[spell.id], ...REWRITTEN[spell.id] })),
  ...ADDED,
];

const TABLES: Record<Ruleset, Spell[]> = { '2014': SPELLS, '2024': SPELLS_2024 };

const byId = (spells: Spell[]) => new Map(spells.map((spell) => [spell.id, spell]));
const INDEX: Record<Ruleset, Map<string, Spell>> = {
  '2014': byId(SPELLS),
  '2024': byId(SPELLS_2024),
};

/** Every spell one edition has. */
export const spellsIn = (ruleset: Ruleset): Spell[] => TABLES[ruleset];

/**
 * One spell, as the character's edition states it.
 *
 * The edition is required rather than defaulted: a caller that forgot it would
 * go on printing 2014 numbers on a 2024 sheet, which is the bug this replaced.
 *
 * A spell only the other edition has still resolves, to that edition's entry. A
 * character switched from 2024 to 2014 with Starry Wisp recorded has to see its
 * name to be told it is not on their list, and to be able to remove it.
 */
export function spellById(id: string, ruleset: Ruleset): Spell | undefined {
  return INDEX[ruleset].get(id) ?? INDEX[ruleset === '2014' ? '2024' : '2014'].get(id);
}
