/**
 * §258: the state somebody has to be in before a monster may use something on
 * them: "one prone creature", "one creature grappled by the roper". Only the
 * words that choose the target are read, so what an ability leaves behind is
 * never taken for what it needs.
 */
import type { Monster } from '../data/monsters';
import { tidy } from './monsterHolds';

export interface Wants {
  /** Any one of these will do, whoever is behind it. */
  any: string[];
  /** Any one of these, but it has to be this monster's own doing. */
  mine: string[];
  /** A creature that lets it happen will do too, which only the table knows. */
  willing?: true;
}

const COND = '(?:blinded|charmed|frightened|grappled|incapacitated|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious)';
const words = (said: string): string[] => (said.toLowerCase().match(new RegExp(COND, 'g')) ?? []);

/** The part of a description that says who it is for. */
const headOf = (desc: string): string => {
  const text = tidy(desc);
  // "Dexterity Saving Throw: DC 13, one creature ..." and the attack's "Hit:".
  return text.split(/\bHit:|\b(?:Failure|First Failure):/)[0].split(/\. (?=[A-Z])/).slice(0, 2).join('. ');
};

export function wantsOf(desc: string): Wants | undefined {
  const head = headOf(desc);
  const any = new Set<string>();
  const mine = new Set<string>();
  const willing = /\bor a willing creature|\bone (?:willing creature|creature (?:within \d+ (?:feet|ft) )?that is willing)/i.test(head);
  const plain = new RegExp(`\\bone (${COND}) (?:creature|target)`, 'i').exec(head);
  if (plain) any.add(plain[1].toLowerCase());
  const by = new RegExp(
    `\\b(?:one|a|each) (?:creature|target)(?: within \\d+ (?:feet|ft)(?: of (?:itself|it|the [a-z ]+?))?)?,?(?: that is)? (${COND}(?:(?:,| or|, or) ${COND})*) by (?:the|it|its)\\b`, 'i',
  ).exec(head);
  if (by) for (const c of words(by[1])) mine.add(c);
  // The 2014 otyugh "slams creatures grappled by it into each other".
  const all = new RegExp(`\\bcreatures (${COND}) by (?:the|it)\\b`, 'i').exec(head);
  if (all) mine.add(all[1].toLowerCase());
  const has = new RegExp(
    `\\b(?:one|a) creature(?: within \\d+ (?:feet|ft)(?: of (?:itself|it|the [a-z ]+?))?)? (?:that is willing or )?that has the ((?:${COND}|,| or| )+) condition`, 'i',
  ).exec(head);
  if (has) for (const c of words(has[1])) any.add(c);
  // The 2014 vampire's bite: "one willing creature, or a creature that is
  // grappled by the vampire, incapacitated, or restrained".
  const bite = /or a creature that is grappled by the [a-z ]+, incapacitated,? or restrained/i.test(head);
  if (bite) {
    mine.add('grappled');
    any.add('incapacitated').add('restrained');
  }
  if (!any.size && !mine.size) return undefined;
  return { any: [...any], mine: [...mine], ...(willing ? { willing } : {}) };
}

/**
 * §258: an attack that is easier on somebody the monster already has hold of,
 * and the mimic's, which bites harder as well.
 */
export function gripOf(monster: Monster, desc: string): { dice?: string } | undefined {
  const text = tidy(desc);
  const [, dice] = /\bor \d+ \(([^)]+)\) \w+ damage if the target is Grappled by the/i.exec(text) ?? [];
  const easier = /\(with Advantage if the target is Grappled by the [a-z ]+\)/i.test(text)
    || monster.traits.some((t) => /has advantage on attack rolls against any creature grappled by it/i.test(t.desc));
  return easier || dice ? { ...(dice ? { dice: dice.replace(/ /g, '') } : {}) } : undefined;
}
