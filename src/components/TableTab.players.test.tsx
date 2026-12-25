// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TableTab } from './TableTab';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from '../encounter';
import type { EncounterState } from '../encounter';
import { activeEncounter, updateEncounter } from '../storage';
import type { Roster } from '../storage';
import type { PlayersView, StepAsk } from '../playersView';
import type { Gate } from '../engine/edges';
import type { Act, ActAsk } from '../seatTurn';
import { fixtureMonster } from '../test/fight';
import { fighter, rosterOf, wizard } from '../test/factories';

/**
 * §170. The DM's end of a player's step: it goes through the same rules a
 * click would, whoever the DM has selected, and is refused out loud.
 */
const start = (change: (enc: EncounterState) => EncounterState): Roster => {
  let enc: EncounterState = { ...emptyEncounter(), mapRooms: 0, mapSize: 'small' };
  enc = addCharacter(enc, 'c0', { initiative: 20 });
  enc = addCharacter(enc, 'c1', { initiative: 10 });
  const [a, b] = enc.combatants;
  enc = placeCombatant(placeCombatant(enc, a.id, { x: 2, y: 2 }), b.id, { x: 6, y: 2 });
  return updateEncounter(rosterOf(fighter(), wizard()), change(enc));
};

function table(initial: Roster) {
  let roster = initial;
  let view: PlayersView | null = null;
  const onStepDone = vi.fn();
  const onPlayersView = (next: PlayersView | null) => {
    view = next;
  };
  const draw = (steps: (StepAsk | ActAsk)[] = []) => (
    <TableTab
      roster={roster}
      onChange={(next) => {
        roster = next;
      }}
      bestiary={[]}
      ruleset="2014"
      onPlayersView={onPlayersView}
      steps={steps}
      onStepDone={onStepDone}
    />
  );
  const { rerender } = render(draw());
  const put = async (...asks: (StepAsk | ActAsk)[]) => {
    onStepDone.mockClear();
    const waiting = [...asks];
    while (waiting.length) {
      const before = onStepDone.mock.calls.length;
      rerender(draw([...waiting]));
      await vi.waitFor(() => expect(onStepDone.mock.calls.length).toBeGreaterThan(before));
      waiting.shift();
    }
    rerender(draw());
    return onStepDone.mock.calls.map((call) => call[1] as string | undefined);
  };
  return {
    put,
    /** §173. The turn is the one on the board unless a test says otherwise. */
    act: (rosterId: string, act: Act, id = `ask${Math.random()}`, turn = view!.board.turn?.key ?? 'none') =>
      put({ rosterId, id, turn, act }),
    enc: () => activeEncounter(roster),
    play: (i: number) => roster.entries[i].play,
    async ask(rosterId: string, x: number, y: number) {
      onStepDone.mockClear();
      const step = { rosterId, to: { x, y } };
      rerender(draw([step]));
      await vi.waitFor(() => expect(onStepDone).toHaveBeenCalled());
      rerender(draw());
      return onStepDone.mock.calls[0][1] as string | undefined;
    },
    at: (rosterId: string) =>
      activeEncounter(roster).combatants.find((c) => c.kind === 'character' && c.rosterId === rosterId)!.at,
    moved: () => roster.entries[0].play.turn.moved,
    view: () => view,
  };
}

const running = (enc: EncounterState) => nextTurn(enc).encounter;

describe('a player’s step, on the DM’s screen', () => {
  afterEach(cleanup);

  it('walks them in a fight and charges their movement', async () => {
    const t = table(start(running));
    expect(await t.ask('c0', 4, 2)).toBeUndefined();
    expect(t.at('c0')).toEqual({ x: 4, y: 2 });
    expect(t.moved()).toBe(10);
    // And the next picture they get has them standing there.
    expect(t.view()!.board.tokens.some((k) => k.at.x === 4 && k.at.y === 2)).toBe(true);
  });

  it('refuses another’s turn, an occupied square and the far side of the map', async () => {
    const t = table(start(running));
    expect(await t.ask('c1', 6, 3)).toBe('It is not your turn.');
    expect(await t.ask('c0', 6, 2)).toBe('Something is in the way.');
    expect(await t.ask('c0', 30, 20)).toBe('You cannot get there this turn.');
    expect(t.at('c0')).toEqual({ x: 2, y: 2 });
  });

  it('lets them roam before the fight, on their own feet', async () => {
    const wall = Object.fromEntries(Array.from({ length: 27 }, (_, y) => [`20,${y}`, 'wall' as const]));
    const t = table(start((enc) => ({ ...enc, terrain: wall })));
    expect(await t.ask('c1', 18, 20)).toBeUndefined();
    expect(t.at('c1')).toEqual({ x: 18, y: 20 });
    expect(await t.ask('c1', 25, 20)).toMatch(/no way there/);
  });
});

