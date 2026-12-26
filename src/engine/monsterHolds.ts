import type { Monster, MonsterAbility } from '../data/monsters';
import type { Ability } from '../types';
import type { Badly, Rider, SpellHold } from './spellEffects';
import { rangeOf } from './strikes';
import type { Strike } from './strikes';
import { webOf } from './webs';

/**
 * §200: the condition a monster's attack or save attack puts on somebody, read
 * off the stat block's own words.
 *
 * The whole of what follows the damage has to be accounted for, sentence by
 * sentence, or nothing is read. A wrong condition in a fight is worse than none,
 * so a clause this file has not been taught leaves the ability to the DM, as it
 * was. `monsterHolds.test.ts` pins which are read and which are not.
 *
 * Some sentences are recognised and not acted on: damage that comes round every
 * turn, lost healing, who else may be grabbed. The condition is right without
 * them, and the stat block still says them.
 */

type Draft = Omit<SpellHold, 'save' | 'concentration'> & { concentration?: true; save?: Ability; dc?: number; bites?: Rider['bites']; drains?: Rider['drains']; fells?: true; moves?: Rider['moves'] };
/** Returning false refuses the whole ability. */
type Clause = [RegExp, (m: RegExpExecArray, d: Draft) => boolean | void];

const CONDITION =
  '(?:blinded|charmed|deafened|frightened|grappled|incapacitated|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious)';
const LIST = `(${CONDITION}(?: and ${CONDITION})*)`;
const ABILITY = '(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)';
const SIZE = '(Tiny|Small|Medium|Large|Huge)';
const DAMAGE = String.raw`\d+(?: \([^)]*\))? [a-z]+ damage(?: plus \d+(?: \([^)]*\))? [a-z]+ damage)*`;
const TURNS = 'at the end of each of its turns';

/** How long it says it lasts. Kept as one group so each place can ask for it. */
const UNTIL =
  '(' +
  [
    ' for 1 minute, until it takes damage, or until it ends its turn with the [a-z ]+? out of line of sight',
    ' for (?:1|10) minutes?',
    ' for 1 hour',
    ' for 24 hours',
    ' for 1 day',
    " until the (?:start|end) of the [a-z ]+?'s next turn",
    ' until the end of its next turn',
    ' until the grapple ends',
    String.raw` until the web is destroyed(?: \([^)]*\))?`,
    ' until the rope is destroyed, the erinyes uses a Bonus Action to release the target, or the erinyes uses Entangling Rope again',
    ' until the aboleth dies or (?:until it )?is on a different plane of existence(?: from the target)?',
    ' until freed by the greater restoration spell or other magic',
    ' until magic such as the lesser restoration spell removes the blindness',
  ].join('|') +
  ')?';

const COUNT: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, six: 6, ten: 10 };
const SHORT: Record<string, Ability> = {
  strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha',
};

const add = (d: Draft, list: string) => {
  for (const id of list.toLowerCase().split(' and ')) if (!d.conditions.includes(id)) d.conditions.push(id);
};

/** §210: "takes 21 (6d6) poison damage at the start of each of its turns", and
    whether anything can mend them meanwhile. */
const goesOn = (m: RegExpExecArray, d: Draft) => {
  const [, dice, type, at] = /takes \d+ \(([^)]*)\) ([a-z]+) damage at the (start|end) of each of its turns/i.exec(m[0]) ?? [];
  if (dice) d.harms = { dice: dice.replace(/ /g, ''), type: type.toLowerCase(), at: at.toLowerCase() as 'start' | 'end' };
  if (/can't regain hit points/i.test(m[0])) d.noHeal = true;
};
const mending = (source: string): Clause => clause(source, goesOn);

/** A second condition that goes when the first does. */
const hang = (d: Draft, id: string): boolean => {
  if (!d.conditions.length) return false;
  add(d, id);
  d.together = true;
  return true;
};

const lasting = (d: Draft, said: string | undefined) => {
  if (!said) return;
  if (/out of line of sight/.test(said)) d.onDamage = 'ends';
  if (/web is destroyed/.test(said)) d.web = webOf(said) ?? undefined;
  if (/until the aboleth dies/.test(said)) d.holder = 'lives';
  if (/for (?:24 hours|1 day)/.test(said)) d.day = true;
  else if (/for 1 minute/.test(said)) d.rounds = 10;
  else if (/for 10 minutes/.test(said)) d.rounds = 100;
  else if (/for 1 hour/.test(said)) d.rounds = 600;
  // The mummy lord's dust is counted on whoever is in it, not on the mummy lord.
  else if (/until the end of the (?:creature|target)'s next turn/.test(said)) d.theirs = true;
  else if (/until the start of the/.test(said)) d.lasts = 'your next turn starts';
  else if (/until the end of the/.test(said)) d.lasts = 'your next turn ends';
  else if (/until the end of its next turn/.test(said)) d.theirs = true;
};

/** §239: what a stomach does, at the edge of a turn it names: the monster's
    unless it says "its", and of one or two kinds. */
const digests = (m: RegExpExecArray, d: Draft) => {
  if (!d.within) return false;
  const parts = [...m[0].matchAll(/\(([^)]*)\) ([a-z]+) damage/gi)].map(([, dice, type]) => ({
    dice: dice.replace(/ /g, ''), type: type.toLowerCase(),
  }));
  d.harms = {
    ...parts[0],
    at: /at the start/i.test(m[0]) ? 'start' : 'end',
    ...(/each of its turns/i.test(m[0]) ? {} : { mine: true as const }),
    ...(parts[1] ? { plus: parts[1] } : {}),
    ...(/next turn/i.test(m[0]) ? { last: true as const } : {}),
  };
};

const save = (d: Draft, dc: string, ability: string) => {
  d.dc = Number(dc);
  d.save = SHORT[ability.toLowerCase()];
};

/** §230: the damage a save is for: "12 (5d4) poison damage". */
const bite = (d: Draft, dice: string, type: string, half: boolean) => {
  d.bites = { dice: dice.replace(/ /g, ''), type: type.toLowerCase(), half };
};

const clause = (source: string, run: Clause[1]): Clause => [new RegExp(`^${source}`, 'i'), run];
const skip = (source: string): Clause => clause(source, () => {});

const repeats = (_: RegExpExecArray, d: Draft) => {
  d.repeat = 'end';
};

/** §213: what the app does not hold to is still said. */
const alsoSays = (d: Draft, words: string) => {
  d.also = d.also ? `${d.also}; ${words}` : words;
};

/** §255: worse for whoever fails by five. */
const badly = (d: Draft, more: Partial<Badly> & { conditions: string[] }): boolean => {
  if (!d.conditions.length || d.dc === undefined) return false;
  d.badly = { ...(more.under === undefined ? { by: 5 } : {}), ...more };
  return true;
};

/** Two saves deep: a cockatrice, a gorgon. */
const toStone = (d: Draft, day = false) => {
  add(d, 'restrained');
  if (day) d.day = true;
  Object.assign(d, { repeat: 'end', need: 1, worsens: ['petrified'] });
};

