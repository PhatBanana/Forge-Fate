import { describe, expect, it } from 'vitest';
import { answered, answersOf, forSeats, openQuestions, readQuestions, whyNot } from './seatReactions';
import type { HeldWalk } from './seatReactions';
import { isActAsk } from './seatTurn';

/** §196. Two people a goblin is walking away from. */
const held: HeldWalk = {
  turn: '2:gob',
  moverId: 'gob',
  from: { x: 3, y: 2 },
  to: { x: 9, y: 2 },
  questions: [
    { id: 'q1', rosterId: 'c0', combatantId: 'k0', when: 'leaves', who: 'Goblin', with: 'Longsword' },
    { id: 'q2', rosterId: 'c1', combatantId: 'k1', when: 'leaves', with: 'Dagger' },
  ],
};
const now = { turn: '2:gob', at: { x: 3, y: 2 }, able: new Set(['k0', 'k1']) };

describe('a walk held for an answer', () => {
  it('waits for everybody it was put to, and keeps the first answer', () => {
    expect(openQuestions(held, now)!.map((q) => q.id)).toEqual(['q1', 'q2']);
    const one = answered(held, 'q1', false);
    expect(openQuestions(one, now)!.map((q) => q.id)).toEqual(['q2']);
    const both = answered(answered(one, 'q1', true), 'q2', true);
    expect(openQuestions(both, now)).toEqual([]);
    expect([...answersOf(both)]).toEqual([['k0', false], ['k1', true]]);
  });

  it('is off when the turn or the mover has moved on', () => {
    expect(openQuestions(held, { ...now, turn: '2:k0' })).toBeNull();
    expect(openQuestions(held, { ...now, at: { x: 4, y: 2 } })).toBeNull();
    expect(openQuestions(held, { ...now, at: undefined })).toBeNull();
  });

  it('stops waiting on somebody who can no longer react', () => {
    expect(openQuestions(held, { ...now, able: new Set(['k1']) })!.map((q) => q.id)).toEqual(['q2']);
  });

  it('says why an answer cannot be taken', () => {
    const open = openQuestions(held, now);
    expect(whyNot(held, open, 'q1', 'c0')).toBeNull();
    expect(whyNot(held, open, 'gone', 'c0')).toBe('That moment has passed.');
    expect(whyNot(held, null, 'q1', 'c0')).toBe('That moment has passed.');
    expect(whyNot(null, null, 'q1', 'c0')).toBe('That moment has passed.');
    expect(whyNot(held, open, 'q1', 'c1')).toBe('That is not yours to answer.');
    const one = answered(held, 'q1', true);
    expect(whyNot(one, openQuestions(one, now), 'q1', 'c0')).toBe('That has been answered already.');
    const spent = openQuestions(held, { ...now, able: new Set(['k1']) });
    expect(whyNot(held, spent, 'q1', 'c0')).toBe('You cannot react any more.');
  });
});

describe('a question on the wire', () => {
  it('carries the fields it names and no others', () => {
    const sent = forSeats([{ ...held.questions[1], secret: 'hp 7' } as never]);
    expect(sent).toEqual([{ id: 'q2', rosterId: 'c1', when: 'leaves', with: 'Dagger' }]);
  });

  it('is read and not believed', () => {
    const good = { id: 'q', rosterId: 'c', when: 'arrives', with: 'Mace' };
    expect(
      readQuestions([good, null, 3, { ...good, when: 'x' }, { ...good, who: {} }, { ...good, with: 'x'.repeat(201) }]),
    ).toEqual([good]);
    expect(readQuestions('q')).toEqual([]);
    // §247: a miss, and something caught.
    const later = ['swung', 'caught'].map((when) => ({ ...good, when, choices: [{ id: 'riposte', label: 'Riposte' }] }));
    expect(readQuestions(later)).toEqual(later);
    // §268: a friend in trouble, and one that costs no reaction.
    const aid = { ...good, when: 'aid', with: 'Ogre A swings at Pal', choices: [{ id: 'interpose', label: 'Interpose' }] };
    expect(readQuestions([aid, { ...aid, choices: undefined }, { ...good, free: true }])).toEqual([aid, { ...good, free: true }]);
  });

  it('about a hit, carries what may be done about it and nothing it cannot say', () => {
    const hit = { id: 'q', rosterId: 'c', when: 'hit', who: 'Wolf', with: 'Bite', total: 15, choices: [{ id: 'shield', label: 'Shield' }] };
    expect(forSeats([{ ...hit, choices: [{ ...hit.choices[0], pay: 'x' }] } as never])).toEqual([hit]);
    expect(
      readQuestions([hit, { ...hit, choices: [] }, { ...hit, choices: undefined }, { ...hit, choices: [{ id: 'x' }] }, { ...hit, total: 'x' }]),
    ).toEqual([hit]);
    const ask = { rosterId: 'c0', id: 'a', turn: 'q', act: { type: 'react', question: 'q', take: true, choice: 'shield' } };
    expect(isActAsk(ask)).toBe(true);
    expect(isActAsk({ ...ask, act: { ...ask.act, choice: 3 } })).toBe(false);
  });

  it('is answered with a yes or a no', () => {
    const ask = { rosterId: 'c0', id: 'a', turn: 'q1', act: { type: 'react', question: 'q1', take: true } };
    expect(isActAsk(ask)).toBe(true);
    expect(isActAsk({ ...ask, act: { ...ask.act, take: 'yes' } })).toBe(false);
    expect(isActAsk({ ...ask, act: { type: 'react', take: true } })).toBe(false);
  });
});
