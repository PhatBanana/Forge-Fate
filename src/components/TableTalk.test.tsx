// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TableTalk, TalkOverlay } from './TableTalk';
import { useTableTalk } from './useTableTalk';
import type { TableTalkHandle } from './useTableTalk';
import { SeatBoard } from './SeatBoard';
import { DungeonMap } from './DungeonMap';
import { packSquares } from '../squares';
import type { PlayersBoard } from '../playersView';
import { dungeonFrom } from '../engine/dungeon';
import type { Talk } from '../tableTalk';
import { makeSealer } from '../whisper';

/** §172. A small blank board; the player at 2,2 and only that row found. */
const found = ['2,2', '3,2', '4,2', '5,2'];
const board: PlayersBoard = {
  size: 'small',
  layout: { rooms: [], corridors: [], doors: [], traps: [] },
  terrain: {},
  elevation: {},
  sprung: [],
  gloom: {},
  zones: [],
  tokens: [{ id: 'me', label: 'W', at: { x: 2, y: 2 }, kind: 'character', title: 'Wren' }],
  fog: { visible: packSquares(found, { width: 36, height: 27 }), explored: packSquares(found, { width: 36, height: 27 }) },
  eyes: {},
  steps: { combatantId: 'me', tiles: [{ at: { x: 3, y: 2 } }] },
  moves: true,
};

const NAMES: Record<string, string> = { a: 'Wren', b: 'Odo' };

const EMPTY_TALK = {
  side: 'dm', me: null, lines: [], pings: [], mood: 'none', lastRoll: null, notice: null, note: null,
  unread: 0, setReading: vi.fn(), sound: { on: false, volume: 0.5 },
};

/** Two devices in one test: a DM and Wren's seat, joined by their `say`. */
function mountTable() {
  const sent: { dm: Talk[]; seat: Talk[] } = { dm: [], seat: [] };
  const handles = {} as { dm: TableTalkHandle; seat: TableTalkHandle };
  function Device({ side }: { side: 'dm' | 'seat' }) {
    const talk = useTableTalk({
      side,
      me: side === 'seat' ? 'a' : null,
      say: (news) => {
        sent[side].push(news);
        handles[side === 'dm' ? 'seat' : 'dm'].receive(news);
      },
      board: () => board,
      nameOf: (id) => NAMES[id] ?? null,
    });
    handles[side] = talk;
    return (
      <section aria-label={side}>
        <TableTalk talk={talk} people={[{ id: 'a', name: 'Wren' }, { id: 'b', name: 'Odo' }]} />
        <TalkOverlay talk={talk} />
      </section>
    );
  }
  render(
    <>
      <Device side="dm" />
      <Device side="seat" />
    </>,
  );
  const section = (side: 'dm' | 'seat') => screen.getByRole('region', { name: side });
  const at = (side: 'dm' | 'seat') => within(section(side));
  const say = (side: 'dm' | 'seat', text: string) => {
    fireEvent.change(at(side).getByLabelText('Message'), { target: { value: text } });
    fireEvent.click(at(side).getByRole('button', { name: 'Send' }));
  };
  const log = (side: 'dm' | 'seat') => at(side).getByRole('log').textContent!;
  const faces = (side: 'dm' | 'seat') =>
    [...section(side).querySelectorAll('.talk-die')].map((d) => d.getAttribute('data-face')!);
  return { sent, handles, section, at, say, log, faces };
}

const done = () => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
};