const CLAUSES: Clause[] = [
  // ---- §255: failing badly. Shaking them awake is the DM's to do.
  clause(
    'If the saving throw fails by 5 or more, the target is also (unconscious) while poisoned in this way\\. The target wakes up if it takes damage or if another creature takes an action to shake it awake\\.',
    (m, d) => badly(d, { conditions: [m[1]], onDamage: 'ends' }),
  ),
  clause(
    '(?:If the saving throw fails by 5 or more, the target|If its saving throw result is (\\d+) or lower, the poisoned target) falls (unconscious) for the same duration, or until it takes damage or another creature (?:uses|takes) an action to shake it awake\\.',
    (m, d) => badly(d, { ...(m[1] ? { under: Number(m[1]) } : {}), conditions: [m[2]], onDamage: 'ends' }),
  ),
  clause(
    'If the saving throw fails by 5 or more, the target is instead poisoned for \\d+ \\((\\d+d\\d+)\\) minutes and (unconscious) while poisoned in this way\\.',
    (m, d) => badly(d, { conditions: [m[2]], minutes: m[1] }),
  ),
  clause('If the target fails the saving throw by 5 or more, it is also (paralyzed) for the same duration\\.', (m, d) =>
    badly(d, { conditions: [m[1]], alone: true })),
  clause(
    'Failure by 5 or More: (The target has the Poisoned condition for 1 minute\\. )?While Poisoned, the target (?:also )?has the (Unconscious) condition, which ends early if the target takes (?:any )?damage(?: or a creature within 5 feet of it takes an action to wake it)?\\.',
    (m, d) => badly(d, { conditions: [m[2].toLowerCase()], onDamage: 'ends', ...(m[1] ? { rounds: 10 } : {}) }),
  ),

  // ---- §255: with little enough left
  clause(
    'Failure: If the target has (\\d+) Hit Points or fewer, it has the (Unconscious) condition for 1 hour, until it takes damage, or until a creature within 5 feet of it takes an action to wake it\\. Otherwise, the target takes \\d+ \\([^)]*\\) [a-z]+ damage\\.',
    (m, d) => {
      add(d, m[2]);
      Object.assign(d, { frail: Number(m[1]), rounds: 600, onDamage: 'ends' });
    },
  ),

  // ---- §255: a blow that drops somebody and does not kill them
  clause(
    '(?:If this damage reduces the target to 0 Hit Points, the target becomes Stable, and it has|If the target is reduced to 0 Hit Points by this attack, the target becomes Stable but has) the Poisoned condition for 1 hour\\. While (?:Poisoned|it has the Poisoned condition), the target (?:also )?has the Paralyzed condition\\.',
    (_, d) => void (d.fells = true),
  ),
  clause(
    'A creature reduced to 0 hit points by a swarm of [a-z]+ is stable but poisoned for 1 hour, even after regaining hit points, and paralyzed while poisoned in this way\\.',
    (_, d) => void (d.fells = true),
  ),
  skip('and the target is subjected to the following effect\\.'),
  // Before the size clause below, which would take the front off it.
  skip('If the target is Large or smaller, the devil moves the target up to 30 feet straight toward itself\\.'),

  // ---- §262: what clings to somebody, or smothers them
  clause(`(?:and )?if the target is (?:a )?${SIZE} or smaller(?: creature)?, the cloaker attaches to it\\.`, (m, d) =>
    void Object.assign(d, { attached: true, upTo: m[1], holds: 1, holder: 'lives' })),
  clause('and the darkmantle attaches to the target\\.', (_, d) => void Object.assign(d, { attached: true, holds: 1, holder: 'lives' })),
  clause(
    "If the cloaker has advantage against the target, the cloaker attaches to the target's head, and the target is blinded and unable to breathe while the cloaker is attached\\.",
    (_, d) => void (d.favoured = { conditions: ['blinded'], also: 'cannot breathe' }),
  ),
  clause(
    `If the target is (?:a )?${SIZE} or smaller(?: creature)? and the darkmantle ha(?:s|d) advantage on the attack roll, it (?:attaches by engulfing the target's head, and the target is also blinded and unable to breathe|covers the target, which has the Blinded condition and is suffocating) while the darkmantle is attached in this way\\.`,
    (m, d) => void (d.favoured = { conditions: ['blinded'], upTo: m[1], also: 'cannot breathe' }),
  ),
  clause("While the cloaker is attached, the target has the (Blinded) condition, and the cloaker can't make Attach attacks against other targets\\.", (m, d) =>
    add(d, m[1])),
  clause('A creature(?:, including the target,)? can (?:take its action to )?detach the [a-z]+ by (?:succeeding on|making a successful) (?:a )?DC (\\d+) Strength check(?: as an action)?\\.', (m, d) =>
    void Object.assign(d, { tear: 'str', tearDc: Number(m[1]) })),
  clause(
    '(?:The target or a creature within 5 feet of it|A creature) can take an action to try to detach the [a-z]+(?: from itself)?, doing so (?:by succeeding on|with) a (?:successful )?DC (\\d+) Strength \\(Athletics\\) check\\.',
    (m, d) => void Object.assign(d, { tear: 'athletics', tearDc: Number(m[1]) }),
  ),
  // Said here and done elsewhere: whom it may attack, how well, what it does
  // with the damage and how it travels all follow from being attached.
  skip('While attached, the cloaker can make this attack only against the target and has advantage on the attack roll\\.'),
  skip('While attached to (?:the|a) target, the darkmantle can attack (?:no other creature except|only) the target but has advantage on its attack rolls\\.'),
  skip("(?:The darkmantle's|Its) speed (?:also )?becomes 0, it can't benefit from any bonus to its speed, and it moves with the target\\."),
  skip('In addition, the cloaker halves the damage it takes \\(round down\\), and the target takes the same amount of damage\\.'),
  skip('(?:On its turn, )?the [a-z]+ can detach itself (?:from the target )?by (?:using|spending) 5 feet of (?:its )?movement\\.'),
  clause('the rug can give it the (Grappled) condition \\(escape DC (\\d+)\\) instead of dealing damage\\.', (m, d) => {
    add(d, m[1]);
    Object.assign(d, { escape: Number(m[2]), instead: true });
  }),
  clause(
    `Until the grapple ends, the target has the (Blinded and Restrained) conditions, is suffocating, and takes ${DAMAGE} at the start of each of its turns\\.`,
    (m, d) => {
      goesOn(m, d);
      alsoSays(d, 'cannot breathe');
      return hang(d, m[1]);
    },
  ),
  clause('The rug can smother only one creature at a time\\.', (_, d) => void (d.holds = 1)),
  clause(
    "While grappling the target, the rug can't take this action, the rug halves the damage it takes \\(round down\\), and the target takes the same amount of damage\\.",
    (_, d) => void (d.alone = true),
  ),

  // ---- who it applies to
  clause(`If the target is a ${SIZE} or smaller creature, `, (m, d) => void (d.upTo = m[1])),
  clause(`If the target is ${SIZE} or smaller, `, (m, d) => void (d.upTo = m[1])),
  clause('If the target is a creature(?: other than an? (elf|undead)(?: or (elf|undead))?)?, ', (m, d) => {
    const spared = [m[1], m[2]].filter(Boolean).map((s) => s.toLowerCase());
    if (spared.length) d.spares = spared;
  }),
  clause("If the target is a creature that isn't an Undead or elf, ", (_, d) => void (d.spares = ['undead', 'elf'])),
  clause('If the target is a non-Undead creature, ', (_, d) => void (d.spares = ['undead'])),
  skip('it is subjected to the following effect\\.'),
  skip('it must make the following saving throw\\.'),
  clause(`${ABILITY} Saving Throw: DC (\\d+)\\.`, (m, d) => save(d, m[2], m[1])),
  // §265: where a hit puts them. "The shambling mound pulls the target 5 feet".
  clause('the [a-z ]+? (pushe|pull)s the target (?:up to )?(\\d+) feet straight (?:toward|away from) itself(?:\\.|, and )', (m, d) =>
    void (d.moves = { feet: Number(m[2]), ...(/pull/i.test(m[1]) ? { pull: true as const } : {}) })),
  clause(
    '(?:and )?the target is pushed up to (\\d+) feet straight away from the [a-z]+ and has Disadvantage on the next attack roll it makes before the end of its next turn\\.',
    (m, d) => void Object.assign(d, { moves: { feet: Number(m[1]) }, sapped: true, theirs: true }),
  ),

  // ---- two stages
  clause(
    'First Failure: The target has the Restrained condition(?: and repeats the save|\\. The target repeats the save) at the end of its next turn if it is still Restrained, ending the effect on itself on a success\\. Second Failure: The target has the Petrified condition,? instead of the Restrained condition(?:, for 24 hours)?\\.',
    (m, d) => toStone(d, /for 24 hours/.test(m[0])),
  ),
  clause(
    `First Failure: The target has the Incapacitated condition until the end of its next turn, when it repeats the save\\. Second Failure: The target has the Paralyzed condition, and it repeats the save ${TURNS}, ending the effect on itself on a success\\. After 1 minute, it succeeds automatically\\.`,
    (_, d) => {
      add(d, 'incapacitated');
      Object.assign(d, { repeat: 'end', need: 1, worsens: ['paralyzed'], after: { repeat: 'end', rounds: 10 } });
    },
  ),
  clause(
    'Failure: The target has the Incapacitated condition until the end of its next turn, at which point it repeats the save\\. Second Failure: The target has the Unconscious condition for (1|10) minutes?\\. This effect ends for the target if it takes damage or a creature within 5 feet of it takes an action to wake it\\.',
    (m, d) => {
      add(d, 'incapacitated');
      const after = { rounds: Number(m[1]) * 10, onDamage: 'ends' as const };
      Object.assign(d, { repeat: 'end', need: 1, worsens: ['unconscious'], after });
    },
  ),
  clause(
    '(?:and )?the target must succeed on a DC (\\d+) (Constitution) saving throw against being magically petrified\\. On a failed save, the creature begins to turn to stone and is restrained\\. It must repeat the saving throw at the end of its next turn\\. On a success, the effect ends\\. On a failure, the creature is petrified for 24 hours\\.',
    (m, d) => {
      save(d, m[1], m[2]);
      toStone(d, true);
    },
  ),
  clause(
    'On a failed save, a target begins to turn to stone and is restrained\\. The restrained target must repeat the saving throw at the end of its next turn\\. On a success, the effect ends on the target\\. On a failure, the target is petrified until freed by the greater restoration spell or other magic\\.',
    (_, d) => toStone(d),
  ),

  // ---- the failure itself
  skip(`Failure: (?:${DAMAGE}(?:, and |\\. ))?`),
  clause(
    `(?:and )?(?:the target|it) has the ${LIST} conditions?(?: \\(escape DC (\\d+)\\))?` +
      "( from (?:one of (two|four|six|ten) (?:claws|chains|pincers|tentacles|hands)|both (?:claws|talons|of the [a-z]+'s front claws)|all (?:four|eight) tentacles))?" +
      UNTIL +
      '(?:, and (?:it|the target) has the (restrained|poisoned) condition until the grapple ends)?' +
      `(?:,? and (?:it )?repeats the save ${TURNS}, ending the effect on itself on a success)?` +
      '(?:, at which point the chain disappears)?\\.',
    (m, d) => {
      add(d, m[1]);
      if (m[2]) d.escape = Number(m[2]);
      // "from one of two claws": that many at once, and no more.
      if (m[4]) d.holds = COUNT[m[4].toLowerCase()];
      lasting(d, m[5]);
      if (/repeats the save/i.test(m[0])) d.repeat = 'end';
      if (m[6]) return hang(d, m[6]);
    },
  ),
  clause(
    '(?:and )?the target is pushed up to (\\d+) feet straight away from the [a-z]+ and has the (prone) condition\\.',
    (m, d) => {
      d.moves = { feet: Number(m[1]) };
      add(d, m[2]);
    },
  ),
  clause(
    '(?:and )?(?:the target|the creature|it) is grappled \\(escape DC (\\d+)\\)' +
      `(?: if (?:it is a ${SIZE} or smaller creature and )?the [a-z]+ (isn't already (?:constricting|grappling) a creature|doesn't have two other creatures grappled))?` +
      '(?:(?:, and the target is| and) restrained until (?:this|the) grapple ends)?\\.',
    (m, d) => {
      add(d, 'grappled');
      d.escape = Number(m[1]);
      if (m[2]) d.upTo = m[2];
      if (m[3]) d.holds = /two other/.test(m[3]) ? 2 : 1;
      if (/restrained/i.test(m[0])) return hang(d, 'restrained');
    },
  ),
  clause(
    '(?:and )?(?:the target|it|the creature) must (?:succeed on|make) a DC (\\d+) ' +
      `${ABILITY} saving throw(?: against this magic)? or (?:take \\d+ \\([^)]*\\) [a-z]+ damage and )?` +
      `(?:(?:be|become) (?:magically )?${LIST}(?: by the [a-z]+)?${UNTIL}|be knocked (prone)|be pushed up to (\\d+) feet away from the [a-z ]+? and knocked (prone)|be pulled up to (\\d+) feet toward the [a-z ]+?)\\.`,
    (m, d) => {
      save(d, m[1], m[2]);
      const id = m[3] ?? m[5] ?? m[7];
      if (id) add(d, id);
      if (m[6]) d.moves = { feet: Number(m[6]) };
      if (m[8]) d.moves = { feet: Number(m[8]), pull: true };
      lasting(d, m[4]);
      const [, dice, type] = /or take \d+ \(([^)]*)\) ([a-z]+) damage and/i.exec(m[0]) ?? [];
      if (dice) bite(d, dice, type, false);
    },
  ),

  // ---- §230: a save for damage of its own
  clause(
    `(?:and )?the target must (?:succeed on|make)(?: on)? a DC (\\d+) ${ABILITY} saving throw(?: against this magic)?, taking \\d+ \\(([^)]*)\\) ([a-z]+) damage on a failed save, or half as much damage on a successful one\\.`,
    (m, d) => {
      save(d, m[1], m[2]);
      bite(d, m[3], m[4], true);
    },
  ),
  clause(
    `(?:and )?(?:the target|it) must succeed on a DC (\\d+) ${ABILITY} saving throw or take \\d+ \\(([^)]*)\\) ([a-z]+) damage\\.`,
    (m, d) => {
      save(d, m[1], m[2]);
      bite(d, m[3], m[4], false);
    },
  ),
  clause(
    'If the poison damage reduces the target to 0 hit points, the target is stable but poisoned for 1 hour, even after regaining hit points, and is paralyzed while poisoned in this way\\.',
    (_, d) => {
      if (!d.bites) return false;
      d.bites.drops = true;
    },
  ),
  skip('or \\d+ \\([^)]*\\) [a-z]+ damage if the swarm (?:has half of its hit points or fewer|is Bloodied)\\.'),

  // ---- §238: a hit point maximum that falls
  clause(
    `(?:the )?target must succeed on a DC (\\d+) ${ABILITY} saving throw or its hit point maximum is reduced by an amount equal to the damage taken\\.`,
    (m, d) => {
      save(d, m[1], m[2]);
      d.drains = {};
    },
  ),
  clause(
    `it must succeed on a DC (\\d+) ${ABILITY} saving throw or have its hit point maximum reduced by an amount equal to the damage taken\\.`,
    (m, d) => {
      save(d, m[1], m[2]);
      d.drains = {};
    },
  ),
  clause(
    "(Failure or Success: )?(?:and )?(?:the target's|its) hit point maximum (?:is reduced|decreases) by an amount equal to the (?:([a-z]+) )?damage taken" +
      '(, and the vampire regains hit points equal to that amount)?\\.',
    (m, d) => {
      d.drains = {
        ...(m[2] ? { type: m[2].toLowerCase() } : {}),
        // Said of everyone, or after a save that only halves the damage.
        ...(m[1] || d.bites?.half ? { always: true as const } : {}),
        ...(m[3] ? { feeds: true as const } : {}),
      };
    },
  ),
  clause('Th(?:is|e) reduction lasts until the (?:creature|target) finishes a long rest\\.', (_, d) => !!d.drains),
  clause('The reduction lasts until removed by the greater restoration spell or other magic\\.', (_, d) => {
    if (!d.drains) return false;
    d.drains.lasting = true;
  }),
  clause('The target dies if this (?:effect|attack) reduces its hit point maximum to 0\\.', (_, d) => !!d.drains),
  // Who gets up again as a zombie is tomorrow night's business.
  skip('A humanoid (?:slain|reduced to 0 hit points) (?:in this way|by this (?:attack|damage))(?: and then buried)? [^.]*\\.'),
  skip('The wight can have no more than twelve zombies under its control at (?:one|a) time\\.'),

  // ---- §230: a touch, a tendril, a rug
  clause('The target is magically cursed for 1 hour\\.', (_, d) => void (d.rounds = 600)),
  clause('Until the curse ends, the target has disadvantage on Wisdom saving throws and all ability checks\\.', (_, d) => {
    d.badSaves = ['wis'];
    d.badChecks = 'all';
  }),
  clause(
    "Until the grapple ends, the target is restrained and has disadvantage on Strength checks and Strength saving throws, and the roper can't use the same tendril on another target\\.",
    (_, d) => {
      d.badSaves = ['str'];
      d.badChecks = ['str'];
      return d.conditions.includes('grappled') && hang(d, 'restrained');
    },
  ),
  clause(
    "Until this grapple ends, the target is restrained, blinded, and at risk of suffocating, and the rug can't smother another target\\.",
    (_, d) => {
      d.holds = 1;
      alsoSays(d, 'cannot breathe');
      return d.conditions.includes('grappled') && hang(d, 'restrained') && hang(d, 'blinded');
    },
  ),
  clause("In addition, at the start of each of the target's turns, the target takes \\d+ \\(([^)]*)\\) ([a-z]+) damage\\.", (m, d) => {
    d.harms = { dice: m[1].replace(/ /g, ''), type: m[2].toLowerCase(), at: 'start' };
  }),
  clause('The tentacle can be damaged, freeing a creature it has Grappled when destroyed \\([^)]*\\)\\.', (m, d) => {
    d.web = webOf(m[0]) ?? undefined;
    return !!d.web;
  }),
  skip("Damaging the tentacle deals no damage to the roper, and a destroyed tentacle regrows at the start of the roper's next turn\\."),

  // ---- §209: a web that is shot
  clause('The (?:target|creature) is restrained by webbing\\.', (_, d) => add(d, 'restrained')),
  clause(
    'As an action, the restrained (?:target|creature) can make a DC (\\d+) Strength check, (?:bursting|escaping from) the webbing on a success\\.',
    (m, d) => {
      d.tear = 'str';
      d.tearDc = Number(m[1]);
    },
  ),
  skip('The effect ends if the webbing is destroyed\\.'),
  clause('The webbing (?:has AC \\d+, \\d+ hit points, is vulnerable|can also be attacked and destroyed \\(AC \\d+; hp \\d+;)[^.]*\\.', (m, d) => {
    d.web = webOf(m[0]) ?? undefined;
    return !!d.web;
  }),

  // ---- §255: grips of their own kind
  clause('Ability checks made to escape this grapple have Disadvantage\\.', (_, d) => {
    if (!d.conditions.includes('grappled')) return false;
    d.sticky = true;
  }),
  clause(
    "Until the grapple ends, the target can't cast spells with a Verbal component and takes \\d+ \\(([^)]*)\\) ([a-z]+) damage at the start of each of the [a-z]+'s turns\\.",
    (m, d) => {
      alsoSays(d, 'cannot cast a spell with words in it');
      d.harms = { dice: m[1].replace(/ /g, ''), type: m[2].toLowerCase(), at: 'start', mine: true };
      return d.conditions.includes('grappled');
    },
  ),
  // A water elemental, in 5.2's words and then in 5.1's.
  clause(
    "Until the grapple ends, the target has the Restrained condition, is suffocating unless it can breathe water, and takes \\d+ \\(([^)]*)\\) ([a-z]+) damage at the start of each of the [a-z]+'s turns\\.",
    (m, d) => {
      alsoSays(d, 'cannot breathe unless in water they can');
      d.harms = { dice: m[1].replace(/ /g, ''), type: m[2].toLowerCase(), at: 'start', mine: true };
      return d.conditions.includes('grappled') && hang(d, 'restrained');
    },
  ),
  skip(`On a failure, a target takes ${DAMAGE}\\.`),
  clause(`If it is ${SIZE} or smaller, it is also grappled \\(escape DC (\\d+)\\)\\.`, (m, d) => {
    add(d, 'grappled');
    Object.assign(d, { upTo: m[1], escape: Number(m[2]) });
  }),
  clause('Until this grapple ends, the target is restrained and unable to breathe unless it can breathe water\\.', (_, d) => {
    alsoSays(d, 'cannot breathe unless in water they can');
    return d.conditions.includes('grappled') && hang(d, 'restrained');
  }),
  skip("If the saving throw is successful, the target is pushed out of the elemental's space\\."),
  // One Large or two Medium. Which of those it is stays with the DM.
  clause('The [a-z]+ can grapple one Large creature or up to two Medium or smaller creatures at (?:one|a) time(?: with Whelm)?\\.', (_, d) =>
    void (d.holds = 2)),
  clause("At the start of each of the [a-z]+'s turns, each target grappled by it takes \\d+ \\(([^)]*)\\) ([a-z]+) damage\\.", (m, d) => {
    d.harms = { dice: m[1].replace(/ /g, ''), type: m[2].toLowerCase(), at: 'start', mine: true };
    return d.conditions.includes('grappled');
  }),
  skip('A creature within 5 feet of the elemental can pull a creature or object out of it by [^.]*\\.'),
  skip('As an action, a creature within 5 feet of the elemental can pull a creature out of it by [^.]*\\.'),
  // A gold dragon's Banish. They keep their square, which is where most come back.
  clause(
    "the target has the (Incapacitated) condition and is transported to a harmless demiplane until the start of the dragon's next turn, at which point it re ?appears in an unoccupied space of the dragon's choice within \\d+ feet of the dragon\\.",
    (m, d) => {
      add(d, m[1]);
      Object.assign(d, { rooted: true, lasts: 'your next turn starts' });
      alsoSays(d, 'on another plane, out of reach');
    },
  ),
  clause('the target is cursed for 1 hour\\.', (_, d) => void (d.rounds = 600)),
  clause('Until the curse ends, the target has the (Charmed and Poisoned) conditions\\.', (m, d) => add(d, m[1])),
  clause(
    `the target must succeed on a DC (\\d+) ${ABILITY} saving throw or fall (unconscious) for (\\d+) minutes?\\. This effect ends for a creature if the creature takes damage or someone uses an action to wake it\\.`,
    (m, d) => {
      save(d, m[1], m[2]);
      add(d, m[3]);
      Object.assign(d, { rounds: Number(m[4]) * 10, onDamage: 'ends' });
    },
  ),

  // ---- what hangs on a grapple
  clause(
    'Until (?:this|the) grapple ends, (?:the (?:target|creature) (?:is restrained|has the restrained condition)' +
      "(?:, and the [a-z]+ can't [a-z]+ another target|, and the [a-z]+ can't use its [a-z]+ on another target| and can't teleport" +
      '| and takes \\d+ \\([^)]*\\) [a-z]+ damage at the start of each of its turns' +
      "|, the [a-z]+ can automatically hit the target with its tail, and the [a-z]+ can't make tail attacks against other targets)?" +
      "|the [a-z]+ can bite only the grappled creature and has advantage on attack rolls to do so|the [a-z]+ can't use its tentacles on another target)\\.",
    (m, d) => {
      if (!d.conditions.includes('grappled')) return false;
      if (/another target|other targets|only the grappled/i.test(m[0])) d.holds = 1;
      goesOn(m, d);
      if (/restrained/i.test(m[0])) return hang(d, 'restrained');
    },
  ),
  // §210: a shambling mound's Engulf. Carrying them along is the DM's.
  clause("The target is pulled into the [a-z ]+?'s space and has the (Grappled) condition \\(escape DC (\\d+)\\)\\.", (m, d) => {
    add(d, m[1]);
    d.escape = Number(m[2]);
  }),
  clause(
    `Until the grapple ends, the target has the (Blinded and Restrained) conditions, and it takes ${DAMAGE} at the start of each of its turns\\.`,
    (m, d) => {
      goesOn(m, d);
      return hang(d, m[1]);
    },
  ),
  skip('When the [a-z ]+? moves, the Grappled target moves with it, costing it no extra movement\\.'),
  clause('The [a-z ]+? can have only one creature Grappled by this action at a time\\.', (_, d) => void (d.holds = 1)),
  clause(
    "While Grappled, the target has the Restrained condition(?: and can't be targeted by the [a-z]+'s Tail)?\\.",
    (_, d) => d.conditions.includes('grappled') && hang(d, 'restrained'),
  ),
  clause(
    'The [a-z]+ has (two|ten) (?:pincers|claws|tentacles), each of which can grapple (?:only )?one target\\.',
    (m, d) => void (d.holds = COUNT[m[1].toLowerCase()]),
  ),

  // ---- saving again, and how long
  clause(
    `(?:The|A) (?:target|creature) can repeat the saving throw ${TURNS}, with disadvantage if the [a-z]+ is within line of sight, ending the effect on itself on a success\\.`,
    (_, d) => void Object.assign(d, { repeat: 'end', repeatInSight: true }),
  ),
  clause(
    `The (?:target|creature|poisoned target|frightened target) can repeat the saving throw ${TURNS}, ending the effect on itself on a success\\.`,
    repeats,
  ),
  clause(
    `A (?:creature|frightened target|target) can repeat the saving throw ${TURNS}, ending the (?:effect|frightened condition) on (?:itself|it) on a success\\.`,
    repeats,
  ),
  clause('At the end of each of its turns, the target repeats the save, ending the effect on itself on a success\\.', repeats),
  clause('After 1 minute, it succeeds automatically\\.', (_, d) => {
    if (!d.repeat) return false;
    d.rounds = 10;
  }),

  // §258: an androsphinx's second roar. No longer frightened, they can move,
  // and have nothing left to save against. They are still deaf.
  clause(
    `While Frightened, the target has the Paralyzed condition, and it repeats the save ${TURNS}, ending the effect on itself on a success\\.`,
    (_, d) => {
      if (!d.conditions.includes('frightened')) return false;
      add(d, 'paralyzed');
      Object.assign(d, { repeat: 'end', leans: { on: 'frightened', ids: ['paralyzed'] } });
    },
  ),

  // ---- what poison brings
  clause('While Poisoned, the target has the Paralyzed condition\\.', (_, d) => hang(d, 'paralyzed')),
  clause('Until this poison ends, the target is (unconscious|paralyzed)\\.', (m, d) => hang(d, m[1])),
  clause(
    `While Poisoned, the target can't regain Hit Points and takes ${DAMAGE} at the start of each of its turns, and it repeats the save ${TURNS}, ending the effect on itself on a success\\.`,
    (m, d) => {
      goesOn(m, d);
      repeats(m, d);
    },
  ),
  mending(`While (?:Poisoned|poisoned in this way), the target can't regain Hit Points(?:, and it takes ${DAMAGE} at the start of each of its turns)?\\.`),
  mending("Until this poison ends, the target can't regain Hit Points\\."),
  mending(`(?:While poisoned in this way, a target|While Poisoned, the target) takes ${DAMAGE} at the start of each of its turns\\.`),
  skip('Emptying a (?:vial|flask) of holy water on the target (?:also )?ends the effect(?: on it| early)?\\.'),
  clause("While Poisoned, the creature can take either an action or a Bonus Action on its turn, not both, and it can't take Reactions\\.", (_, d) => {
    d.noReactions = true;
    d.oneKind = true;
  }),
  skip('The poison lasts until it is removed by the lesser restoration spell or similar magic\\.'),
  skip('Another creature can use an action to shake the target awake\\.'),
  skip('While Deafened, the target also has Disadvantage on ability checks and attack rolls\\.'),

  // ---- §210: on fire, and cursed
  clause('If the target is a creature or a flammable object, it ignites\\.', (_, d) => void (d.douse = 'anyone')),
  mending(`Until a (?:creature|target) takes an action to douse the fire, the target takes ${DAMAGE} at the (?:start|end) of each of its turns\\.`),
  // The Rules Glossary has what burning is: 1d4 at the start of a turn, and an
  // action spent rolling on the ground.
  clause("If the target is a creature or a flammable object(?: that isn't being worn or carried)?, it starts burning\\.", (_, d) => {
    d.douse = 'prone';
    d.harms = { dice: '1d4', type: 'fire', at: 'start' };
  }),
  clause('it must succeed on a DC (\\d+) (Constitution) saving throw or be cursed with mummy rot\\.', (m, d) => save(d, m[1], m[2])),
  clause("The cursed target can't regain hit points, and its hit point maximum decreases by \\d+ \\(([^)]*)\\) for every 24 hours that elapse\\.", (m, d) => {
    d.noHeal = true;
    d.daily = { dice: m[1] };
  }),
  skip("If the curse reduces the target's hit point maximum to 0, the target dies, and its body turns to dust\\."),
  skip('The curse lasts until removed by the remove curse spell or other magic\\.'),
  skip('it is cursed\\.'),
  clause("While cursed, the target can't regain Hit Points, (?:its Hit Point maximum doesn't return to normal when|it gains no benefit from) finishing a Long Rest, and its Hit Point maximum decreases by \\d+ \\(([^)]*)\\) every 24 hours that elapse\\.", (m, d) => {
    d.noHeal = true;
    d.daily = { dice: m[1], back: 'rest', ...(/no benefit/.test(m[0]) ? { noRest: true as const } : {}) };
  }),
  // §254: and what is caught from a bite.
  clause(
    'it must succeed on a DC (\\d+) (Constitution) saving throw against disease or become (poisoned) until the disease is cured\\.',
    (m, d) => {
      save(d, m[1], m[2]);
      add(d, m[3]);
    },
  ),
  clause(
    'Every 24 hours that elapse, the (?:creature|target) must repeat the saving throw, reducing its hit point maximum by \\d+ \\(([^)]*)\\) on a failure\\.',
    (m, d) => {
      if (!d.save || d.dc === undefined) return false;
      d.daily = { dice: m[1], back: 'over', save: { ability: d.save, dc: d.dc } };
    },
  ),
  clause('The disease is cured on a success\\.', (_, d) => {
    if (!d.daily?.save) return false;
    d.daily.save.cures = true;
  }),
  skip("This reduction (?:to the target's hit point maximum )?lasts until the disease is cured\\."),
  skip('The (?:creature|target) dies if the disease reduces its hit point maximum to 0\\.'),
  clause('it must succeed on a DC (\\d+) (Constitution) saving throw or contract a disease\\.', (m, d) => save(d, m[1], m[2])),
  clause(
    "Until the disease is cured, the target can't regain hit points except by magical means, and the target's hit point maximum decreases by \\d+ \\(([^)]*)\\) every 24 hours\\.",
    (m, d) => {
      d.daily = { dice: m[1], back: 'over' };
      alsoSays(d, 'only magic gives them hit points back');
    },
  ),
  skip("If the target's hit point maximum drops to 0 as a result of this disease, the target dies\\."),
  clause(
    "First Failure: The target has the (Poisoned) condition\\. While Poisoned, the target's Hit Point maximum doesn't return to normal when finishing a Long Rest, and it repeats the save every 24 hours that elapse, ending the effect on itself on a success\\. Subsequent Failures: The Poisoned target's Hit Point maximum decreases by \\d+ \\(([^)]*)\\)\\.",
    (m, d) => {
      if (!d.save || d.dc === undefined) return false;
      add(d, m[1]);
      d.daily = { dice: m[2], back: 'rest', save: { ability: d.save, dc: d.dc, cures: true } };
    },
  ),
  clause(
    "Whenever the Poisoned target finishes a Long Rest, it is subjected to the following effect\\. Constitution Saving Throw: DC (\\d+)\\. Failure: The target's Hit Point maximum decreases by \\d+ \\(([^)]*)\\) and doesn't return to normal until the Poisoned condition ends on the target\\. Success: The Poisoned condition ends\\.",
    (m, d) => {
      if (!d.conditions.includes('poisoned')) return false;
      d.daily = { dice: m[2], back: 'over', save: { ability: 'con', dc: Number(m[1]), cures: true } };
    },
  ),
  skip('A creature dies and turns to dust if reduced to 0 Hit Points by this attack\\.'),

  // ---- charm
  clause(
    'Whenever the charmed target takes damage, the target can repeat the saving throw\\. On a success, the effect ends\\.',
    (_, d) => void (d.onDamage = 'saves'),
  ),
  clause(
    'The target repeats the save whenever it takes damage as well as after every 24 hours it spends at least 1 mile away from the aboleth, ending the effect on itself on a success\\.',
    (_, d) => void (d.onDamage = 'saves'),
  ),
  // Only harm from the vampire's own side asks again, which a hit does not say.
  // The dryad's is the same. §258: how long it lasts is kept to all the same.
  clause(
    "Each time the (?:vampire or the vampire's companions|dryad or its allies) do anything harmful to the target, it can repeat the saving throw, ending the effect on itself on a success\\. Otherwise, the effect lasts 24 hours or until [^.]*\\.",
    (_, d) => void Object.assign(d, { day: true, holder: 'lives' }),
  ),
  clause(
    "The charmed target is under the aboleth's control and can't take reactions, and the aboleth and the target can communicate telepathically with each other over any distance\\.",
    (_, d) => void (d.noReactions = true),
  ),
  skip('No more than once every 24 hours, the target can also repeat the saving throw when it is at least 1 mile away from the aboleth\\.'),
  skip('While Charmed, the target acts as an ally to the aboleth and is under its control while within 60 feet of it\\.'),
  skip('In addition, the aboleth and the target can communicate telepathically with each other over any distance\\.'),
  // §258: how many at a time, and who is let go for the next, is the DM's.
  skip(
    "The charmed creature regards the dryad as a trusted friend to be heeded and protected\\. Although the target isn't under the dryad's control, it takes the dryad's requests or actions in the most favorable way it can\\.",
  ),
  clause("If a target's saving throw is successful, the target is immune to the dryad's Fey Charm for the next 24 hours\\.", (_, d) =>
    void (d.once = 'saved')),
  skip('The dryad can have no more than one humanoid and up to three beasts charmed at a time\\.'),
  skip("The charmed target obeys the fiend's verbal or telepathic commands\\."),
  clause('If the target suffers any harm or receives a suicidal command, it can repeat the saving throw, ending the effect on a success\\.', (_, d) =>
    void (d.onDamage = 'saves')),
  clause(
    "If the target successfully saves against the effect, or if the effect on it ends, the target is immune to this fiend's Charm for the next 24 hours\\.",
    (_, d) => void (d.once = 'over'),
  ),
  skip('The fiend can have only one target charmed at a time\\. If it charms another, the effect on the previous target ends\\.'),
  // A harpy's song. Walking toward her, and keeping it up, are the DM's.
  clause(
    'The target has the Charmed condition until the song ends and repeats the save at the end of each of its turns\\. ' +
      'While Charmed, the target has the Incapacitated condition and ignores the Luring Song of other harpies\\. ' +
      'If the target is more than 5 feet from the harpy, the target moves on its turn toward the harpy by the most direct route[^.]*\\. ' +
      "It doesn't avoid Opportunity Attacks; however, before moving into damaging terrain [^.]* takes damage from a source other than the harpy, the target repeats the save\\. " +
      "Success: The target is immune to this harpy's Luring Song for 24 hours\\.",
    (_, d) => {
      add(d, 'charmed');
      Object.assign(d, { repeat: 'end', onDamage: 'saves', once: 'over', notOwn: true, holder: 'acts' });
      alsoSays(d, 'walks to the harpy until the song ends');
      return hang(d, 'incapacitated');
    },
  ),
  skip(
    "The charmed target regards the vampire as a trusted friend to be heeded and protected\\. Although the target isn't under the vampire's control, it takes the vampire's requests or actions in the most favorable way it can, and it is a willing target for the vampire's bit attack\\.",
  ),

  // ---- §213: a failed save that is no condition
  clause('the target takes a [−-](\\d+) penalty to AC until the end of its next turn\\.', (m, d) => {
    d.acPenalty = Number(m[1]);
    d.theirs = true;
  }),
  clause("the target's Speed is halved until the end of its next turn\\.", (_, d) => {
    d.halfSpeed = true;
    d.theirs = true;
  }),
  clause(
    "The target can't take Reactions; its Speed is halved; and it can take either an action or a Bonus Action on its turn, not both\\. This effect lasts until the end of its next turn\\.",
    (_, d) => void Object.assign(d, { noReactions: true, halfSpeed: true, theirs: true, oneKind: true }),
  ),
  clause(
    "On a failed save, (?:the creature|a target) can't use reactions, its speed is halved, and it can't make more than one attack on its turn\\.",
    (_, d) => void Object.assign(d, { noReactions: true, halfSpeed: true, oneAttack: true }),
  ),
  clause('In addition, the (?:creature|target) can (?:use|take) either an action or a bonus action on its turn(?:, but)?,? not both\\.', (_, d) =>
    void (d.oneKind = true),
  ),
  // §240: the balor's Lightning Blade.
  clause("(?:and )?the target can't take Reactions until the start of the [a-z]+'s next turn\\.", (_, d) => {
    d.noReactions = true;
    d.lasts = 'your next turn starts';
  }),
  clause('These effects last for 1 minute\\.', (_, d) => void (d.rounds = 10)),
  clause(
    '(?:The|A) (?:creature|target) can repeat the saving throw at the end of each of its turns, ending the effect on itself (?:with a successful save|on a success)\\.',
    repeats,
  ),

  // ---- once shaken off
  clause(
    "If a (?:creature|target)'s saving throw is successful or the effect ends for it, the (?:creature|target) is immune to (?:the|this) [a-z]+'s [a-z ]+? for the next 24 hours\\.",
    (_, d) => void (d.once = 'over'),
  ),
  clause(
    "If a creature's saving throw is successful, the creature is immune to the cloaker's moan for the next 24 hours\\.",
    (_, d) => void (d.once = 'saved'),
  ),
  clause('A target that succeeds on the saving throw is immune to the Dreadful Glare of all mummies [^.]* for the next 24 hours\\.', (_, d) =>
    void (d.once = 'saved')),
  clause("Success: The target is immune to this [a-z]+'s [a-z' ]+? for (?:the next )?24 hours\\.", (_, d) => void (d.once = 'saved')),

  // ---- §239: swallowed, and engulfed
  clause(`If the target is a ${SIZE} or smaller creature grappled by the [a-z ]+?, that creature is swallowed, and the grapple ends\\.`, (m, d) =>
    void Object.assign(d, { upTo: m[1], gripped: true, within: {} })),
  clause(`The [a-z]+ swallows a ${SIZE} or smaller target it is grappling\\.`, (m, d) =>
    void Object.assign(d, { upTo: m[1], gripped: true, within: {} })),
  clause(`it must succeed on a DC (\\d+) ${ABILITY} saving throw or be swallowed by the [a-z]+\\.`, (m, d) => {
    save(d, m[1], m[2]);
    d.within = {};
  }),
  clause(
    '(?:The [a-z]+ swallows the target, which is no longer Grappled|The target is swallowed(?: by the [a-z]+)?, and the Grappled condition ends|it is swallowed and no longer Grappled)\\.',
    (_, d) => void (d.within = {}),
  ),
  clause(
    '(?:While swallowed, (?:the target|the creature|a creature)|A swallowed creature|The swallowed target) ' +
      "(?:is (blinded and restrained)|has the (Blinded and Restrained|Restrained) conditions?(?: and can't teleport)?),? (?:it )?" +
      `has total cover against attacks and other effects outside the [a-z]+, and (?:it )?takes ${DAMAGE} at the start of each of (?:the [a-z]+'s|its) turns\\.`,
    (m, d) => {
      add(d, m[1] ?? m[2]);
      return digests(m, d);
    },
  ),
  clause(
    "While swallowed, the target isn't Grappled but has the (Blinded and Restrained) conditions, and it has Total Cover against attacks and other effects outside the [a-z]+\\.",
    (m, d) => {
      add(d, m[1]);
      return !!d.within;
    },
  ),
  clause(`In addition, the target takes ${DAMAGE} at the end of each of the [a-z]+'s turns\\.`, digests),
  // The frog has it down for one turn of its own, and then lets it go.
  clause(`At the end of the [a-z]+'s next turn, the swallowed target takes ${DAMAGE}\\.`, (m, d) => {
    d.lasts = 'your next turn ends';
    return digests(m, d);
  }),
  skip("If that damage doesn't kill it, the [a-z]+ disgorges it, causing it to exit Prone\\."),
  clause(
    "(?:The|A) [a-z]+ can have only one (?:target|creature) (?:swallowed|engulfed) at a time(?:, and it can't use Bite while it has a swallowed target)?\\.",
    (_, d) => void (d.holds = 1),
  ),
  clause(
    'If the [a-z]+ takes (\\d+) damage or more on a single turn from (?:the swallowed creature|a creature inside it), the [a-z]+ must succeed on a DC (\\d+) Constitution saving throw at the end of that turn or regurgitate [^.]*\\.',
    (m, d) => {
      if (!d.within) return false;
      d.within = { spit: { at: Number(m[1]), dc: Number(m[2]) } };
    },
  ),
  skip('If the [a-z]+ dies, (?:a|any) swallowed creature (?:is )?no longer [^.]*\\.'),
  skip("While swallowing the target, the [a-z]+ can't use Bite, and if the [a-z]+ dies, [^.]*\\."),
  clause(`The [a-z ]+? engulfs a ${SIZE} or smaller creature grappled by it\\.`, (m, d) => {
    add(d, 'grappled');
    // 14 is the grapple its Multiattack takes hold with, which this goes on from.
    Object.assign(d, { upTo: m[1], gripped: true, escape: 14 });
  }),
  clause(
    `The engulfed target is blinded, restrained, and unable to breathe, and it must succeed on a DC (\\d+) ${ABILITY} saving throw at the start of each of the [a-z]+'s turns or take \\d+ \\(([^)]*)\\) ([a-z]+) damage\\.`,
    (m, d) => {
      d.harms = {
        dice: m[3].replace(/ /g, ''), type: m[4].toLowerCase(), at: 'start', mine: true,
        save: { ability: SHORT[m[2].toLowerCase()], dc: Number(m[1]) },
      };
      alsoSays(d, 'cannot breathe');
      return hang(d, 'blinded') && hang(d, 'restrained');
    },
  ),
  skip('If the [a-z]+ moves, the engulfed target moves with it\\.'),

  // ---- said, and left to the stat block
  skip('Success: Half damage(?: only)?(?:, and the target is pushed \\d+ feet straight away from the bulette)?\\.'),
  skip('Success: The chain disappears\\.'),
  // Where a legendary row takes its owner afterwards is the DM's to walk.
  skip('The dragon can then fly up to half its flying speed\\.'),
  skip('The kraken then moves up to its Speed\\.'),
  skip("Failure or Success: The [a-z]+ can't take this action again until the start of its next turn\\."),
  skip("On a successful save, the target takes half the bludgeoning damage and isn't stunned\\."),
  skip('If the [a-z]+ sees its reflection in the Cone, the [a-z]+ must make this save\\.'),
  skip('If the save fails by 5 or more, the target also ages 1d4 × 10 years\\.'),
  skip('The aging effect can be reversed with a greater restoration spell, but only within 24 hours of it occurring\\.'),
  skip('If the target is killed by this damage, it is absorbed into the mouther\\.'),
  skip('The target dies if it is reduced to 0 Hit Points by this attack\\. Its body is then absorbed into the mouther, leaving only equipment behind\\.'),
];

