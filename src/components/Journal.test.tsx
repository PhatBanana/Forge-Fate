// @vitest-environment jsdom
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HandoutOver, JournalPanel, SeatJournal } from './Journal';
import type { JournalEntry, SharedEntry } from '../journal';

/** §191. */
function Dm({ onHold, seen }: { onHold?: (id: string) => void; seen: (e: JournalEntry[]) => void }) {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  return <JournalPanel entries={entries} onHold={onHold} onChange={(next) => { setEntries(next); seen(next); }} />;
}
const letter: SharedEntry = { id: 'a', kind: 'handout', title: 'A letter', text: 'Come at once', picture: 'a'.repeat(20) };

describe('the DM’s journal', () => {
  it('writes an entry, gives it, holds it up, and takes it back', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    const onHold = vi.fn();
    render(<Dm onHold={onHold} seen={seen} />);
    const last = () => (seen.mock.lastCall![0] as JournalEntry[])[0];
    await user.type(screen.getByLabelText('Title of the new entry'), 'A letter{Enter}');
    await user.type(screen.getByLabelText('What the party reads'), 'Come');
    await user.type(screen.getByLabelText('Your own notes, never sent'), 'forged');
    expect(last()).toMatchObject({ title: 'A letter', text: 'Come', secret: 'forged' });
    expect(last().shared).toBeUndefined();
    expect(screen.queryByRole('button', { name: 'Hold it up' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Give it to the party' }));
    expect(last().shared).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Hold it up' }));
    expect(onHold).toHaveBeenCalledWith(last().id);
    await user.click(screen.getByRole('button', { name: 'Take it back' }));
    expect(last().shared).toBeUndefined();
  });
});

describe('the journal at a seat', () => {
  it('asks for a picture only once the entry is opened', async () => {
    const user = userEvent.setup();
    const onWant = vi.fn();
    render(<SeatJournal held={{ entries: [letter], pictures: {}, up: null }} onWant={onWant} />);
    expect(onWant).not.toHaveBeenCalled();
    await user.click(screen.getByText('A letter'));
    expect(await screen.findByText('Come at once')).toBeInTheDocument();
    expect(onWant).toHaveBeenCalledWith(letter.picture);
  });

  it('keeps what was typed until it is in the journal', async () => {
    const user = userEvent.setup();
    const props = { onWrite: () => 'n1' };
    const { rerender } = render(<SeatJournal held={{ entries: [], pictures: {}, up: null }} {...props} />);
    const box = screen.getByLabelText('Write something down for the party');
    await user.type(box, 'Ask the miller');
    await user.click(screen.getByRole('button', { name: 'Write it down' }));
    expect(box).toHaveValue('Ask the miller');
    rerender(<SeatJournal held={{ entries: [{ id: 'n1', kind: 'note', title: 'Ask the miller', text: '', by: 'Wren' }], pictures: {}, up: null }} {...props} />);
    expect(box).toHaveValue('');
  });

  it('only reads where there is nobody to write to', () => {
    render(<SeatJournal held={{ entries: [], pictures: {}, up: null }} />);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

it('one held up takes the focus and Escape puts it away', async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  render(<HandoutOver entry={letter} src="data:image/jpeg;base64,AAAA" onClose={onClose} />);
  expect(screen.getByRole('dialog', { name: 'A letter' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Put it away' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalled();
});