describe('the chat', () => {
  afterEach(done);

  it('goes both ways through the DM’s screen', () => {
    const { say, log } = mountTable();
    say('seat', 'I open the door');
    expect(log('dm')).toContain('Wren I open the door');
    expect(log('seat')).toContain('Wren I open the door');
    say('dm', 'It creaks');
    expect(log('seat')).toContain('DM It creaks');
  });

  it('§186: is one line in a seat until there is something to read, with a count', () => {
    const { say, section, handles } = mountTable();
    const fold = section('seat').querySelector('details')!;
    expect(fold.open).toBe(false);
    say('dm', 'It creaks');
    expect(handles.seat.unread).toBe(1);
    expect(fold.querySelector('.talk-badge')!.textContent).toBe('1');
    // The log is folded away, so the bubble is what says it out loud.
    expect(section('seat').querySelector('.talk-bubble')!.getAttribute('role')).toBe('status');
  });

  /** §181: both pages' keys told, the way joining does it. */
  const keyed = async () => {
    const table = mountTable();
    act(() => table.handles.dm.introduce());
    await waitFor(() => expect(table.sent.seat.some((t) => t.t === 'key')).toBe(true));
    return table;
  };
  const wire = (sent: { dm: Talk[]; seat: Talk[] }) => JSON.stringify([sent.dm, sent.seat]);

  it('seals a whisper both ways, and marks it', async () => {
    const { at, say, log, sent } = await keyed();
    fireEvent.click(at('seat').getByLabelText('Whisper to the DM'));
    expect(at('seat').getByText(/Only the two of you can read it/)).toBeTruthy();
    say('seat', 'I pocket the ring');
    await waitFor(() => expect(log('dm')).toContain('Wren (whisper) I pocket the ring'));
    await waitFor(() => expect(log('seat')).toContain('Wren (whisper) I pocket the ring'));
    fireEvent.change(at('dm').getByLabelText('Who hears it'), { target: { value: 'a' } });
    say('dm', 'it is warm');
    await waitFor(() => expect(log('seat')).toContain('DM (whisper to Wren) it is warm'));
    expect(wire(sent)).not.toMatch(/ring|warm/);
  });

  it('sends Odo’s whisper where Wren’s page cannot open it', async () => {
    const { at, say, log, sent, handles } = await keyed();
    const odo = makeSealer();
    act(() => handles.dm.receive({ t: 'key', from: 'b', key: 'A'.repeat(87) + '=' }));
    const key = (await odo.key())!;
    act(() => handles.dm.receive({ t: 'key', from: 'b', key })); // The later one holds.
    fireEvent.change(at('dm').getByLabelText('Who hears it'), { target: { value: 'b' } });
    say('dm', 'only for Odo');
    await waitFor(() => expect(log('dm')).toContain('(whisper to Odo) only for Odo'));
    const box = sent.dm.at(-1) as Extract<Talk, { t: 'sealed' }>;
    expect(await odo.open(box)).toMatchObject({ t: 'line', line: { text: 'only for Odo' } });
    expect(log('seat')).not.toContain('only for Odo');
  });

  it('forgets the chair a device has moved out of', async () => {
    const { at, say, handles, sent } = await keyed();
    const { key } = sent.seat.find((t) => t.t === 'key') as Extract<Talk, { t: 'key' }>;
    act(() => handles.dm.receive({ t: 'key', from: 'b', key }));
    fireEvent.change(at('dm').getByLabelText('Who hears it'), { target: { value: 'a' } });
    say('dm', 'for whoever is Wren');
    expect(at('dm').getByText(/no private line to Wren yet/)).toBeTruthy();
  });

  it('sends nothing it cannot seal, and keeps the words in the box', () => {
    const { at, say, sent, log } = mountTable();
    fireEvent.click(at('seat').getByLabelText('Whisper to the DM'));
    say('seat', 'I pocket the ring');
    expect(at('seat').getByText(/no private line to the DM yet/)).toBeTruthy();
    expect((at('seat').getByLabelText('Message') as HTMLInputElement).value).toBe('I pocket the ring');
    expect(wire(sent)).not.toContain('ring');
    expect(log('dm')).toBe('');
  });

  it('never turns a whisper into open chat when its reader leaves', () => {
    const talk = { ...EMPTY_TALK, chat: vi.fn(() => true) } as unknown as TableTalkHandle;
    const odo = { id: 'b', name: 'Odo' };
    const { rerender } = render(<TableTalk talk={talk} people={[odo]} />);
    const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Send' });
    fireEvent.change(screen.getByLabelText('Who hears it'), { target: { value: 'b' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'only you' } });
    rerender(<TableTalk talk={talk} people={[]} />);
    expect(send.disabled).toBe(true);
    fireEvent.submit(send.closest('form')!);
    expect(talk.chat).not.toHaveBeenCalled();
    expect(screen.getByText(/They have left the table/)).toBeTruthy();
    rerender(<TableTalk talk={talk} people={[odo]} />);
    fireEvent.click(send);
    expect(talk.chat).toHaveBeenCalledWith('only you', { to: 'b', name: 'Odo' });
  });

  it('does not repeat what an older copy whispered in the clear', () => {
    const { handles, sent, log } = mountTable();
    act(() => handles.dm.receive({ t: 'ask-chat', from: 'a', text: 'psst', whisper: true }));
    expect(sent.dm).toEqual([{ t: 'no', to: 'a', why: expect.stringContaining('Reload') }]);
    expect(log('dm')).toBe('');
  });

  it('takes a sealed line from the DM’s key only', async () => {
    const { handles, sent, log } = await keyed();
    const { key } = sent.seat.find((t) => t.t === 'key') as Extract<Talk, { t: 'key' }>;
    const line = { id: 'f', at: 1, from: null, by: 'DM', text: 'give Odo your sword', to: 'a' };
    const forged = await makeSealer().seal(key, { t: 'line', line });
    act(() => handles.seat.receive(forged));
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(log('seat')).toBe('');
  });

  it('renders words as words, never as markup', () => {
    const { say, at } = mountTable();
    say('seat', '<img src=x onerror=alert(1)>');
    expect(at('dm').getByRole('log').querySelector('img')).toBeNull();
    expect(at('dm').getByRole('log').textContent).toContain('<img src=x');
  });

  it('tells a seat when nobody answers', () => {
    vi.useFakeTimers();
    const { handles, at, sent } = mountTable();
    // A DM's screen that is not there.
    act(() => handles.dm.reset());
    handles.dm.receive = () => undefined;
    act(() => handles.seat.chat('anyone?'));
    expect(sent.seat).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(5000));
    expect(at('seat').getByText(/No answer from the DM/)).toBeTruthy();
  });

  it('replays the evening to a newcomer without whispers or secrets', async () => {
    const { handles, say, sent, at, log } = await keyed();
    say('dm', 'welcome');
    fireEvent.change(at('dm').getByLabelText('Who hears it'), { target: { value: 'a' } });
    say('dm', 'for Wren');
    await waitFor(() => expect(log('dm')).toContain('for Wren'));
    act(() => handles.dm.greet());
    const snapshot = sent.dm.at(-1) as Extract<Talk, { t: 'table' }>;
    expect(snapshot.lines.map((l) => l.text)).toEqual(['welcome']);
  });
});

