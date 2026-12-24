// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChairAsks } from './ChairAsks';
import { fighter, rosterOf } from '../test/factories';

describe('§193: a second device at a chair', () => {
  it('names the chair and hands back the DM’s answer', async () => {
    const roster = rosterOf(fighter());
    const ask = { device: 'd1', seat: { id: 's', rosterId: 'c0', playerName: 'Alex', claimedAt: 1 } };
    const onAnswer = vi.fn();
    render(<ChairAsks asks={[ask]} roster={roster} onAnswer={onAnswer} />);
    expect(screen.getByRole('alert')).toHaveTextContent('calling itself Alex');
    expect(screen.getByRole('alert')).toHaveTextContent(`${roster.entries[0].build.name}'s chair`);
    await userEvent.click(screen.getByRole('button', { name: 'Let it in' }));
    await userEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(onAnswer.mock.calls).toEqual([[ask, true], [ask, false]]);
  });
});