/** Whether it does anything besides damage. */
const brings = (d: Draft): boolean =>
  d.conditions.length > 0 || !!d.attached || !!d.harms || !!d.within || !!d.noHeal || !!d.halfSpeed || !!d.acPenalty || !!d.noReactions || !!d.badSaves || !!d.badChecks || !!d.oneKind || !!d.oneThing || !!d.oneAttack || !!d.daily || !!d.sapped;

/** Every last word accounted for, or nothing. */
function consume(text: string, d: Draft): boolean {
  let rest = text;
  while (rest) {
    let found: RegExpExecArray | null = null;
    const hit = CLAUSES.find(([pattern]) => (found = pattern.exec(rest)));
    if (!hit || hit[1](found!, d) === false) return false;
    rest = rest.slice(found![0].length).trim();
  }
  return !!d.bites || !!d.drains || !!d.fells || !!d.moves || brings(d);
}

/** One spelling of the punctuation, and no full stops that are not sentences. */
export const tidy = (desc: string) => {
  const text = desc.replace(/’/g, "'").replace(/\s+/g, ' ').replace(/\bft\./g, 'ft').replace(/ \./g, '.').trim();
  return text.endsWith('.') ? text : `${text}.`;
};

const asRider = ({ save: ability, dc, bites, drains, fells, moves, concentration, ...rest }: Draft): Rider => ({
  // Where nothing is rolled the ability is never asked for.
  hold: { ...rest, save: ability ?? 'con', concentration: !!concentration },
  ...(dc === undefined ? {} : { dc }),
  ...(bites ? { bites } : {}),
  ...(drains ? { drains } : {}),
  ...(fells ? { fells } : {}),
  ...(moves ? { moves } : {}),
});

