// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SeatBoard } from './SeatBoard';
import { packSquares } from '../squares';
import type { PlayersBoard } from '../playersView';
import type { SeatTurn } from '../seatTurn';
import type { Gate } from '../engine/edges';

/** §170. A small blank map, the player at 2,2 and an orc at 5,2. */
const board = (over: Partial<PlayersBoard> = {}): PlayersBoard => ({
  size: 'small',
  layout: { rooms: [], corridors: [], doors: [], traps: [] },
  terrain: {},
  elevation: {},
  sprung: [],
  gloom: {},
  zones: [],
  tokens: [
    { id: 'me', label: 'W', at: { x: 2, y: 2 }, kind: 'character', title: 'Wren' },
    { id: 'orc', label: 'O', at: { x: 5, y: 2 }, kind: 'monster', title: 'Orc' },
  ],
  fog: null,
  eyes: {},
  steps: { combatantId: 'me', tiles: [{ at: { x: 3, y: 2 } }, { at: { x: 9, y: 2 }, dash: true }] },
  moves: true,
  ...over,
});

const mount = (over: Partial<Parameters<typeof SeatBoard>[0]> = {}) => {
  const onStep = vi.fn();
  const onAct = vi.fn();
  const props = {
    board: board(),
    rosterId: 'c0',
    combatantId: 'me',
    running: true,
    linkUp: true,
    onStep,
    onAct,
    refusal: null,
    ...over,
  };
  const view = render(<SeatBoard {...props} />);
  const map = () => document.querySelector('.dmap') as SVGSVGElement;
  /** 36 by 27 squares at ten pixels each. */
  const tap = (x: number, y: number) => {
    map().getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270 }) as DOMRect;
    fireEvent.pointerDown(map(), { clientX: x * 10 + 5, clientY: y * 10 + 5, button: 0 });
    fireEvent.pointerUp(map());
  };
  return { onStep, onAct, tap, again: (next: Partial<typeof props>) => view.rerender(<SeatBoard {...props} {...next} />) };
};

const said = () => screen.getByRole('status').textContent;

describe('§220: doors from the seat', () => {
  afterEach(cleanup);
  const EAST = { x: 3, y: 2, w: 0, h: 1 };
  const NORTH = { x: 2, y: 2, w: 1, h: 0 };
  const at = (gates: Gate[], over: Partial<PlayersBoard> = {}) =>
    board({ layout: { rooms: [], corridors: [], doors: [], traps: [], gates }, ...over });
  const button = () => screen.getByRole('button', { name: /the .*door/ });

  it('asks for the one beside them, and is ready again once it has swung', () => {
    const { onStep, again } = mount({ running: false, board: at([EAST, { x: 9, y: 9, w: 1, h: 0 }]) });
    expect(button()).toHaveTextContent(/^Open the door$/);
    fireEvent.click(button());
    expect(onStep).toHaveBeenCalledWith({ rosterId: 'c0', to: { x: 2, y: 2 }, door: EAST });
    expect(button()).toBeDisabled();
    again({ board: at([{ ...EAST, open: true }]) });
    expect(button()).toBeEnabled();
    expect(button()).toHaveTextContent(/^Shut the door$/);
  });

  it('says which of two, what it costs, and nothing when it cannot be paid', () => {
    const turn: SeatTurn = {
      combatantId: 'me', key: 'k', left: { action: true, bonus: true }, door: 'action',
      attacks: [], spells: [], deeds: [], items: [],
    };
    const { again } = mount({ board: at([NORTH, { ...EAST, open: true }], { turn }) });
    expect(screen.getByRole('button', { name: /Open the north door/ })).toHaveTextContent('takes your action');
    expect(screen.getByRole('button', { name: /Shut the east door/ })).toBeTruthy();
    again({ board: at([NORTH], { turn: { ...turn, door: undefined } }) });
    expect(screen.queryByRole('group', { name: 'Doors' })).toBeNull();
  });
});

