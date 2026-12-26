import type { Monster } from '../data/monsters';
import type { Strike } from './strikes';

/**
 * §256: what running at somebody adds to the hit.
 *
 * 2014 keeps it in a trait that names the attack. 2024 puts it in the attack's
 * own Hit text, and asks for no save.
 */
export interface Charge {
  /** The trait's name, or plain "Charge" where the book gives it none. */
  name: string;
  /** Feet run straight at them. */
  feet: number;
  /** Rolled as well. A block that names no type means the blow's own. */
  extra?: { dice: string; type?: string };
  /** Rolled in place of the usual dice: a 2024 goat and giant seahorse. */
  instead?: { dice: string; type: string };
  prone?: true;
  /** Strength, to stay up. None in 2024. */
  dc?: number;
  /** Feet they go back when the save fails. */
  push?: number;
  /** The largest size any of it works on. */
  upTo?: string;
  /** One more attack it may make at them, in the book's words. */
  more?: string;
  /** ...and only if they are on the ground. */
  moreIfProne?: true;
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').replace(/[’]/g, "'").trim();
const bare = (dice: string) => dice.replace(/ /g, '');
/** "tusk" is the Tusks, and "claw" the Claws. */
const alike = (a: string, b: string) => a.toLowerCase().replace(/s$/, '') === b.toLowerCase().replace(/s$/, '');

const TRAIT = /^If the [\w-]+(?: \w+)? moves at least (\d+) (?:ft\.|feet) straight toward a (?:target|creature) and then hits it with (?:an?|its) (\w+)(?: attack)? on the same turn, (.*)$/;
const EXTRA = /^the target takes an extra \d+ \(([^)]+)\) (?:(\w+) )?damage\. ?/;
const SAVE = /^(?:If the target is a creature, it|that target) must succeed on a DC (\d+) Strength saving throw or be (?:pushed up to (\d+) (?:ft\.|feet) away and )?knocked prone\. ?/;
const AGAIN = /^If the target is prone, the [\w-]+ can make ((?:one|another) .* as a bonus action)\.$/;

const RUN = /^(?:.*?\. )If (?:the )?target is (?:an? )?(\w+) or smaller(?: creature)? and the [\w-]+ moved (\d+)\+ feet straight toward it immediately before the hit, the target (?:takes an extra \d+ \(([^)]+)\) (\w+) damage and )?has the Prone condition(?:, and the [\w-]+ can make (one \w+ attack against it))?\.$/;
const INSTEAD = /, or \d+ \(([^)]+)\) (\w+) damage if the [\w-]+ moved (\d+)\+ feet straight toward the target immediately before the hit\.$/;

/** What this trait says, or null when any of it goes unread. */
function traitCharge(name: string, desc: string, label: string): Charge | null {
  const said = TRAIT.exec(tidy(desc));
  if (!said || !alike(said[2], label)) return null;
  let rest = said[3];
  const take = (what: RegExp) => {
    const found = what.exec(rest);
    if (found) rest = rest.slice(found[0].length);
    return found;
  };
  const extra = take(EXTRA);
  const save = take(SAVE);
  const again = take(AGAIN);
  if (rest || (!extra && !save)) return null;
  return {
    name: name.replace(/ \(.*$/, ''),
    feet: Number(said[1]),
    ...(extra ? { extra: { dice: bare(extra[1]), ...(extra[2] ? { type: extra[2].toLowerCase() } : {}) } } : {}),
    ...(save ? { prone: true as const, dc: Number(save[1]) } : {}),
    ...(save?.[2] ? { push: Number(save[2]) } : {}),
    ...(again ? { more: again[1], moreIfProne: true as const } : {}),
  };
}

/** What a run-up adds to this one of its attacks. */
export function chargeOf(monster: Monster, label: string): Charge | null {
  for (const { name, desc } of monster.traits) {
    const charge = traitCharge(name, desc ?? '', label);
    if (charge) return charge;
  }
  const said = tidy(monster.actions.find((a) => a.name === label)?.desc ?? '');
  const other = INSTEAD.exec(said);
  if (other) return { name: 'Charge', feet: Number(other[3]), instead: { dice: bare(other[1]), type: other[2].toLowerCase() } };
  const run = RUN.exec(said);
  if (!run) return null;
  return {
    name: 'Charge',
    feet: Number(run[2]),
    upTo: run[1].toLowerCase(),
    ...(run[3] ? { extra: { dice: bare(run[3]), type: run[4].toLowerCase() } } : {}),
    prone: true,
    ...(run[5] ? { more: run[5] } : {}),
  };
}

/** The blow's dice with the run behind it, and which of them it changed. */
export function chargedDice(damage: Strike['damage'], charge: Charge): { damage: Strike['damage']; at: number } {
  if (charge.instead) return { damage: [charge.instead, ...damage.slice(1)], at: 0 };
  const { extra } = charge;
  if (!extra) return { damage, at: -1 };
  const type = extra.type ?? damage[0]?.type ?? 'bludgeoning';
  const at = damage.findIndex((part) => part.type.toLowerCase() === type);
  if (at < 0) return { damage: [...damage, { dice: extra.dice, type }], at: damage.length };
  return { damage: damage.map((part, i) => (i === at ? { ...part, dice: `${part.dice}+${extra.dice}` } : part)), at };
}

type Spot = { x: number; y: number };
const apart = (a: Spot, b: Spot) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * Whether the end of this walk was a run of so many feet straight at them.
 *
 * On squares a straight line is seldom one, and the path finder may take its
 * diagonals first. So it asks where the run began and where it ended: every
 * step has to have brought them one square nearer, and the last square has to
 * lie within a square of the line between the two of them.
 */
export function ranAt(trail: readonly Spot[], target: Spot, feet: number): boolean {
  const end = trail.at(-1);
  if (!end) return false;
  const far = apart(end, target);
  return trail.some((from, i) => {
    const steps = trail.length - 1 - i;
    if (steps < 1 || steps * 5 < feet || apart(from, target) - far !== steps) return false;
    const [dx, dy] = [target.x - from.x, target.y - from.y];
    return Math.abs(dx * (end.y - from.y) - dy * (end.x - from.x)) <= Math.hypot(dx, dy);
  });
}