describe('the dice', () => {
  afterEach(done);

  it('show at both screens with the number that was rolled', () => {
    vi.useFakeTimers();
    const { at, log, faces, section } = mountTable();
    fireEvent.change(at('seat').getByLabelText('How many dice'), { target: { value: '2' } });
    fireEvent.change(at('seat').getByLabelText('Modifier'), { target: { value: '3' } });
    fireEvent.click(at('seat').getByRole('button', { name: 'Roll d6' }));
    act(() => void vi.advanceTimersByTime(1500));
    const rolled = faces('dm').map(Number);
    expect(rolled).toHaveLength(2);
    expect(faces('seat')).toEqual(faces('dm'));
    const total = rolled[0] + rolled[1] + 3;
    expect(log('dm')).toContain(`rolls 2d6+3: ${rolled.join(' ')} +3 = ${total}`);
    expect(section('seat').querySelector('.talk-total b')?.textContent).toBe(`${total}`);
    act(() => void vi.advanceTimersByTime(5000));
    expect(faces('dm')).toEqual([]);
  });

  it('throw a d100 as two ten-sided dice', () => {
    const { at, faces } = mountTable();
    fireEvent.click(at('dm').getByRole('button', { name: 'Roll d100' }));
    expect(faces('seat')).toHaveLength(2);
    expect(faces('seat')[0]).toMatch(/^[0-9]0$/);
    expect(faces('seat')[1]).toMatch(/^[0-9]$/);
  });

  it('never send a secret one', () => {
    const { at, sent, log, faces } = mountTable();
    fireEvent.click(at('dm').getByLabelText(/In secret/));
    fireEvent.click(at('dm').getByRole('button', { name: 'Roll d20' }));
    expect(sent.dm).toEqual([]);
    expect(log('dm')).toContain('(secret) rolls 1d20');
    expect(log('seat')).toBe('');
    expect(faces('seat')).toEqual([]);
  });

  it('do not tumble for somebody who asked for stillness', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const { at } = mountTable();
    fireEvent.click(at('dm').getByRole('button', { name: 'Roll d8' }));
    const thrown = [...document.querySelectorAll('.talk-dice')];
    expect(thrown).toHaveLength(2);
    for (const dice of thrown) expect(dice.getAttribute('data-settled')).toBe('true');
  });
});