describe('§227: drawing from the seat', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const pen = () => fireEvent.click(screen.getByRole('button', { name: 'Draw' }));
  const inks = () => document.querySelectorAll('.dmap-ink[data-by]').length;
  const drag = (from: [number, number], to: [number, number], second?: boolean) => {
    const map = document.querySelector('.dmap') as SVGSVGElement;
    map.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270 }) as DOMRect;
    const spot = ([x, y]: [number, number], pointerId = 1) => ({ clientX: x * 10, clientY: y * 10, button: 0, pointerId, pointerType: 'touch' });
    fireEvent.pointerDown(map, spot(from));
    if (second) fireEvent.pointerDown(map, spot([9, 9], 2));
    fireEvent.pointerMove(map, spot(to));
    fireEvent.pointerUp(map, spot(to));
    if (second) fireEvent.pointerUp(map, spot([9, 9], 2));
  };

  it('asks for the line, shows it at once, and walks nobody', () => {
    const { onStep, again } = mount({ tint: 3 });
    pen();
    drag([3.5, 2.5], [6, 2.5]);
    expect(onStep).toHaveBeenCalledTimes(1);
    const { draw, to } = onStep.mock.calls[0][0];
    expect(to).toEqual({ x: 2, y: 2 });
    expect(draw.line).toEqual([56, 40, 96, 40]);
    expect(inks()).toBe(1);
    // The DM's copy takes its place, and is this seat's to rub out.
    again({ board: board({ drawings: [{ id: draw.id, from: 'c0', by: 'Wren', tint: 3, line: draw.line }] }) });
    expect(inks()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Rub out' }));
    expect(onStep.mock.calls[1][0].draw).toEqual({ id: draw.id });
    fireEvent.click(screen.getByRole('button', { name: 'Clear mine' }));
    expect(onStep.mock.calls[2][0].draw).toEqual({});
  });

  it('takes the line back when the DM refuses it or never answers', () => {
    vi.useFakeTimers();
    const { again } = mount();
    pen();
    drag([3.5, 2.5], [6, 2.5]);
    again({ refusal: { rosterId: 'c0', why: 'No.' } as never });
    expect(inks()).toBe(0);
    again({ refusal: null });
    drag([3.5, 2.5], [6, 2.5]);
    expect(inks()).toBe(1);
    act(() => void vi.advanceTimersByTime(60000));
    expect(inks()).toBe(0);
    expect(said()).toMatch(/No answer from the DM/);
  });

  it('sends nothing over ground they do not know, or when a second finger comes down', () => {
    const size = { width: 36, height: 27 };
    const known = packSquares(['2,2', '3,2', '4,2', '5,2'], size);
    const { onStep } = mount({ board: board({ fog: { visible: known, explored: known } }) });
    pen();
    drag([3.5, 2.5], [5, 2.5], true);
    expect(onStep).not.toHaveBeenCalled();
    drag([3.5, 2.5], [20, 2.5]);
    expect(onStep).not.toHaveBeenCalled();
    expect(said()).toMatch(/do not know that ground/);
  });
});

describe('moving from the seat', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('takes two taps: one to choose and one to go', () => {
    const { onStep, tap } = mount();
    tap(3, 2);
    expect(onStep).not.toHaveBeenCalled();
    tap(3, 2);
    expect(onStep).toHaveBeenCalledWith({ rosterId: 'c0', to: { x: 3, y: 2 } });
  });

  it('says so when the square costs a Dash, and will not choose one out of reach', () => {
    const { onStep, tap } = mount();
    tap(9, 2);
    expect(screen.getByRole('button', { name: 'Dash there' })).toBeTruthy();
    tap(20, 20);
    expect(said()).toMatch(/too far/i);
    expect(screen.queryByRole('button', { name: /there$/ })).toBeNull();
    expect(onStep).not.toHaveBeenCalled();
  });

  it('waits for the DM’s screen, then says what it said', () => {
    const { tap, again } = mount();
    tap(3, 2);
    tap(3, 2);
    expect(said()).toMatch(/asking/i);
    again({ refusal: { why: 'Something is in the way.' } });
    expect(said()).toBe('Something is in the way.');
  });

  it('stops waiting when nobody answers', () => {
    vi.useFakeTimers();
    const { tap } = mount();
    tap(3, 2);
    tap(3, 2);
    act(() => void vi.advanceTimersByTime(6000));
    expect(said()).toMatch(/no answer/i);
  });

  it('does nothing on somebody else’s turn, with the tokens held, or off the line', () => {
    for (const over of [
      { board: board({ steps: { combatantId: 'other', tiles: [] } }) },
      { board: board({ moves: false }) },
      { linkUp: false },
    ]) {
      const { onStep, tap } = mount(over);
      tap(3, 2);
      tap(3, 2);
      expect(onStep).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('§186: pins the turn, and only the turn', () => {
    mount();
    expect(document.querySelector('.seat-dock')!.className).not.toContain('is-up');
  });

  it('roams outside a fight', () => {
    const { onStep, tap } = mount({ running: false, board: board({ steps: null }) });
    tap(20, 20);
    tap(20, 20);
    expect(onStep).toHaveBeenCalledWith({ rosterId: 'c0', to: { x: 20, y: 20 } });
  });
});

describe('whose eyes', () => {
  afterEach(cleanup);

  it('starts with the character’s own and can show the party’s', () => {
    const all = ['2,2', '3,2', '5,2'];
    const pack = (keys: string[]) => packSquares(keys, { width: 36, height: 27 });
    mount({
      board: board({
        fog: { visible: pack(all), explored: pack(all) },
        eyes: { c0: pack(['2,2', '3,2']) },
      }),
    });
    const orc = () => document.querySelector('.dmap-token.monster');
    expect(orc()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'The party' }));
    expect(orc()).not.toBeNull();
  });
});