/** Whether a hold is nothing but the save that came with it, and who it is for. */
export const holdsNothing = (hold: SpellHold): boolean =>
  !hold.conditions.length && !Object.keys(hold).some((k) => !['conditions', 'save', 'concentration', 'upTo'].includes(k));

/** What hitting with this also does, or null when it is nothing this can be sure of. */
export function riderOf(ability: MonsterAbility): Rider | null {
  // §209, §230: a web, a tendril or a touch is all condition and no damage. A
  // bonus of nothing is a row that rolls no attack.
  if (ability.toHit === undefined) return null;
  const bare = !ability.damage?.length;
  if (bare && ability.toHit <= 0) return null;
  const said = tidy(ability.desc ?? '');
  const after = new RegExp(bare ? 'Hit: (.*)$' : `Hit: ${DAMAGE}(.*)$`, 'i').exec(said)?.[1];
  if (after === undefined) return null;
  const draft: Draft = { conditions: [] };
  const size = bare && new RegExp(`one ${SIZE} or smaller creature\\. Hit:`).exec(said)?.[1];
  if (size) draft.upTo = size;
  if (!consume(after.replace(/^[.,]? ?/, ''), draft)) return null;
  // Nobody repeats a save that was never given a number.
  if (draft.repeat && draft.dc === undefined) return null;
  return asRider(draft);
}

