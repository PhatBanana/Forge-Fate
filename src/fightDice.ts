import { TABLE_DICE } from './engine/dice';
import type { D20Result, RollResult } from './engine/dice';
import type { ThrownDie } from './tableTalk';

/**
 * §226: the dice behind what is being written, so the table can see them.
 *
 * An attack is worked out a dozen calls deep and all it hands back is the
 * fight as it now stands. Rather than thread a list through every one of
 * them, whoever rolls also writes it down here, and the one place that keeps
 * the change picks the list up. All of that happens in a single turn of the
 * browser's loop. Anything still here after it belonged to a change nobody
 * kept, and is thrown out before it can be taken for the next one's.
 */
export interface Noted {
  /** A combatant's id or a roster entry's. Nobody named is the DM. */
  who?: string;
  what: string;
  dice: ThrownDie[];
  total: number;
}

let book: Noted[] = [];
let sweeping = false;

type Rolled = Pick<D20Result, 'rolls' | 'kept' | 'total'> | Pick<RollResult, 'groups' | 'total'>;

const diceIn = (result: Rolled): ThrownDie[] => {
  if ('groups' in result) {
    return result.groups
      .filter((g) => (TABLE_DICE as readonly number[]).includes(g.die))
      .flatMap((g) => g.values.map((value) => ({ sides: g.die, value })));
  }
  // Two alike under advantage: the first counted, as `rollD20` has it.
  const counted = result.rolls.indexOf(result.kept);
  return result.rolls.map((value, i) => ({ sides: 20, value, ...(i === counted ? {} : { out: true as const }) }));
};

/** `more` adds to the roll just noted, for a blow that deals two kinds. */
export function noteDice(who: string | undefined, what: string, result: Rolled, more = false): void {
  const dice = diceIn(result);
  if (!dice.length) return;
  const last = book[book.length - 1];
  if (more && last?.who === who && last?.what === what) {
    last.dice.push(...dice);
    last.total += result.total;
  } else book.push({ ...(who === undefined ? {} : { who }), what, dice, total: result.total });
  if (sweeping) return;
  sweeping = true;
  queueMicrotask(() => {
    sweeping = false;
    book = [];
  });
}

/** Whose card it was, for dice rolled by a card that does not know. */
export function signDice(who: string): void {
  book = book.map((part) => (part.who === undefined ? { ...part, who } : part));
}

/** What has been rolled since the last time this was asked. */
export function takeDice(): Noted[] {
  const taken = book;
  book = [];
  return taken;
}