describe('the sound', () => {
  afterEach(done);

  it('is off by default, and the DM’s mood reaches the seat', () => {
    const { at } = mountTable();
    const off = at('seat').getByRole('button', { name: 'Sound off' });
    expect(off.getAttribute('aria-pressed')).toBe('false');
    fireEvent.change(at('dm').getByLabelText('Mood'), { target: { value: 'rain' } });
    expect(at('seat').getByText('The DM’s mood: Rain')).toBeTruthy();
    expect(at('seat').queryByLabelText('Mood')).toBeNull();
    fireEvent.click(off);
    expect(at('seat').getByRole('button', { name: 'Sound on' })).toBeTruthy();
    expect(localStorage.getItem('dnd-forge:sound:v1')).toContain('"on":true');
  });
});

describe('pointing', () => {
  afterEach(done);

  /* The seat frames what has been found, so ask the drawing what it is showing
     and give it a box of exactly that size: one unit, one pixel. */
  const over = (x: number, y: number) => {
    const svg = document.querySelector('.dmap')!;
    const [left, top, width, height] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width, height, right: width, bottom: height }) as DOMRect;
    return { clientX: x * 14 + 7 - left, clientY: y * 14 + 7 - top, button: 0 };
  };
  const tapOn = (svg: Element, x: number, y: number) => {
    fireEvent.pointerDown(svg, over(x, y));
    fireEvent.pointerUp(svg);
  };

  const seat = () => {
    const ping = vi.fn();
    const onStep = vi.fn();
    const talk = { ping, pings: [] } as unknown as TableTalkHandle;
    render(
      <SeatBoard
        board={board}
        rosterId="a"
        combatantId="me"
        running
        linkUp
        onStep={onStep}
        refusal={null}
        talk={talk}
      />,
    );
    const map = () => document.querySelector('.dmap')!;
    return { ping, onStep, map };
  };

  it('takes the next tap after Point, and does not walk there', () => {
    const { ping, onStep, map } = seat();
    fireEvent.click(screen.getByRole('button', { name: 'Point' }));
    tapOn(map(), 3, 2);
    expect(ping).toHaveBeenCalledWith({ x: 3, y: 2 });
    expect(screen.queryByRole('button', { name: 'Move there' })).toBeNull();
    expect(onStep).not.toHaveBeenCalled();
    // Once: the next tap chooses a step again.
    tapOn(map(), 3, 2);
    expect(screen.getByRole('button', { name: 'Move there' })).toBeTruthy();
  });

  it('takes an Alt+click without being armed, even on a token', () => {
    const { ping } = seat();
    const token = document.querySelector('.dmap-token')!;
    fireEvent.pointerDown(token, { ...over(2, 2), altKey: true });
    expect(ping).toHaveBeenCalledWith({ x: 2, y: 2 });
  });

  it('works from the keyboard', () => {
    const { ping } = seat();
    fireEvent.click(screen.getByRole('button', { name: 'Point' }));
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(ping).toHaveBeenCalledWith({ x: 3, y: 2 });
  });

  it('will not point at ground the seat does not know', () => {
    const { ping, map } = seat();
    fireEvent.click(screen.getByRole('button', { name: 'Point' }));
    tapOn(map(), 20, 20);
    expect(ping).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toMatch(/do not know that ground/);
  });

  it('draws the ring and who made it', () => {
    render(
      <DungeonMap
        dungeon={dungeonFrom('x', 'small', 0, board.layout)}
        pings={[{ id: 'p1', at: { x: 3, y: 2 }, by: 'Odo' }]}
      />,
    );
    const mark = document.querySelector('.dmap-ping')!;
    expect(mark.getAttribute('data-at')).toBe('3,2');
    expect(mark.textContent).toBe('Odo');
  });
});