/** §173. The rest of the turn: choose, choose who, go. */
describe('acting from the seat', () => {
  afterEach(cleanup);

  const turn = (over: Partial<SeatTurn> = {}): SeatTurn => ({
    combatantId: 'me',
    key: '1:me',
    left: { action: true, bonus: true },
    deeds: [],
    items: [],
    attacks: [{ id: '0', label: 'Longsword', targets: ['orc'] }],
    spells: [
      { id: 'bolt', label: 'Fire Bolt', level: 0, targets: ['orc'], ways: [{ slot: 0, level: 0, picks: 1 }] },
      {
        id: 'darts',
        label: 'Magic Missile',
        level: 1,
        each: true,
        targets: ['orc', 'elf'],
        ways: [{ slot: 1, level: 1, picks: 3 }, { slot: 2, level: 2, picks: 4 }],
      },
    ],
    ...over,
  });
  const acting = (over: Partial<PlayersBoard> = {}) =>
    board({
      turn: turn(),
      tokens: [...board().tokens, { id: 'elf', label: 'E', at: { x: 7, y: 2 }, kind: 'monster', title: 'Elf' }],
      ...over,
    });
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

  const fire = (area: SeatTurn['spells'][number]['area'], label = 'Fireball') =>
    turn({ spells: [{ id: 'fire', label, level: 3, targets: [], area, ways: [{ slot: 3, level: 3, picks: 1 }] }] });

  it('§176: a burst goes where it is tapped, says who is in it, and the second tap casts', () => {
    const { onAct, tap } = mount({ board: acting({ turn: fire({ shape: 'sphere', feet: 5, range: 150 }) }) });
    press(/Fireball/);
    expect(screen.getByText(/where\?/)).toBeTruthy();
    tap(6, 2);
    expect(screen.getByText(/on .*Orc, Elf|on .*Elf, Orc/)).toBeTruthy();
    expect(onAct).not.toHaveBeenCalled();
    tap(6, 2);
    expect(onAct.mock.calls[0][0].act).toEqual({ type: 'place', spellId: 'fire', slot: 3, at: { x: 6, y: 2 } });
  });

  it('§202: Sculpt Spells names who is spared, and waits for the button', () => {
    const burst = fire({ shape: 'sphere', feet: 5, range: 150 });
    burst.spells[0].ways[0].sculpt = 1;
    const { onAct, tap } = mount({ board: acting({ turn: burst }) });
    press(/Fireball/);
    tap(6, 2);
    tap(6, 2);
    expect(onAct).not.toHaveBeenCalled();
    const spare = within(screen.getByRole('group', { name: 'Creatures to spare' }));
    fireEvent.click(spare.getByRole('button', { name: 'Elf' }));
    expect(spare.getByRole('button', { name: 'Orc' }).hasAttribute('disabled')).toBe(true);
    press(/^Cast Fireball/);
    expect(onAct.mock.calls[0][0].act).toMatchObject({ type: 'place', spared: ['elf'] });
  });

  it('§176: a cone starts at them and only wants pointing', () => {
    const { onAct } = mount({ board: acting({ turn: fire({ shape: 'cone', feet: 60, self: true }, 'Cone of Cold') }) });
    press(/Cone of Cold/);
    expect(screen.getByRole('button', { name: 'Cast Cone of Cold' }).hasAttribute('disabled')).toBe(true);
    // By name, for whoever is not using the map.
    fireEvent.click(within(screen.getByRole('group', { name: 'Point it at' })).getByRole('button', { name: /Orc/ }));
    press('Cast Cone of Cold');
    expect(onAct.mock.calls[0][0].act).toMatchObject({ type: 'place', toward: { x: 5, y: 2 } });
    expect(onAct.mock.calls[0][0].act).not.toHaveProperty('at');
  });

  it('§176: ground out of range is refused here, without asking', () => {
    const { onAct, tap } = mount({ board: acting({ turn: fire({ shape: 'sphere', feet: 5, range: 5 }) }) });
    press(/Fireball/);
    tap(7, 2);
    tap(7, 2);
    expect(onAct).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toMatch(/cannot be put there/);
  });

  it('§176: the other actions, by the action or the bonus action, and Help against somebody', () => {
    const { onAct } = mount({
      board: acting({
        turn: turn({
          swings: 1,
          left: { action: false, bonus: true },
          deeds: [
            { id: 'dash', label: 'Dash', bonus: true },
            { id: 'help', label: 'Help', targets: ['orc'] },
          ],
        }),
      }),
    });
    expect(screen.getByText(/Action spent, 1 more attack/)).toBeTruthy();
    press(/^Dash/);
    press('Dash');
    expect(onAct.mock.calls[0][0].act).toEqual({ type: 'deed', deed: 'dash', bonus: true });
    cleanup();
    const again = mount({ board: acting({ turn: turn({ deeds: [{ id: 'help', label: 'Help', targets: ['orc'] }] }) }) });
    press('Help');
    fireEvent.click(within(screen.getByRole('group', { name: 'Targets' })).getByRole('button', { name: /Orc/ }));
    press(/^Help: Orc/);
    expect(again.onAct.mock.calls[0][0].act).toEqual({ type: 'deed', deed: 'help', target: 'orc' });
  });

  it('§180: a potion is for whoever is chosen, and the button says so', () => {
    const items = [{ id: 'potion-of-healing', label: 'Potion of Healing', count: 2, targets: ['me'] }];
    const { onAct } = mount({ board: acting({ turn: turn({ items }) }) });
    press(/Potion of Healing/);
    press('Wren');
    press('Use Potion of Healing: Wren');
    expect(onAct.mock.calls[0][0].act).toEqual({ type: 'use', itemId: 'potion-of-healing', target: 'me' });
  });

  it('§180: once the first is chosen, only those near them can be the others', () => {
    const splash = { id: 'acid', label: 'Acid Splash', level: 0, near: 5, targets: ['orc', 'elf', 'imp'], ways: [{ slot: 0, level: 0, picks: 2 }] };
    const tokens = [...acting().tokens, { id: 'imp', label: 'I', at: { x: 6, y: 2 }, kind: 'monster' as const, title: 'Imp' }];
    const { onAct } = mount({ board: acting({ tokens, turn: turn({ spells: [splash] }) }) });
    press(/Acid Splash/);
    const list = () => within(screen.getByRole('group', { name: 'Targets' })).getAllByRole('button').map((b) => b.textContent);
    expect(list()).toEqual(['Orc', 'Elf', 'Imp']);
    press('Orc');
    expect(list()).toEqual(['Orc', 'Imp']);
    press('Imp');
    press(/^Cast Acid Splash/);
    expect(onAct.mock.calls[0][0].act).toMatchObject({ targets: ['orc', 'imp'] });
  });

  it('an attack takes a choice and two taps on the map', () => {
    const { onAct, onStep, tap } = mount({ board: acting() });
    press(/Longsword/);
    tap(5, 2);
    expect(onAct).not.toHaveBeenCalled();
    tap(5, 2);
    expect(onAct).toHaveBeenCalledWith({
      rosterId: 'c0',
      id: expect.any(String),
      turn: '1:me',
      act: { type: 'attack', attackId: '0', target: 'orc' },
    });
    expect(onStep).not.toHaveBeenCalled();
  });

  it('§242: asks what Sneak Attack dice are given up for, and forgets it at the next attack', () => {
    const cunning = { trades: [{ id: 'trip', name: 'Trip', cost: 1 }, { id: 'withdraw', name: 'Withdraw', cost: 1 }], most: 1, dice: 3 };
    const { onAct } = mount({ board: acting({ turn: turn({ attacks: [
      { id: '0', label: 'Rapier', targets: ['orc'], cunning }, { id: '1', label: 'Dagger', targets: ['orc'], cunning },
    ] }) }) });
    const lit = (name: RegExp) => screen.getByRole('button', { name }).getAttribute('aria-pressed');
    press(/Rapier/);
    press(/^Trip/);
    press(/^Withdraw/);
    expect([lit(/^Trip/), lit(/^Withdraw/)]).toEqual(['false', 'true']);
    press(/Never mind/);
    press(/Dagger/);
    expect(lit(/^Withdraw/)).toBe('false');
    press(/^Trip/);
    press(/^Orc/);
    press(/^Attack with Dagger/);
    expect(onAct.mock.calls[0][0].act).toEqual({ type: 'attack', attackId: '1', target: 'orc', cunning: ['trip'] });
  });

  it('§233: says what makes a shot a bad one before it is taken', () => {
    mount({ board: acting({ turn: turn({ attacks: [{ id: '0', label: 'Shortbow', targets: ['orc', 'elf'], far: ['elf'], crowded: true }] }) }) });
    expect(screen.getByRole('button', { name: /Shortbow/ }).textContent).toContain('enemy beside you');
    press(/Shortbow/);
    expect(screen.getByText(/An enemy beside you puts it at disadvantage/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Elf/ }).textContent).toContain('long range');
    expect(screen.getByRole('button', { name: /^Orc/ }).textContent).not.toContain('long range');
  });

  it('and a press on the token itself counts as one', () => {
    const { onAct } = mount({ board: acting() });
    press(/Longsword/);
    const orc = document.querySelector('.dmap-token[data-at="5,2"]')!;
    for (let i = 0; i < 2; i++) {
      fireEvent.pointerDown(orc, { button: 0 });
      fireEvent.pointerUp(orc);
      fireEvent.click(orc);
    }
    expect(onAct).toHaveBeenCalledTimes(1);
  });

  it('or a name in the list and the button, and asks only once while it waits', () => {
    const { onAct } = mount({ board: acting() });
    press(/Fire Bolt/);
    press('Orc');
    press(/^Cast Fire Bolt: Orc/);
    press(/^Cast Fire Bolt: Orc/);
    expect(onAct).toHaveBeenCalledTimes(1);
    expect(onAct.mock.calls[0][0].act).toEqual({ type: 'cast', spellId: 'bolt', slot: 0, targets: ['orc'] });
    expect(said()).toMatch(/asking/i);
  });

  it('§241: says which of its effects a spell is cast for', () => {
    const hex = { id: 'hex', label: 'Hex', level: 1, targets: ['orc', 'elf'], ways: [{ slot: 1, level: 1, picks: 1 }, { slot: 2, level: 2, picks: 1 }], choices: [{ id: 'str', label: 'Strength' }, { id: 'wis', label: 'Wisdom' }] };
    const { onAct } = mount({ board: acting({ turn: turn({ spells: [hex] }) }) });
    const pressed = () => within(screen.getByRole('group', { name: 'What it does' })).getAllByRole('button', { pressed: true }).map((b) => b.textContent);
    press(/^Hex/);
    expect(pressed()).toEqual(['Strength']);
    press('Wisdom');
    // Another slot is still the same casting. Putting it down is not.
    fireEvent.change(screen.getByRole('combobox', { name: 'Which slot' }), { target: { value: '2' } });
    expect(pressed()).toEqual(['Wisdom']);
    press('Never mind');
    press(/^Hex/);
    expect(pressed()).toEqual(['Strength']);
    press('Wisdom');
    press('Orc');
    press(/^Cast Hex: Orc/);
    expect(onAct.mock.calls[0][0].act).toEqual({ type: 'cast', spellId: 'hex', slot: 1, targets: ['orc'], choice: 'wis' });
  });

  it('§248: casts one the app has nothing for at nobody, or at whoever is named', () => {
    const bless = { id: 'bless', label: 'Bless', level: 1, told: true as const, targets: ['orc', 'elf'], ways: [{ slot: 1, level: 1, picks: 2 }] };
    const step = { id: 'step', label: 'Misty Step', level: 2, told: true as const, targets: [], ways: [{ slot: 2, level: 2, picks: 1 }] };
    const go = (chip: RegExp, names: RegExp[], button: RegExp) => {
      const { onAct } = mount({ board: acting({ turn: turn({ spells: [bless, step] }) }) });
      press(chip);
      expect(screen.getByText(/DM settles what it does/)).toBeTruthy();
      names.forEach((n) => press(n));
      press(button);
      cleanup();
      return onAct.mock.calls[0][0].act;
    };
    expect(go(/^Misty Step/, [], /^Cast Misty Step$/)).toEqual({ type: 'cast', spellId: 'step', slot: 2, targets: [] });
    expect(go(/^Bless/, [/^Orc/, /^Elf/], /^Cast Bless: Orc, Elf/).targets).toEqual(['orc', 'elf']);
    expect(go(/^Bless/, [], /^Cast Bless$/).targets).toEqual([]);
  });

  it('will not aim where it cannot reach', () => {
    const { onAct, tap } = mount({ board: acting() });
    press(/Longsword/);
    tap(7, 2);
    tap(7, 2);
    expect(onAct).not.toHaveBeenCalled();
    expect(said()).toMatch(/cannot be aimed there/);
  });

  it('aims every dart, two at one of them, with the slot asked for', () => {
    const { onAct } = mount({ board: acting() });
    press(/Magic Missile/);
    fireEvent.change(screen.getByLabelText('Which slot'), { target: { value: '2' } });
    for (const name of [/^Orc/, /^Orc/, /^Elf/]) press(name);
    expect((screen.getByRole('button', { name: /^Cast/ }) as HTMLButtonElement).disabled).toBe(true);
    press(/^Elf/);
    press(/^Cast/);
    expect(onAct.mock.calls[0][0].act).toEqual({
      type: 'cast',
      spellId: 'darts',
      slot: 2,
      targets: ['orc', 'orc', 'elf', 'elf'],
    });
  });

  it('asks before it ends the turn', () => {
    const { onAct } = mount({ board: acting() });
    press('End turn');
    expect(onAct).not.toHaveBeenCalled();
    press('End my turn');
    expect(onAct.mock.calls[0][0].act).toEqual({ type: 'end' });
  });

  it('says what happened, and puts the weapon down', () => {
    const { again } = mount({ board: acting() });
    press(/Longsword/);
    press('Orc');
    press(/^Attack with/);
    again({
      board: acting({
        turn: turn({ attacks: [], left: { action: false, bonus: true } }),
        told: { id: 'a', turn: '1:me', lines: ['Wren — Longsword 17: hit, 8 slashing to Orc.'] },
      }),
    });
    expect(screen.getByRole('log').textContent).toMatch(/hit, 8 slashing/);
    expect(screen.getByRole('button', { name: 'End turn' })).toBeTruthy();
    expect(said()).not.toMatch(/asking/i);
  });

  it('has nothing to press on somebody else’s turn', () => {
    mount({ board: acting({ steps: { combatantId: 'other', tiles: [] }, turn: turn({ combatantId: 'other' }) }) });
    expect(screen.queryByRole('button', { name: 'End turn' })).toBeNull();
  });
});

