// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AwayTable } from './AwayTable';
import { KeepTable } from './KeepTable';
import { loadRoster } from '../storage';
import type { PlayersBoard } from '../playersView';

vi.mock('./SeatBoard', () => ({
  SeatBoard: ({ board, onStep }: { board: PlayersBoard; onStep?: () => void }) => (
    <button disabled={!board.moves || !onStep}>Ask to move</button>
  ),
}));

afterEach(() => vi.unstubAllGlobals());

it('shows a kept view with movement disabled, even if live movement was enabled', () => {
  render(<AwayTable view={{ board: { moves: true } as PlayersBoard, roster: loadRoster(), journal: [] }}
    seatId={null} onLeave={vi.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent('The DM is away. This is the table as it was left.');
  expect(screen.getByRole('button', { name: 'Ask to move' })).toBeDisabled();
});

it('leaves device data alone until the DM confirms replacement', async () => {
  const user = userEvent.setup();
  const key = 'a'.repeat(64);
  const roster = loadRoster();
  roster.entries[0].build.name = 'Thistle';
  const snapshot = () => ({ version: 1 as const, roster, bestiary: [] });
  const restore = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: URL) => new Response(JSON.stringify(
    url.pathname === '/keep/health' ? { keep: true } : { value: snapshot(), savedAt: 123 },
  ))));
  render(<KeepTable relay={null} url="wss://relay.example" actions={{ snapshot, restore }} />);
  const find = async () => {
    await user.click(screen.getByRole('button', { name: 'Pick up a kept table' }));
    fireEvent.change(screen.getByLabelText('Kept room code'), { target: { value: 'AAAAAA' } });
    fireEvent.change(screen.getByLabelText('DM key'), { target: { value: key } });
    await user.click(screen.getByRole('button', { name: 'Find kept table' }));
    await screen.findByRole('alert');
  };
  await find();
  expect(restore).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(restore).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'Pick up a kept table' }));
  fireEvent.change(screen.getByLabelText('DM key'), { target: { value: key } });
  await user.click(screen.getByRole('button', { name: 'Find kept table' }));
  await user.click(await screen.findByRole('button', { name: 'Replace this device’s table' }));
  expect(restore).toHaveBeenCalledTimes(1);
  expect(restore).toHaveBeenCalledWith(
    { url: 'wss://relay.example', room: 'AAAAAA' }, key, expect.objectContaining({ version: 1 }), 123, undefined,
  );
});
