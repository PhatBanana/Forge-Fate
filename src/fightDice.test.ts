import { describe, expect, it } from 'vitest';
import { noteDice, signDice, takeDice } from './fightDice';

const d20 = (rolls: number[], kept: number, total = kept) => ({ rolls, kept, total });
const roll = (die: number, values: number[], total: number) => ({ groups: [{ die, values, sign: 1 as const }], total }) as never;

describe('§226: the dice behind a change', () => {
  it('hands over what was rolled, once', () => {
    noteDice('g', 'Bite to hit', d20([12], 12, 16));
    noteDice('g', 'Bite damage', roll(6, [3, 4], 9));
    expect(takeDice()).toEqual([
      { who: 'g', what: 'Bite to hit', dice: [{ sides: 20, value: 12 }], total: 16 },
      { who: 'g', what: 'Bite damage', dice: [{ sides: 6, value: 3 }, { sides: 6, value: 4 }], total: 9 },
    ]);
    expect(takeDice()).toEqual([]);
  });

  it('marks the d20 that advantage dropped, and only one of two alike', () => {
    noteDice('g', 'a', d20([4, 17], 17));
    noteDice('g', 'b', d20([9, 9], 9));
    expect(takeDice().map((p) => p.dice.map((d) => !!d.out))).toEqual([[true, false], [false, true]]);
  });

  it('puts two kinds of damage from one blow together', () => {
    noteDice('g', 'Bite damage', roll(6, [3], 5));
    noteDice('g', 'Bite damage', roll(8, [7], 7), true);
    noteDice('h', 'Bite damage', roll(8, [1], 1), true);
    expect(takeDice()).toMatchObject([{ who: 'g', total: 12, dice: [{ sides: 6 }, { sides: 8 }] }, { who: 'h', total: 1 }]);
  });

  it('has nothing to show for flat damage or a die no table has', () => {
    noteDice('g', 'a', { groups: [], total: 4 });
    noteDice('g', 'b', roll(3, [2], 2));
    expect(takeDice()).toEqual([]);
  });

  it('signs a card that does not know whose it is', () => {
    noteDice(undefined, 'a', d20([5], 5));
    noteDice('g', 'b', d20([6], 6));
    signDice('w');
    expect(takeDice().map((p) => p.who)).toEqual(['w', 'g']);
  });

  it('forgets a roll nobody kept before the next change', async () => {
    noteDice('g', 'a', d20([5], 5));
    await Promise.resolve();
    expect(takeDice()).toEqual([]);
    noteDice('g', 'b', d20([6], 6));
    expect(takeDice()).toHaveLength(1);
  });
});
