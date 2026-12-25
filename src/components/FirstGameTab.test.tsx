// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loadCampaigns } from '../campaign';
import { blankBuild } from '../engine/character';
import { TITLE } from '../firstGame';
import { fighter, rosterOf, wizard } from '../test/factories';
import { FirstGameTab } from './FirstGameTab';

const starter = () => rosterOf(blankBuild('2014'));

beforeEach(() => localStorage.clear());

it('sets the table with the ready-made four, and asks before a second go', async () => {
  const user = userEvent.setup();
  const onSet = vi.fn();
  const { unmount } = render(<FirstGameTab roster={starter()} onSet={onSet} />);
  const button = screen.getByRole('button', { name: 'Set the table' });
  await vi.waitFor(() => expect(button).toBeEnabled(), 10000);
  await user.click(button);
  expect(onSet.mock.calls[0][0].entries).toHaveLength(4);
  expect(onSet.mock.calls[0][0].encounter.combatants).toHaveLength(8);
  expect(loadCampaigns().campaigns.map((c) => c.name)).toEqual([TITLE]);
  unmount();

  render(<FirstGameTab roster={onSet.mock.calls[0][0]} onSet={onSet} />);
  const again = screen.getByRole('button', { name: 'Set it again' });
  await vi.waitFor(() => expect(again).toBeEnabled(), 10000);
  await user.click(again);
  expect(onSet).toHaveBeenCalledTimes(1);
});

it('wants to know who, when the characters are your own', async () => {
  const user = userEvent.setup();
  const onSet = vi.fn();
  const roster = rosterOf(fighter(), wizard());
  const ruleset = roster.entries[0].build.ruleset;
  render(<FirstGameTab roster={roster} onSet={onSet} />);
  await user.click(screen.getByRole('button', { name: 'Our own' }));
  const button = screen.getByRole('button', { name: 'Set the table' });
  await screen.findByText('Pick who is playing first.', {}, { timeout: 10000 });
  expect(button).toBeDisabled();
  await user.click(screen.getAllByRole('checkbox')[1]);
  await user.click(button);
  expect(onSet.mock.calls[0][0].activeId).toBe(roster.entries[1].id);

  // Characters for the other rules cannot sit at this table.
  await user.click(screen.getByRole('button', { name: ruleset === '2014' ? '2024 rules' : '2014 rules' }));
  expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
});
