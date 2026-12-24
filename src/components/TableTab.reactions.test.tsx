// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { TableTab } from './TableTab';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from '../encounter';
import type { EncounterState } from '../encounter';
import { activeEncounter, updateEncounter, updatePlay } from '../storage';
import type { Roster } from '../storage';
import { setTurnSlot } from '../play';
import type { PlayersView } from '../playersView';
import type { ActAsk } from '../seatTurn';
import { claimSeat } from '../seats';
import { fixtureMonster } from '../test/fight';
import { fighter, rosterOf, wizard } from '../test/factories';

/**
 * §196. The DM's end of a reaction: a goblin beside the fighter is walked away
 * by hand, and the walk waits for whoever answers first.
 */
const FROM = { x: 3, y: 2 };
const FAR = { x: 7, y: 2 };
const start = (change: (r: Roster) => Roster = (r) => r, goblinAt = FROM, monster = 'goblin'): Roster => {
  let enc: EncounterState = { ...emptyEncounter(), mapRooms: 0, mapSize: 'small' };
  enc = addCharacter(enc, 'c0', { initiative: 10 });
  enc = addCharacter(enc, 'c1', { initiative: 5 });
  const [a, b] = enc.combatants;
  enc = placeCombatant(placeCombatant(enc, a.id, { x: 2, y: 2 }), b.id, { x: 2, y: 20 });
  enc = addMonster(enc, fixtureMonster(monster), { rng: () => 0.5 });
  enc = {
    ...enc,
    combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, initiative: 30, hp: 90, maxHp: 90 } : c)),
  };
  enc = placeCombatant(enc, enc.combatants[2].id, goblinAt);
  return change(updateEncounter(rosterOf(fighter(), wizard()), nextTurn(enc).encounter));
};

const readied = (r: Roster) => {
  const { play } = r.entries[0];
  return updatePlay(r, 'c0', { ...play, turn: { ...play.turn, stance: 'ready' } });
};

async function table(initial: Roster, { seated = ['c0'], watched = true }: { seated?: string[]; watched?: boolean } = {}) {
  let roster = initial;
  let view: PlayersView | null = null;
  let steps: ActAsk[] = [];
  const refused: (string | undefined)[] = [];
  const seats = seated.reduce((all, id) => claimSeat(all, id), claimSeat([], 'nobody'));
  const onPlayersView = (next: PlayersView | null) => {
    view = next;
  };
  let redraw = () => {}; // the fog is first explored as it mounts
  const draw = () => (
    <TableTab
      roster={roster}
      onChange={(next) => {
        roster = next;
        redraw();
      }}
      bestiary={[]}
      ruleset="2014"
      seats={seats}
      onPlayersView={watched ? onPlayersView : undefined}
      steps={steps}
      onStepDone={(_ask, why) => {
        refused.push(why);
        steps = [];
      }}
    />
  );
  const { rerender } = render(draw());
  redraw = () => rerender(draw());
  redraw();
  const enc = () => activeEncounter(roster);
  const goblin = () => enc().combatants.find((c) => c.kind === 'monster') as Extract<EncounterState['combatants'][number], { kind: 'monster' }>;
  const map = () => document.querySelector('.dmap') as SVGSVGElement;
  // The goblin is up and in the rail; the menu comes with the stat blocks.
  await vi.waitFor(() => expect(document.querySelector('.rail-monster .cmd-menu')).toBeTruthy());
  return {
    enc,
    goblin,
    view: () => view,
    asks: () => view?.board.asks ?? [],
    play: (i: number) => roster.entries[i].play,
    log: () => (enc().log ?? []).map((l) => l.text).join('\n'),
    change: (to: (r: Roster) => Roster) => {
      roster = to(roster);
      rerender(draw());
    },
    /** Move, and a click on the square, as the DM does it. */
    walk: (x: number, y: number) => {
      const move = within(document.querySelector('.rail-monster .cmd-menu') as HTMLElement).queryByRole('button', { name: /^Move/ });
      if (move) fireEvent.click(move);
      fireEvent.keyDown(window, { key: '0' });
      map().getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270, x: 0, y: 0 }) as DOMRect;
      fireEvent.pointerDown(map(), { clientX: x * 10 + 5, clientY: y * 10 + 5 });
    },
    async answer(rosterId: string, question: string, take: boolean, id = `a${Math.random()}`) {
      const before = refused.length;
      steps = [{ rosterId, id, turn: question, act: { type: 'react', question, take } }];
      rerender(draw());
      await vi.waitFor(() => expect(refused.length).toBeGreaterThan(before));
      rerender(draw());
      return refused.at(-1);
    },
  };
}
const prompt = () => screen.queryByRole('group', { name: 'Reactions' });