/**
 * §230: an attack roll that hurts nobody by itself, as a swing the DM can aim.
 * Only one whose words are read: a hit that did nothing would look like a miss.
 */
export function bareStrikeOf(ability: MonsterAbility): Strike | null {
  const { name, desc = '', toHit, damage } = ability;
  if (toHit === undefined || damage?.length || !riderOf(ability)) return null;
  const range = rangeOf(desc);
  return { label: name, toHit, damage: [], ...(range ? { range } : {}) };
}

/** Who a save attack's own target line leaves out. False when it says something unread. */
function targeting(said: string, d: Draft): boolean {
  // What happens to their belongings does not say who is spared.
  const targets = said.replace(" and each object that isn't being worn or carried", '');
  const left = /isn't an? (undead|demon|aberration)\b|non-(undead)\b|\((demon)s succeed automatically\)/i.exec(targets);
  if (left) d.spares = [(left[1] ?? left[2] ?? left[3]).toLowerCase()];
  else if (/isn't|other than|succeed automatically/i.test(targets)) return false;
  if (/\bhumanoid\b/i.test(targets)) {
    // §258: a harpy sings to giants too, and a dryad charms beasts.
    d.only = /giant/i.test(targets) ? 'humanoid or giant' : /beast/i.test(targets) ? 'humanoid or beast' : 'humanoid';
  }
  const size = new RegExp(`${SIZE} or smaller`).exec(targets)?.[1];
  if (size) d.upTo = size;
  // §239: only what it has hold of, and only as many as it has room for.
  const room = /can have (?:only|up to) (one|two|three|four|six) creatures? swallowed at a time/i.exec(targets)?.[1];
  if (room) Object.assign(d, { gripped: true, holds: COUNT[room.toLowerCase()] });
  return true;
}

/** A save that is about who walks where, which no button resolves. */
const GROUND = /whenever|starts? (?:its|their) turn|\benters?\b|subjected|\bif\b/i;

/**
 * §254: a gelatinous cube's Engulf. It is about who the cube walks over, so the
 * DM walks it and then names them. What it does to each is all here.
 */
function cubeOf(ability: MonsterAbility): Required<Rider> | null {
  const said = tidy(ability.desc ?? '');
  if (!ability.save || !/^The cube moves up to its speed\b/i.test(said)) return null;
  const [, dice] = /takes \d+ \(([^)]*)\) acid damage at the start of each of the cube's turns/i.exec(said) ?? [];
  const [, dc, skill] = /DC (\d+) Strength( \(Athletics\))? check/.exec(said) ?? [];
  // One number does for the save and for the way out, as it does in both books.
  if (!dice || Number(dc) !== ability.save.dc) return null;
  return asRider({
    conditions: ['restrained'], save: ability.save.ability as Ability, dc: ability.save.dc,
    upTo: 'Large', holds: 4, within: { cube: true }, also: 'cannot breathe',
    harms: { dice: dice.replace(/ /g, ''), type: 'acid', at: 'start', mine: true },
    tear: skill ? 'athletics' : 'str',
  }) as Required<Rider>;
}

