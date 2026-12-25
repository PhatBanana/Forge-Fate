import type { MonsterAbility } from '../data/monsters';
import { DAMAGE_TYPES } from './defences';
import { rangeOf } from './strikes';
import type { Strike } from './strikes';

/** §209: a web as a thing to hit, which is how anybody gets out of a 2024 one. */
export interface Web {
  ac: number;
  /** What is left of it. */
  hp: number;
  immune: string[];
  vulnerable: string[];
}

const typesAfter = (desc: string, word: RegExp): string[] => {
  const said = word.exec(desc)?.[1].toLowerCase() ?? '';
  return DAMAGE_TYPES.filter((type) => said.includes(type));
};

/** "AC 10; HP 5; Vulnerability to Fire damage; Immunity to ...", in any of the
    three ways the two books write it. */
export function webOf(desc: string): Web | null {
  const ac = /\bAC (\d+)/.exec(desc)?.[1];
  const hp = /\bhp (\d+)/i.exec(desc)?.[1] ?? /\b(\d+) hit points/i.exec(desc)?.[1];
  if (!ac || !hp) return null;
  return {
    ac: Number(ac),
    hp: Number(hp),
    immune: typesAfter(desc, /immun(?:e|ity) to ([^.;)]+)/i),
    vulnerable: typesAfter(desc, /vulnerab(?:le|ility) to (\w+)/i),
  };
}

/**
 * A 2014 web, which is an attack roll that hurts nobody.
 *
 * Apart from `strikeOf` on purpose: everything that asks that for a monster's
 * swings is asking what it does each round, and this is neither damage nor
 * something it has every round.
 */
export function webStrikeOf(ability: MonsterAbility): Strike | null {
  const { name, desc = '', toHit, damage } = ability;
  if (toHit === undefined || damage?.length || !/restrained by webbing/i.test(desc)) return null;
  const range = rangeOf(desc);
  return { label: name, toHit, damage: [], ...(range ? { range } : {}) };
}