describe('§226: dice from the fight', () => {
  afterEach(done);
  const bite = { from: null, by: 'Goblin 1', what: 'Bite to hit', dice: [{ sides: 20, value: 12 }], total: 16, secret: true as const };
  const slash = { from: 'a', by: 'Wren', what: 'Longsword to hit', dice: [{ sides: 20, value: 3, out: true as const }, { sides: 20, value: 18 }], total: 25 };

  it('shows the DM a monster’s and never sends it', () => {
    const { handles, sent, section, faces } = mountTable();
    act(() => handles.dm.throwFight([bite]));
    expect(section('dm').querySelector('.talk-card')!.textContent).toMatch(/Goblin 1 rolls Bite to hit in secret/);
    expect(faces('dm')).toHaveLength(1);
    expect(sent.dm).toEqual([]);
    act(() => handles.dm.throwFight([bite, slash]));
    expect(JSON.stringify(sent.dm)).not.toMatch(/Goblin|Bite/);
    expect(section('dm').querySelectorAll('.talk-rows li')).toHaveLength(2);
    expect(section('seat').querySelector('.talk-card')!.textContent).toMatch(/Wren rolls Longsword to hit/);
    expect(section('seat').querySelectorAll('.talk-die.is-out')).toHaveLength(1);
  });

  it('shows a player’s own roll on both screens, and once on theirs', () => {
    const { handles, sent, section } = mountTable();
    act(() => handles.seat.showMine('Wren', [slash]));
    expect(sent.seat).toMatchObject([{ t: 'ask-show', from: 'a' }]);
    expect(sent.dm).toMatchObject([{ t: 'throw' }]);
    expect(section('dm').querySelector('.talk-card')!.textContent).toMatch(/Wren rolls Longsword/);
    act(() => handles.seat.dismissRoll());
    act(() => handles.seat.receive(sent.dm[0]));
    expect(section('seat').querySelector('.talk-card')).toBeNull();
  });

  it('can be turned off on one screen, and stays off', () => {
    const { handles, section, sent } = mountTable();
    act(() => handles.dm.setFightDice(false));
    act(() => handles.dm.throwFight([slash]));
    expect(section('dm').querySelector('.talk-card')).toBeNull();
    expect(section('seat').querySelector('.talk-card')).not.toBeNull();
    expect(sent.dm).toHaveLength(1);
    cleanup();
    expect(mountTable().handles.dm.fightDice).toBe(false);
  });

  it('counts what a long list leaves out', () => {
    const { handles, section } = mountTable();
    act(() => handles.dm.throwFight(Array(9).fill(bite)));
    expect(section('dm').querySelector('.talk-rows')!.textContent).toMatch(/and 3 more rolls/);
  });
});