/**
 * The condition a save attack puts on whoever fails, with the DC its own words
 * give. Null when it has none, or when the words and the data disagree.
 */
export function saveRiderOf(ability: MonsterAbility): Required<Rider> | null {
  if (!ability.save || ability.toHit !== undefined) return null;
  const cube = cubeOf(ability);
  if (cube) return cube;
  const sentences = tidy(ability.desc ?? '').split(/(?<=\.) (?=[A-Z])/);
  const draft: Draft = { conditions: [] };
  const newer = sentences.findIndex((s) => new RegExp(`^${ABILITY} Saving Throw: DC`).test(s));
  const at = newer >= 0 ? newer : sentences.findIndex((s) => /\bmust (?:succeed on|make) a DC \d+/.test(s));
  if (at < 0) return null;
  const before = sentences.slice(0, at).join(' ');
  if (GROUND.test(before)) return null;
  // §258: a 2024 harpy concentrates on her song, and so can be made to stop.
  if (/Concentration ends on it\b/.test(before)) draft.concentration = true;
  let rest = sentences.slice(at).join(' ');

  if (newer >= 0) {
    const head = new RegExp(`^${ABILITY} Saving Throw: DC (\\d+), ([^.]*)\\. `).exec(rest);
    if (!head || !targeting(head[3], draft)) return null;
    save(draft, head[2], head[1]);
    rest = rest.slice(head[0].length);
  } else if (/^(?:Each|One)\b/.test(rest)) {
    // "Each creature within 60 feet ... must succeed on a DC 13 ... or ..."
    const head = /^(?:Each|One) ([^.]*?) (?=must (?:succeed on|make) a DC)/.exec(rest);
    if (!head || !targeting(head[1], draft)) return null;
    rest = `the target ${rest.slice(head[0].length)}`;
    const bare = new RegExp(`^the target must (?:succeed on|make) a DC (\\d+) ${ABILITY} saving throw(?: against this magic)?\\. `).exec(rest);
    if (bare) {
      save(draft, bare[1], bare[2]);
      rest = rest.slice(bare[0].length);
    }
  } else {
    // "The mummy targets one creature ... If the target can see the mummy, it must ..."
    const aimed = before.indexOf('targets one');
    if (aimed >= 0 && !targeting(before.slice(aimed), draft)) return null;
    rest = rest.replace(/^If the target can see (?:the [a-z ]+?|her|it), /i, '');
  }

  if (!consume(rest, draft)) return null;
  // §230: a breath's damage is on the ability already, and is rolled from there.
  delete draft.bites;
  if (!draft.drains && !brings(draft)) return null;
  if (draft.dc !== ability.save.dc || draft.save !== ability.save.ability) return null;
  return asRider(draft) as Required<Rider>;
}