describe('§178: more than one floor', () => {
  afterEach(cleanup);
  const layout = { rooms: [], corridors: [], doors: [], traps: [], storeys: 2, flights: [{ x: 3, y: 2 }] };
  const floor = (n: number) => screen.getByRole('button', { name: new RegExp(`^Floor ${n}`) });

  it('takes the stairs by choosing where they come out, and the board goes along', () => {
    const upstairs = { steps: { combatantId: 'me', tiles: [{ at: { x: 1003, y: 2 } }] }, layout };
    const { onStep, tap, again } = mount({ board: board(upstairs) });
    expect(floor(1)).toHaveAccessibleName('Floor 1, 2 here');
    fireEvent.click(floor(2));
    tap(3, 2);
    tap(3, 2);
    expect(onStep).toHaveBeenCalledWith({ rosterId: 'c0', to: { x: 1003, y: 2 } });
    fireEvent.click(floor(1));
    again({
      board: board({
        ...upstairs,
        tokens: [{ id: 'me', label: 'W', at: { x: 1003, y: 2 }, kind: 'character', title: 'Wren' }],
      }),
    });
    expect(floor(2)).toHaveAttribute('aria-pressed', 'true');
  });

  it('has no floors to pick from on a map with one', () => {
    mount();
    expect(screen.queryByRole('group', { name: 'Floor' })).toBeNull();
  });
});