describe('§227: drawing on the DM’s map', () => {
  afterEach(cleanup);
  const line = [40, 40, 80, 40];
  const ask = (rosterId: string, draw: StepAsk['draw']): StepAsk => ({ rosterId, to: { x: 2, y: 2 }, draw });
  const lines = (t: ReturnType<typeof table>) => (t.enc().drawings ?? []).map((s) => `${s.by} ${s.id} ${s.tint}`);
  /** The DM's map opens close in on the corner, at forty pixels to a square. */
  const drag = (...at: [number, number][]) => {
    const map = document.querySelector('.dmap') as SVGSVGElement;
    map.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270 }) as DOMRect;
    const [first, ...rest] = at.map(([x, y]) => ({ clientX: x * 40, clientY: y * 40, button: 0, pointerId: 1 }));
    fireEvent.pointerDown(map, first);
    rest.forEach((to) => fireEvent.pointerMove(map, to));
    fireEvent.pointerUp(map, rest.at(-1) ?? first);
  };

  it('takes a player’s line on anybody’s turn, in their name and ink', async () => {
    const t = table(start(running));
    expect(await t.put(ask('c1', { id: 'one', line }))).toEqual([undefined]);
    expect(await t.put(ask('c0', { id: 'two', line }))).toEqual([undefined]);
    expect(lines(t).map((s) => s.split(' ').slice(-2).join(' '))).toEqual(['one 2', 'two 1']);
    expect(t.at('c0')).toEqual({ x: 2, y: 2 });
    expect(t.view()!.board.drawings).toHaveLength(2);
    // Nobody rubs out another's.
    await t.put(ask('c0', { id: 'one' }));
    expect(lines(t)).toHaveLength(2);
    await t.put(ask('c0', {}));
    expect(lines(t)).toHaveLength(1);
  });

  it('refuses a stranger, and a line off the map', async () => {
    const t = table(start(running));
    expect(await t.put(ask('nobody', { id: 'a', line }))).toEqual(['The DM does not have that character.']);
    expect(await t.put(ask('c0', { id: 'a', line: [40, 40, 9000, 40] }))).toEqual(['You do not know that ground yet.']);
    expect(lines(t)).toEqual([]);
  });

  it('draws with the pen, moves nobody, and Ctrl+Z rubs out only the DM’s', async () => {
    const t = table(start(running));
    await t.put(ask('c1', { id: 'theirs', line }));
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }));
    // Down on the fighter's own token.
    drag([2.5, 2.5], [4, 2.5], [4, 6]);
    await t.put();
    expect(t.enc().drawings![1]).toMatchObject({ from: null, tint: 0, line: [40, 40, 64, 40, 64, 96] });
    expect(t.at('c0')).toEqual({ x: 2, y: 2 });
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await t.put();
    expect(lines(t)).toHaveLength(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Draw' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('leaves drawings alone when a step is undone', async () => {
    const t = table(start(running));
    await t.ask('c0', 4, 2);
    await t.put(ask('c1', { id: 'theirs', line }));
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await t.put();
    expect(t.at('c0')).toEqual({ x: 2, y: 2 });
    expect(lines(t)).toHaveLength(1);
  });
});

/** §220. */
describe('a player at a door', () => {
  afterEach(cleanup);
  const DOOR = { x: 3, y: 2, w: 0, h: 1 };
  const walled = (gates: Gate[], change: (enc: EncounterState) => EncounterState = (e) => e) =>
    start((enc) =>
      change({
        ...enc,
        mapLayout: { rooms: [{ id: 1, x: 1, y: 1, w: 12, h: 10 }], corridors: [], doors: [], gates },
      }),
    );
  const swing = (door = DOOR, rosterId = 'c0') => ({ rosterId, to: { x: 2, y: 2 }, door });

  it('opens and shuts it before the fight, at no cost', async () => {
    const t = table(walled([DOOR]));
    expect(await t.put(swing(), swing(), swing())).toEqual([undefined, undefined, undefined]);
    expect(t.enc().mapLayout!.gates).toEqual([{ ...DOOR, open: true }]);
    expect(t.enc().log![0].text).toMatch(/ opens a door\.$/);
    expect(t.play(0).turn.handled).toBeUndefined();
    expect(t.view()!.board.layout.gates).toEqual([{ ...DOOR, open: true }]);
    expect(await t.put(swing(DOOR, 'c1'))).toEqual(['You are not beside that door.']);
  });

  it('is free once a turn, then the action, then not at all', async () => {
    const t = table(walled([DOOR], running));
    expect(t.view()!.board.turn!.door).toBe('free');
    await t.put(swing());
    expect(t.view()!.board.turn).toMatchObject({ door: 'action', left: { action: true } });
    await t.put(swing());
    expect(t.view()!.board.turn).toMatchObject({ left: { action: false } });
    expect(t.view()!.board.turn!.door).toBeUndefined();
    expect((await t.put(swing()))[0]).toMatch(/your action is spent/);
    expect(t.enc().mapLayout!.gates).toEqual([DOOR]);
    expect(await t.put(swing(DOOR, 'c1'))).toEqual(['It is not your turn.']);
  });

  it('finds a locked one locked, and is not told before', async () => {
    const t = table(walled([{ ...DOOR, locked: true }], running));
    expect(t.view()!.board.layout.gates).toEqual([DOOR]);
    expect(await t.put(swing())).toEqual(['It is locked.']);
    expect(t.play(0).turn.handled).toBeUndefined();
  });
});

