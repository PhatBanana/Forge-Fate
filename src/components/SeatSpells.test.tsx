// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SeatSpells } from './SeatSpells';
import { readTurn } from '../seatTurn';
import type { SeatTurn, SpellOption } from '../seatTurn';

/** §195. The spells of a turn, grouped and searched. */
const spell = (label: string, level: number): SpellOption => ({
  id: label,
  label,
  level,
  targets: ['orc'],
  ways: [{ slot: level, level, picks: 1 }],
});
const many = [
  spell('Fire Bolt', 0),
  spell('Ray of Frost', 0),
  spell('Magic Missile', 1),
  spell('Sleep', 1),
  spell('Scorching Ray', 2),
  spell('Hold Person', 2),
  spell('Fireball', 3),
  spell('Lightning Bolt', 3),
];

const mount = (spells: SpellOption[], over: Partial<SeatTurn> = {}) => {
  const onTake = vi.fn();
  render(
    <SeatSpells
      turn={{
        combatantId: 'me',
        key: '1:me',
        left: { action: true, bonus: true },
        attacks: [],
        deeds: [],
        items: [],
        spells,
        ...over,
      }}
      chip={(one, note) => (
        <button key={one.id} onClick={() => onTake(one.id)}>
          {one.label}
          <small>{note}</small>
        </button>
      )}
    />,
  );
  return { onTake };
};
const slots = [
  { level: 1, left: 4 },
  { level: 2, left: 1 },
  { level: 3, left: 0 },
];
const type = (text: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } });
const names = () => screen.queryAllByRole('button').map((b) => b.firstChild?.textContent);

describe('the spells of a turn', () => {
  afterEach(cleanup);

  it('a few of one level are the row they were: no search, no headings, the level on each', () => {
    mount([spell('Fire Bolt', 0), spell('Ray of Frost', 0)], { slots });
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('button', { name: /Fire Bolt/ }).textContent).toBe('Fire Boltcantrip');
  });

  it('a few of two levels are named and counted, still without a search', () => {
    mount([spell('Fire Bolt', 0), spell('Sleep', 1)], { slots });
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('group', { name: 'Cantrips' })).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Level 1 4 slots left' })).getByRole('button').textContent).toBe('Sleep');
  });

  it('many are grouped by level, with what is left of each', () => {
    mount(many, { slots });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'Cantrips ',
      'Level 1 4 slots left',
      'Level 2 1 slot left',
      'Level 3 no slots left',
    ]);
  });

  it('counts pact magic, alone and beside other slots', () => {
    mount(many, { slots: [{ level: 1, left: 2 }], pact: { level: 2, left: 1 } });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'Cantrips ',
      'Level 1 2 slots + 1 pact left',
      'Level 2 1 pact slot left',
      'Level 3 ',
    ]);
  });

  it('a search keeps the headings it has something under, and says when there is nothing', () => {
    const { onTake } = mount(many, { slots });
    type(' bolt ');
    expect(names()).toEqual(['×', 'Fire Bolt', 'Lightning Bolt']);
    expect(screen.getAllByRole('heading')).toHaveLength(2);
    expect(screen.getByText('2 spells found')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Lightning Bolt/ }));
    expect(onTake).toHaveBeenCalledWith('Lightning Bolt');
    type('wish');
    expect(screen.getByText('No spell by that name.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(names()).toHaveLength(many.length);
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  });

  it('the counts cross the wire, and nonsense in them does not', () => {
    const turn = readTurn({ combatantId: 'me', key: '1:me', slots: [slots[0], { level: 'x' }], pact: { level: 2 } });
    expect(turn?.slots).toEqual([slots[0]]);
    expect(turn).not.toHaveProperty('pact');
  });
});
