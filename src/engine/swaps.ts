import type { Monster } from '../data/monsters';

/**
 * §246: what a Multiattack allows besides attacks.
 *
 * "It can replace one attack with a use of Spellcasting to cast Scorching Ray."
 * "The behir makes one Bite attack and uses Constrict." The rounds themselves
 * are data (`routinesFor`), and these are the half of the sentence that is not.
 * By itself and not in `strikes.ts`, which a first visit downloads.
 */
export interface Swap {
  /** How many attacks it costs. None, when the use comes on top of them. */
  drop: number;
  /** Which attacks it may cost, where the block says. */
  from?: string[];
  /** Any one of these. `spell` is the one a list of them is good for here. */
  uses: { ability: string; spell?: string }[];
}

/** "Entangling Rope (Requires Magic Rope)" is "Entangling Rope" in the sentence. */
const bare = (name: string) => name.replace(/ \(.*$/, '');
const COUNT: Record<string, number> = { one: 1, any: 1, two: 2 };

export function swapsOf(monster: Pick<Monster, 'actions'>): Swap[] {
  const multi = monster.actions.find((a) => a.name.startsWith('Multiattack'));
  if (!multi) return [];
  const others = monster.actions.filter((a) => a !== multi);
  const usesIn = (clause: string): Swap['uses'] =>
    others.filter((a) => a.toHit === undefined).flatMap((a) => {
      const name = bare(a.name);
      if (name === 'Spellcasting') {
        if (!clause.includes(name)) return [];
        const spell = /Spellcasting to cast (.+?)(?: \(| or |,|$)/.exec(clause)?.[1];
        return [{ ability: a.name, ...(spell ? { spell } : {}) }];
      }
      return clause.includes(name) || (/ Breath$/.test(name) && /\bthe breath\b/.test(clause)) ? [{ ability: a.name }] : [];
    });
  const attacksIn = (clause: string) =>
    others.filter((a) => a.toHit !== undefined && clause.toLowerCase().includes(bare(a.name).toLowerCase())).map((a) => a.name);

  const { desc } = multi;
  const found: Swap[] = [];
  const also = /\b(?:and|it) (?:can )?uses? ([^.]+)\./i.exec(desc)?.[1];
  if (also && !/\b(?:in place|instead) of\b/.test(also)) found.push({ drop: 0, uses: usesIn(also) });
  // §252: the 2014 dragons and mummies say it first. "It can use its Frightful
  // Presence. It then makes three attacks."
  const first = /^The [\w -]+? (?:can use|uses) (?:its )?([\w -]+?)(?: if it can)?(?:\. It then makes| and makes)/.exec(desc)?.[1];
  if (first) found.push({ drop: 0, uses: usesIn(first) });
  const any = /can replace (one|two|any) attacks? with a use of ([^.]+)\./.exec(desc);
  if (any) found.push({ drop: COUNT[any[1]], uses: usesIn(any[2]) });
  const that = /can replace the ([\w ]+?) attack with a use of ([^.]+)\./.exec(desc) ?? null;
  if (that) found.push({ drop: 1, from: attacksIn(that[1]), uses: usesIn(that[2]) });
  // The 2014 chimera: "it can use the breath in place of its bite or horns".
  const place = /can use ([^.]+?) in place of ([^.]+)\./.exec(desc);
  if (place) found.push({ drop: 1, from: attacksIn(place[2]), uses: usesIn(place[1]) });
  return found.filter((s) => s.uses.length && (!s.from || s.from.length));
}