/** §173. The rest of the turn, by the DM's own rules and dice. */
describe('a player’s turn, on the DM’s screen', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const withGoblin = (more: (enc: EncounterState) => EncounterState = (e) => e) =>
    start((enc) => {
      const next = addMonster(enc, fixtureMonster('goblin'), { rng: () => 0.5 });
      const goblin = next.combatants[2];
      return more(running(placeCombatant(next, goblin.id, { x: 3, y: 2 })));
    });
  const ready = async (initial: Roster) => {
    const t = table(initial);
    // The stat blocks are fetched, and an ask waits for them.
    await vi.waitFor(() => expect(t.view()?.board.turn?.attacks[0]?.targets).toHaveLength(1));
    const goblin = t.enc().combatants.find((c) => c.kind === 'monster')!;
    const hp = () => (t.enc().combatants.find((c) => c.id === goblin.id) as { hp: number }).hp;
    const swing: Act = { type: 'attack', attackId: '0', target: goblin.id };
    return { ...t, goblin, hp, swing };
  };

  it('swings, spends the action and tells the players without the armour class', async () => {
    const t = await ready(withGoblin());
    const full = t.hp();
    vi.spyOn(Math, 'random').mockReturnValue(0.7);
    expect(await t.act('c0', t.swing, 'one')).toEqual([undefined]);
    expect(t.hp()).toBeLessThan(full);
    expect(t.play(0).turn.action).toBe(true);
    expect(t.enc().log![0].text).toMatch(/vs AC/);
    const { told, turn } = t.view()!.board;
    expect(told!.lines[0]).toMatch(/hit, \d+ .* to Goblin/);
    expect(turn!.swings).toBe(1); // a level 5 fighter's Extra Attack
    expect(JSON.stringify([told, turn])).not.toMatch(/AC|\bhp\b|maxHp/);
  });

  it('does one tap once, however often it arrives', async () => {
    const tough = (enc: EncounterState) => ({
      ...enc,
      combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 90, maxHp: 90 } : c)),
    });
    const t = await ready(withGoblin(tough));
    vi.spyOn(Math, 'random').mockReturnValue(0.7);
    await t.act('c0', t.swing, 'one');
    const after = t.hp();
    expect(await t.act('c0', t.swing, 'one')).toEqual([undefined]);
    expect(t.hp()).toBe(after);
    // A second tap is a second ask: Extra Attack answers it, and not a third.
    expect(await t.act('c0', t.swing, 'two')).toEqual([undefined]);
    expect(t.hp()).toBeLessThan(after);
    expect(await t.act('c0', t.swing, 'three')).toEqual(['Your action is spent.']);
  });

  it('refuses another’s turn, a turn gone by and a target nobody offered', async () => {
    const t = await ready(withGoblin());
    const before = JSON.stringify(t.enc());
    expect(await t.act('c1', t.swing)).toEqual(['It is not your turn.']);
    expect(await t.act('c0', t.swing, 'old', '0:gone')).toEqual(['That turn is over.']);
    expect(await t.act('c0', { ...t.swing, target: 'forged' } as Act)).toEqual([expect.stringMatching(/cannot reach/)]);
    expect(JSON.stringify(t.enc())).toBe(before);
  });

  it('ends the turn, once, and the next ask from them is refused', async () => {
    const t = await ready(withGoblin());
    const key = t.view()!.board.turn!.key;
    expect(await t.act('c0', { type: 'end' }, 'end')).toEqual([undefined]);
    const { turnIndex } = t.enc();
    expect(turnIndex).toBe(1);
    await t.act('c0', { type: 'end' }, 'end', key);
    expect(t.enc().turnIndex).toBe(1);
    expect(await t.act('c0', { type: 'end' }, 'again', key)).toEqual(['It is not your turn.']);
  });

  it('takes a walk and the swing after it in order, neither losing the other', async () => {
    const t = await ready(withGoblin());
    vi.spyOn(Math, 'random').mockReturnValue(0.7);
    const full = t.hp();
    const turn = t.view()!.board.turn!.key;
    await t.put({ rosterId: 'c0', to: { x: 3, y: 3 } }, { rosterId: 'c0', id: 'x', turn, act: t.swing });
    expect(t.at('c0')).toEqual({ x: 3, y: 3 });
    expect(t.play(0).turn).toMatchObject({ moved: 5, action: true });
    expect(t.hp()).toBeLessThan(full);
  });

  it('offers and takes nothing with the switch off', async () => {
    localStorage.setItem('dnd-forge:players-move:v1', '0');
    try {
      const t = table(withGoblin());
      await vi.waitFor(() => expect(t.view()).not.toBeNull());
      expect(t.view()!.board.turn).toBeNull();
      expect(await t.act('c0', { type: 'end' })).toEqual([expect.stringMatching(/DM is taking the turns/)]);
    } finally {
      localStorage.clear();
    }
  });
});
