// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TableTalk } from './TableTalk';
import { useTableTalk } from './useTableTalk';
import type { Talk } from '../tableTalk';

const sent: Talk[] = [];
function Panel({ side = 'dm' }: { side?: 'dm' | 'seat' }) {
  const talk = useTableTalk({
    side,
    me: side === 'seat' ? 'a' : null,
    say: (news) => sent.push(news),
    board: () => null,
    nameOf: () => null,
  });
  return <TableTalk talk={talk} />;
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const open = async () => {
  const fold = screen.getByText('Random tables').closest('details')!;
  fold.open = true;
  fireEvent(fold, new Event('toggle'));
  await screen.findByRole('button', { name: 'New table' });
};
const lines = () => sent.filter((t) => t.t === 'line');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sent.length = 0;
});

describe('§228 random tables', () => {
  it('writes one, rolls it for the DM alone, and tells the table when asked', async () => {
    render(<Panel />);
    await open();
    press('New table');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Weather' } });
    fireEvent.change(screen.getByLabelText(/^Rows/), { target: { value: '1-2: Fog\n4: Rain' } });
    expect(screen.getByText('Nothing is written for 3.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Rows/), { target: { value: '1-3: Fog\n4: 1d4 frogs' } });
    expect(screen.getByText('2 rows, rolled on d4.')).toBeTruthy();
    press('Done');

    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    press('Roll Weather');
    expect(screen.getByRole('log').textContent).toContain('DM (secret) Weather, 4: 4 frogs');
    expect(lines()).toEqual([]);
    press('Tell the table');
    expect(lines()).toMatchObject([{ line: { from: null, text: '4 frogs' } }]);
    expect((screen.getByRole('button', { name: 'Told' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps them for next time, and puts a deleted one back', async () => {
    render(<Panel />);
    await open();
    press('Start with three of ours');
    press('Edit In their pockets');
    press('Delete table');
    expect(screen.queryByRole('button', { name: 'Roll In their pockets' })).toBeNull();
    press('Put it back');
    cleanup();
    render(<Panel />);
    await open();
    expect(screen.getAllByRole('button', { name: /^Roll [^d]/ }).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Roll On the road',
      'Roll In their pockets',
      'Roll What they heard',
    ]);
  });

  it('is not in a seat', () => {
    render(<Panel side="seat" />);
    expect(screen.queryByText('Random tables')).toBeNull();
  });
});