describe('§196: a reaction, on the DM’s screen', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('takes itself, as it always did, when nobody sits in that chair or nobody is listening', async () => {
    for (const how of [{ seated: ['c1'] }, { watched: false }]) {
      const t = await table(start(), how);
      t.walk(FAR.x, FAR.y);
      expect(t.goblin().at).toEqual(FAR);
      expect(t.log()).toMatch(/opportunity attack/);
      expect(t.play(0).turn.reaction).toBe(true);
      cleanup();
    }
  });

  it('holds the walk with nothing rolled, and asks the phone without a number in it', async () => {
    const t = await table(start());
    const before = JSON.stringify(t.enc());
    t.walk(FAR.x, FAR.y);
    expect(JSON.stringify(t.enc())).toBe(before);
    expect(t.asks()).toEqual([{ id: expect.any(String), rosterId: 'c0', when: 'leaves', who: 'Goblin', with: expect.any(String) }]);
    expect(prompt()!.textContent).toMatch(/may swing as Goblin leaves/);
  });

  it('swings when the player says so, by the DM’s own dice, once', async () => {
    const t = await table(start());
    vi.spyOn(Math, 'random').mockReturnValue(0.7);
    t.walk(FAR.x, FAR.y);
    const [q] = t.asks();
    expect(await t.answer('c0', q.id, true, 'tap')).toBeUndefined();
    await vi.waitFor(() => expect(t.goblin().at).toEqual(FAR));
    const { hp } = t.goblin();
    expect(hp).toBeLessThan(90);
    expect(t.play(0).turn.reaction).toBe(true);
    expect(t.log().match(/opportunity attack/g)).toHaveLength(1);
    expect(prompt()).toBeNull();
    expect(t.asks()).toEqual([]);
    const { told } = t.view()!.board;
    expect(told!.lines.join()).toMatch(/swings as Goblin leaves.*hit, \d+/);
    expect(JSON.stringify(told)).not.toMatch(/AC|\bhp\b/);
    // The same tap again, and then a new one for a question that is gone.
    expect(await t.answer('c0', q.id, true, 'tap')).toBeUndefined();
    expect(await t.answer('c0', q.id, true)).toBe('That moment has passed.');
    expect(t.goblin().hp).toBe(hp);
  });

  it('lets it go for nothing', async () => {
    const t = await table(start());
    t.walk(FAR.x, FAR.y);
    await t.answer('c0', t.asks()[0].id, false);
    await vi.waitFor(() => expect(t.goblin().at).toEqual(FAR));
    expect(t.goblin().hp).toBe(90);
    expect(t.play(0).turn.reaction).toBe(false);
    expect(t.log()).toMatch(/lets Goblin go/);
  });

  it('is answered by the DM for a phone that says nothing, and the phone is then too late', async () => {
    const t = await table(start());
    t.walk(FAR.x, FAR.y);
    const [q] = t.asks();
    fireEvent.click(within(prompt()!).getByRole('button', { name: /swings$/ }));
    await vi.waitFor(() => expect(t.goblin().at).toEqual(FAR));
    expect(t.play(0).turn.reaction).toBe(true);
    expect(t.asks()).toEqual([]);
    expect(await t.answer('c0', q.id, false)).toBe('That moment has passed.');
  });

  it('is not somebody else’s to answer', async () => {
    const t = await table(start(), { seated: ['c0', 'c1'] });
    t.walk(FAR.x, FAR.y);
    expect(await t.answer('c1', t.asks()[0].id, true)).toBe('That is not yours to answer.');
    expect(t.goblin().at).toEqual(FROM);
    expect(prompt()).toBeTruthy();
  });

  it('can be called off, and goes with the turn it was in', async () => {
    const t = await table(start());
    t.walk(FAR.x, FAR.y);
    fireEvent.click(within(prompt()!).getByRole('button', { name: 'Call off the move' }));
    expect(prompt()).toBeNull();
    expect(t.goblin().at).toEqual(FROM);
    t.walk(FAR.x, FAR.y);
    const [q] = t.asks();
    fireEvent.click(screen.getByRole('button', { name: /end turn/i }));
    expect(prompt()).toBeNull();
    expect(await t.answer('c0', q.id, true)).toBe('That moment has passed.');
    expect(t.goblin().at).toEqual(FROM);
  });

  it('does not wait on a reaction that was spent meanwhile', async () => {
    const t = await table(start());
    t.walk(FAR.x, FAR.y);
    t.change((r) => updatePlay(r, 'c0', setTurnSlot(r.entries[0].play, 'reaction', true)));
    await vi.waitFor(() => expect(t.goblin().at).toEqual(FAR));
    expect(t.goblin().hp).toBe(90);
    expect(prompt()).toBeNull();
  });

  it('asks about a readied attack, and one let go is still held', async () => {
    const t = await table(start(readied, FAR));
    t.walk(FROM.x, FROM.y);
    expect(t.asks()).toMatchObject([{ rosterId: 'c0', when: 'arrives', who: 'Goblin' }]);
    await t.answer('c0', t.asks()[0].id, false);
    await vi.waitFor(() => expect(t.goblin().at).toEqual(FROM));
    expect(t.play(0).turn).toMatchObject({ reaction: false, stance: 'ready' });
    cleanup();

    const again = await table(start(readied, FAR));
    again.walk(FROM.x, FROM.y);
    await again.answer('c0', again.asks()[0].id, true);
    await vi.waitFor(() => expect(again.goblin().at).toEqual(FROM));
    expect(again.log()).toMatch(/readied attack fires/);
    expect(again.play(0).turn.reaction).toBe(true);
    expect(again.play(0).turn.stance).toBeUndefined();
  });

  it('carries on with the rest of a monster’s turn once it is answered', async () => {
    // A wolf has nothing but its teeth, so its turn is a walk and then a bite.
    const t = await table(start(readied, FAR, 'wolf'));
    fireEvent.click(await screen.findByRole('button', { name: 'Run it' }));
    expect(t.goblin().at).toEqual(FAR);
    expect(t.log()).not.toMatch(/Bite/);
    await t.answer('c0', t.asks()[0].id, false);
    await vi.waitFor(() => expect(t.log()).toMatch(/Wolf — Bite \d+ vs AC/));
    expect(t.goblin().at).not.toEqual(FAR);
  });

  it('does not name one coming round a corner, or send its turn’s name', async () => {
    const wall = Object.fromEntries([
      ...Array.from({ length: 5 }, (_, y) => [`5,${y}`, 'wall' as const]),
      ...Array.from({ length: 36 }, (_, x) => [`${x},10`, 'wall' as const]),
    ]);
    const t = await table(start((r) => updateEncounter(readied(r), { ...activeEncounter(r), fog: true, terrain: wall }), FAR));
    expect(t.view()!.board.tokens.some((k) => k.id === t.goblin().id)).toBe(false);
    t.walk(3, 3);
    expect(t.asks()).toEqual([{ id: expect.any(String), rosterId: 'c0', when: 'arrives', with: expect.any(String) }]);
    expect(JSON.stringify(t.view()!.board)).not.toContain(t.goblin().id);
    await t.answer('c0', t.asks()[0].id, true);
    await vi.waitFor(() => expect(t.goblin().at).toEqual({ x: 3, y: 3 }));
    const { told } = t.view()!.board;
    expect(told!.lines[0]).toMatch(/was ready for Goblin/);
    expect(told!.turn).not.toContain(t.goblin().id);
  });

  it('asks nobody about a creature the party cannot see', async () => {
    const t = await table(start((r) => {
      const enc = activeEncounter(r);
      return updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hidden: 30 } : c)) });
    }));
    t.walk(FAR.x, FAR.y);
    expect(t.asks()).toEqual([]);
    expect(t.goblin().at).toEqual(FAR);
  });
});
