/**
 * §246: the 5.1 Multiattacks the source gives only as a sentence.
 *
 * Thirty-five of the 148 have no list of parts, so each of these is the
 * block's own sentence written out by hand: every round it allows, the usual
 * one first, as `[attack, count]`.
 *
 * What is left out stays the DM's: a breath or a Swallow in place of a bite, a
 * wyvern's claws "while flying", a kraken's Fling, the lamia's Intoxicating
 * Touch, the chuul's tentacles, and a vampire's bite, which wants somebody
 * already held. A violet fungus makes 1d4 attacks, and no round says that.
 * A hydra has as many bites as heads: five, until somebody cuts one off.
 */
export const ROUNDS_2014 = {
  'bandit-captain': [[['Scimitar', 2], ['Dagger', 1]], [['Dagger', 2]]],
  'barbed-devil': [[['Tail', 1], ['Claw', 2]], [['Hurl Flame', 2]]],
  centaur: [[['Pike', 1], ['Hooves', 1]], [['Longbow', 2]]],
  chimera: [[['Bite', 1], ['Horns', 1], ['Claws', 1]]],
  chuul: [[['Pincer', 2]]],
  'dragon-turtle': [[['Bite', 1], ['Claw', 2]], [['Bite', 1], ['Tail', 1]]],
  drider: [
    [['Longsword', 3]], [['Longbow', 3]],
    [['Bite', 1], ['Longsword', 2]], [['Bite', 1], ['Longbow', 2]],
  ],
  efreeti: [[['Scimitar', 2]], [['Hurl Flame', 2]]],
  erinyes: [[['Longsword', 3]], [['Longbow', 3]]],
  glabrezu: [[['Pincer', 2], ['Fist', 2]]],
  gladiator: [[['Spear', 3]], [['Spear', 2], ['Shield Bash', 1]]],
  'horned-devil': [[['Fork', 2], ['Tail', 1]], [['Hurl Flame', 3]]],
  hydra: [[['Bite', 5]]],
  'iron-golem': [[['Sword', 2]], [['Slam', 2]]],
  kraken: [[['Tentacle', 3]]],
  lamia: [[['Claws', 1], ['Dagger', 1]]],
  lizardfolk: [[['Heavy Club', 1], ['Bite', 1]], [['Heavy Club', 1], ['Spiked Shield', 1]]],
  manticore: [[['Bite', 1], ['Claw', 2]], [['Tail Spike', 3]]],
  medusa: [[['Snake Hair', 1], ['Shortsword', 2]], [['Longbow', 2]]],
  merrow: [[['Bite', 1], ['Claws', 1]], [['Bite', 1], ['Harpoon', 1]]],
  oni: [[['Glaive', 2]], [['Claw (Oni Form Only)', 2]]],
  sahuagin: [[['Bite', 1], ['Claws', 1]], [['Bite', 1], ['Spear', 1]]],
  scout: [[['Shortsword', 2]], [['Longbow', 2]]],
  tarrasque: [[['Bite', 1], ['Claw', 2], ['Horns', 1], ['Tail', 1]]],
  'vampire-spawn': [[['Claws', 2]]],
  'vampire-vampire': [[['Unarmed Strike', 2]]],
  'werebear-hybrid': [[['Claw', 2]], [['Greataxe', 2]]],
  'wereboar-hybrid': [[['Maul', 2]], [['Maul', 1], ['Tusks', 1]]],
  'wererat-human': [[['Shortsword', 2]], [['Hand Crossbow', 2]]],
  'wererat-hybrid': [[['Shortsword', 2]], [['Hand Crossbow', 2]], [['Bite', 1], ['Shortsword', 1]]],
  'weretiger-human': [[['Scimitar', 2]], [['Longbow', 2]]],
  'weretiger-hybrid': [[['Scimitar', 2]], [['Longbow', 2]], [['Claw', 2]]],
  wight: [[['Longsword', 2]], [['Longbow', 2]], [['Life Drain', 1], ['Longsword', 1]]],
  wyvern: [[['Bite', 1], ['Stinger', 1]]],
};

/** Those rounds, on the action that says them. */
export function withRounds2014(id, action) {
  const rounds = ROUNDS_2014[id]?.map((parts) => parts.map(([name, count]) => ({ name, count })));
  if (!rounds || action.name !== 'Multiattack' || action.multiattack) return action;
  const [multiattack, ...multiattackOr] = rounds;
  return { ...action, multiattack, ...(multiattackOr.length ? { multiattackOr } : {}) };
}