/** §261: two of these on the one target, and what they bring between them. */
export interface Pair {
  label: string;
  /** In order. The second is for somebody the first has hold of. */
  holds: { label: string; hold: SpellHold }[];
}

/**
 * §261: "If both attacks hit a Medium or smaller target, the target is
 * grappled (escape DC 14), and the shambling mound uses its Engulf on it."
 * It is the Multiattack that says so, and neither of the attacks.
 */
export function pairOf(monster: Pick<Monster, 'actions'>): Pair | null {
  const all = monster.actions.find((a) => a.multiattack?.length);
  const twice = all?.multiattack?.find((part) => part.count === 2);
  const [, size, dc, then] = new RegExp(
    `If both attacks hit a ${SIZE} or smaller target, the target is grappled \\(escape DC (\\d+)\\), and the [a-z ]+ uses its ([A-Z][a-z]+) on it\\.$`,
  ).exec(tidy(all?.desc ?? '')) ?? [];
  const ability = monster.actions.find((a) => a.name === then);
  const hold = ability && sureHoldOf(ability);
  if (!twice || !hold) return null;
  const grip: SpellHold = { conditions: ['grappled'], escape: Number(dc), upTo: size, save: 'str', concentration: false };
  return { label: twice.name, holds: [{ label: twice.name, hold: grip }, { label: then, hold }] };
}

/** §239: what is done to somebody already held, with nothing rolled at all: a
    2024 toad's Swallow, a 2014 shambling mound's Engulf. */
export function sureHoldOf(ability: MonsterAbility): SpellHold | null {
  if (ability.save || ability.toHit !== undefined) return null;
  const draft: Draft = { conditions: [] };
  return consume(tidy(ability.desc ?? ''), draft) && draft.gripped ? asRider(draft).hold : null;
}
