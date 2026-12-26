import type { BuildContext } from './character';
import type { OnceATurn } from './strikes';

/**
 * §244: the dice this app's own classes carry, as their records have them.
 *
 * A Reckoner and a Harrier name somebody first, and the first hit on that one
 * each turn adds the die. An Adept spends a psi die once the hit is in, so that
 * one is offered afterwards like a smite.
 */

export type CallKind = 'reckoning' | 'quarry';
/** What makes the die bigger: one more, or twice as many. */
export type Grow = 'debt' | 'large' | 'bloodied' | 'first' | 'passing';

type Who = Pick<BuildContext, 'slices' | 'features'>;

const has = (who: Who, name: string) => who.features.some((f) => f.name === name);

/** The class table's dice at this level. */
function tabled({ slices }: Who, classId: string): { dice: number; die: number } | null {
  const slice = slices.find((s) => s.klass.id === classId);
  const rider = slice?.klass.oncePerTurn;
  const dice = rider?.byLevel.filter((step) => slice!.entry.level >= step.level).at(-1)?.count;
  return rider && dice ? { dice, die: rider.die } : null;
}

export const PSIONIC = 'Psionic Strike';
export const psionicDice = (who: Who) => (has(who, PSIONIC) ? tabled(who, 'adept') : null);

/** How many they may hold at once, or 0 for somebody who names nobody. */
export function callLimit(who: Who, kind: CallKind): number {
  if (kind === 'reckoning') return !has(who, 'Reckonings') ? 0 : has(who, 'Settled') ? 3 : has(who, 'Double Entry') ? 2 : 1;
  return !has(who, 'Quarry') ? 0 : has(who, 'Kill Order') ? 3 : has(who, 'Two Trails') ? 2 : 1;
}

export function calledDice(who: Who): OnceATurn[] {
  const out: OnceATurn[] = [];
  const add = (call: CallKind, classId: string, name: string, grows: [string, Grow][], types?: string[]) => {
    const die = callLimit(who, call) && tabled(who, classId);
    if (!die) return;
    const by = grows.filter(([feature]) => has(who, feature)).map(([, grow]) => grow);
    out.push({
      name, dice: `${die.dice}d${die.die}`, call,
      ...(by.length ? { grows: by } : {}),
      ...(types ? { types } : {}),
    });
  };
  add('reckoning', 'reckoner', 'Reckoning', [['Running a Debt', 'debt']],
    has(who, 'Red Ink') ? ['necrotic'] : has(who, 'Kindling') ? ['fire'] : undefined);
  add('quarry', 'harrier', 'Quarry', [['Bring It Down', 'large'], ['First Shot', 'first'], ['The End Of It', 'bloodied'], ['Passing Strike', 'passing']]);
  return out;
}

/** One more die for each that adds one, and then twice as many for each that doubles. */
export function grown(dice: string, now: readonly Grow[]): string {
  const [count, die] = dice.split('d').map(Number);
  const more = now.filter((g) => g === 'debt' || g === 'large' || g === 'passing').length;
  return `${(count + more) * 2 ** (now.length - more)}d${die}`;
}
