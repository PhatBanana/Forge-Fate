// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SeatReaction } from './SeatReaction';
import type { SeatQuestion } from '../seatReactions';

const ask: SeatQuestion = { id: 'q1', rosterId: 'c0', when: 'leaves', who: 'Goblin', with: 'Longsword' };

const mount = (over: Partial<Parameters<typeof SeatReaction>[0]> = {}) => {
  const onAct = vi.fn();
  const props = { asks: [ask], rosterId: 'c0', linkUp: true, refusal: null, onAct, ...over };
  const view = render(<SeatReaction {...props} />);
  return { onAct, again: (next: Partial<typeof props>) => view.rerender(<SeatReaction {...props} {...next} />) };
};
const card = () => screen.queryByRole('region', { name: 'Your reaction' });

describe('§196: a reaction on the phone', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('asks whose reaction it is and nobody else', () => {
    mount();
    expect(card()!.textContent).toMatch(/Goblin is leaving your reach/);
    cleanup();
    mount({ rosterId: 'c1' });
    expect(card()).toBeNull();
  });

  it('does not name somebody the party cannot see', () => {
    mount({ asks: [{ id: 'q1', rosterId: 'c0', when: 'arrives', with: 'Longsword' }] });
    expect(card()!.textContent).toMatch(/Something is coming within your reach/);
  });

  it('answers once, and goes when the DM’s screen stops asking', () => {
    const { onAct, again } = mount();
    const swing = screen.getByRole('button', { name: 'Swing: Longsword' });
    fireEvent.click(swing);
    fireEvent.click(swing);
    expect(onAct).toHaveBeenCalledTimes(1);
    expect(onAct.mock.calls[0][0]).toMatchObject({ rosterId: 'c0', act: { type: 'react', question: 'q1', take: true } });
    again({ asks: [] });
    expect(card()).toBeNull();
  });

  it('§204: says what hit them, and sends back which of the answers it was', () => {
    const { onAct } = mount({
      asks: [{ id: 'q2', rosterId: 'c0', when: 'hit', who: 'Wolf', with: 'Bite', total: 15, choices: [{ id: 'shield', label: 'Shield, level 1 slot' }, { id: 'uncanny-dodge', label: 'Uncanny Dodge' }] }],
    });
    expect(card()!.textContent).toMatch(/Wolf hits you with Bite, rolling 15\./);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Shield, level 1 slot', 'Uncanny Dodge', 'Take it']);
    fireEvent.click(screen.getByRole('button', { name: 'Uncanny Dodge' }));
    expect(onAct.mock.calls[0][0].act).toEqual({ type: 'react', question: 'q2', take: true, choice: 'uncanny-dodge' });
  });

  it('§268: asks about a friend, and says when it is not the reaction', () => {
    mount({ asks: [{ id: 'q3', rosterId: 'c0', when: 'aid', with: 'Wolf swings at Pal', choices: [{ id: 'interpose', label: 'Interpose' }] }] });
    expect(card()!.textContent).toMatch(/Wolf swings at Pal\. Step in\? It takes your reaction\./);
    cleanup();
    mount({ asks: [{ id: 'q4', rosterId: 'c0', when: 'leaves', who: 'Goblin', with: 'Longsword', free: true }] });
    expect(card()!.textContent).toMatch(/It is not your reaction for the round\./);
  });

  it('says why when the DM got there first, then clears itself away', () => {
    vi.useFakeTimers();
    const { again } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Let it go' }));
    again({ asks: [], refusal: { why: 'That moment has passed.' } });
    expect(card()!.textContent).toBe('That moment has passed.');
    act(() => void vi.advanceTimersByTime(6000));
    expect(card()).toBeNull();
  });

  it('says what came of it, to whoever it was asked of', () => {
    const told = { id: 't', turn: 't', lines: ['Wren — Longsword 23: hit, 12 slashing to Goblin.'], asked: ['q1'] };
    const { again } = mount();
    again({ asks: [], told });
    expect(card()!.textContent).toMatch(/hit, 12 slashing/);
    cleanup();
    mount({ asks: [], told });
    expect(card()).toBeNull();
  });

  it('may be pressed again when nothing came of it, and not with the line down', () => {
    vi.useFakeTimers();
    const { onAct, again } = mount();
    const press = () => fireEvent.click(screen.getByRole('button', { name: 'Let it go' }));
    press();
    act(() => void vi.advanceTimersByTime(6000));
    press();
    expect(onAct).toHaveBeenCalledTimes(2);
    expect(onAct.mock.calls[0][0].id).not.toBe(onAct.mock.calls[1][0].id);
    again({ linkUp: false });
    act(() => void vi.advanceTimersByTime(6000));
    press();
    expect(onAct).toHaveBeenCalledTimes(2);
    expect(card()!.textContent).toMatch(/line is down/);
  });

  it('is not put off by a refusal that was about something else', () => {
    const { again } = mount();
    again({ refusal: { why: 'It is not your turn.' } });
    expect(card()!.textContent).not.toMatch(/not your turn/);
  });
});
