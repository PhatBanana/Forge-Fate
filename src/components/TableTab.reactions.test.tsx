// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { TableTab } from './TableTab';
import { addCharacter, addMonster, currentCombatant, emptyEncounter, nextTurn, placeCombatant, turnKeyOf } from '../encounter';
import type { TableTalkHandle } from './useTableTalk';
import type { ThrowPart } from '../tableTalk';
import type { EncounterState } from '../encounter';
import { activeEncounter, updateEncounter, updatePlay } from '../storage';
import type { Roster } from '../storage';
import { setTurnSlot } from '../play';
import type { PlayersView } from '../playersView';
import type { ActAsk } from '../seatTurn';
import { claimSeat } from '../seats';
import { fixtureMonster } from '../test/fight';
import { fighter, rosterOf, wizard } from '../test/factories';
import type { ClassId } from '../types';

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

let made = 0;
const readied = (r: Roster) => {
  const { play } = r.entries[0];
  return updatePlay(r, 'c0', { ...play, turn: { ...play.turn, stance: 'ready' } });
};

async function table(initial: Roster, { seated = ['c0'], watched = true, up = 'monster' }: { seated?: string[]; watched?: boolean; up?: 'monster' | 'character' } = {}) {
  let roster = initial;
  let view: PlayersView | null = null;
  let steps: ActAsk[] = [];
  const refused: (string | undefined)[] = [];
  const seats = seated.reduce((all, id) => claimSeat(all, id), claimSeat([], 'nobody'));
  const onPlayersView = (next: PlayersView | null) => {
    view = next;
  };
  const throwFight = vi.fn<(parts: ThrowPart[]) => void>();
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
      talk={{ lines: [], pings: [], lastRoll: null, sound: {}, throwFight } as unknown as TableTalkHandle}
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
  if (up === 'monster') await vi.waitFor(() => expect(document.querySelector('.rail-monster .cmd-menu')).toBeTruthy());
  return {
    enc,
    goblin,
    throwFight,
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
    answer(rosterId: string, question: string, take: boolean, id?: string) {
      return this.act(rosterId, { type: 'react', question, take }, question, id);
    },
    async act(rosterId: string, act: ActAsk['act'], turn: string, id = `a${(made += 1)}`) {
      const before = refused.length;
      steps = [{ rosterId, id, turn, act }];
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

describe('§258: what a creature will not do', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });
  const menu = () => within(document.querySelector('.rail-monster .cmd-menu') as HTMLElement);

  it('plans no walk towards whoever frightened it', async () => {
    const scared = (r: Roster) => {
      const enc = activeEncounter(r);
      return updateEncounter(r, {
        ...enc,
        combatants: enc.combatants.map((c) =>
          c.kind === 'monster' ? { ...c, conditions: ['frightened' as const], conditionSources: { frightened: enc.combatants.find((o) => o.kind === 'character' && o.rosterId === 'c0')!.id } } : c),
      });
    };
    const t = await table(start(scared, FAR, 'wolf'), { seated: [] });
    const run = await screen.findByRole('button', { name: 'Run it' });
    expect(document.querySelector('.rail-plan-why')!.textContent).toMatch(/get no closer/);
    fireEvent.click(run);
    expect(t.goblin().at!.x).toBeGreaterThanOrEqual(FAR.x);
    expect(t.log()).not.toMatch(/Bite/);
  });

  it('spends nothing on a stomp at somebody standing, and stomps them once they are down', async () => {
    const t = await table(start(undefined, FROM, 'elephant'), { seated: [] });
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const stomp = () => {
      for (const name of [/^Attack/, /^Stomp/]) {
        const one = menu().queryByRole('button', { name });
        if (one) fireEvent.click(one);
      }
      const down = document.querySelector('.dmap-token.character')!;
      fireEvent.pointerDown(down);
      fireEvent.pointerUp(down);
      fireEvent.click(down);
    };
    stomp();
    expect(t.log()).toBe('Elephant — Stomp: Basher is not prone.');
    expect(t.goblin().actionSpent).toBeFalsy();
    t.change((r) => updatePlay(r, 'c0', { ...r.entries[0].play, conditions: ['prone'] }));
    stomp();
    await vi.waitFor(() => expect(t.log()).toMatch(/Stomp \d+ vs AC/));
    expect(t.goblin().actionSpent).toBe(true);
  });
});

describe('§204: a hit that waits for an answer', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  /** The wizard in the fighter's place, a hand free, a wolf beside them. */
  const bitten = (change: (r: Roster) => Roster = (r) => r, at = FROM) =>
    start((r) => {
      const build = wizard();
      const mage = { ...build, preparedIds: ['shield'], weapons: { ...build.weapons, mainHandId: 'dagger', offHandId: undefined }, defenses: { ...build.defenses, armorId: 'none' as const, shield: false } };
      return change({ ...r, entries: r.entries.map((e, i) => (i ? e : { ...e, build: mage })) });
    }, at, 'wolf');
  const runIt = async () => fireEvent.click(await screen.findByRole('button', { name: 'Run it' }));
  const press = (name: string | RegExp) => fireEvent.click(within(prompt()!).getByRole('button', { name }));
  const reply = async (t: Awaited<ReturnType<typeof table>>, choice?: string) => {
    const [q] = t.asks();
    return t.act('c0', { type: 'react', question: q.id, take: !!choice, ...(choice ? { choice } : {}) }, q.id);
  };

  it('writes nothing until the player has said, then does all of it at once', async () => {
    const t = await table(bitten());
    const dice = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const before = JSON.stringify(t.enc());
    await runIt();
    expect(JSON.stringify(t.enc())).toBe(before);
    expect(t.asks()).toEqual([{
      id: expect.any(String), rosterId: 'c0', when: 'hit', who: 'Wolf', with: 'Bite', total: 15,
      choices: [{ id: 'shield', label: 'Shield, level 1 slot' }],
    }]);
    expect(prompt()!.textContent).toMatch(/is hit by Bite \(15\)/);
    // The die it is asked about is the one that counts, whatever comes next.
    dice.mockReturnValue(0.99);
    expect(await reply(t, 'shield')).toBeUndefined();
    await vi.waitFor(() => expect(t.log()).toMatch(/Bite 15 vs AC \d+.*: miss/));
    expect(t.play(0)).toMatchObject({ currentHp: null, slotsSpent: expect.arrayContaining([1]), turn: { reaction: true, shield: true } });
    expect(prompt()).toBeNull();
    expect(t.asks()).toEqual([]);
    const { told } = t.view()!.board;
    expect(told!.lines.join()).toMatch(/casts Shield.*misses/);
    expect(JSON.stringify(told)).not.toMatch(/vs AC/);
    // One step, so one undo takes back the bite, the slot and the reaction.
    fireEvent.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(t.play(0).turn.reaction).toBe(false);
    expect(t.play(0).slotsSpent[0] ?? 0).toBe(0);
    expect(t.log()).not.toMatch(/Bite/);
  });

  it('§226: throws its dice once, with the answer, and not again on an undo', async () => {
    const t = await table(bitten());
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    await runIt();
    expect(prompt()).toBeTruthy();
    expect(t.throwFight).not.toHaveBeenCalled();
    press('Take it');
    await vi.waitFor(() => expect(t.throwFight).toHaveBeenCalledTimes(1));
    const [parts] = t.throwFight.mock.calls[0];
    expect(parts).toMatchObject([
      { from: null, secret: true, by: expect.stringMatching(/^Wolf/), what: 'Bite to hit', dice: [{ sides: 20, value: 11 }], total: 15 },
      { from: null, secret: true, what: 'Bite damage' },
      { from: 'c0', what: 'STR save', dice: [{ sides: 20, value: 11 }] },
    ]);
    fireEvent.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(t.log()).not.toMatch(/Bite/);
    expect(t.throwFight).toHaveBeenCalledTimes(1);
  });

  it('§246: breathes and bites in one step', async () => {
    const t = await table(start(undefined, FROM, 'chimera'));
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const run = await screen.findByRole('button', { name: 'Run it' });
    expect(document.querySelector('.rail-plan-why')!.textContent).toMatch(/2 attacks, and uses Fire Breath on /);
    fireEvent.click(run);
    await vi.waitFor(() => expect(t.log()).toMatch(/uses Fire Breath/));
    expect(t.log()).toMatch(/Claws \d+ vs AC/);
    expect(t.goblin()).toMatchObject({ actionSpent: true, recharge: { 'Fire Breath': false } });
    fireEvent.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(t.log()).not.toMatch(/Fire Breath|Claws/);
    expect(t.goblin().recharge?.['Fire Breath']).not.toBe(false);
  });

  it('shows the phones no walk that has not been walked yet', async () => {
    const t = await table(bitten(undefined, { x: 6, y: 2 }));
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const wolf = () => t.view()!.board.tokens.find((one) => one.id === t.goblin().id)!;
    await runIt();
    expect(prompt()).toBeTruthy();
    expect(wolf()).toMatchObject({ at: { x: 6, y: 2 } });
    expect(wolf().walk ?? wolf().lunge).toBeUndefined();
    press('Take it');
    await vi.waitFor(() => expect(wolf().walk?.seq).toBe(1));
    expect(wolf().at).toEqual(wolf().walk!.route.at(-1));
  });

  it('lands for whoever takes it, from the phone or the DM’s own screen', async () => {
    for (const how of ['phone', 'dm'] as const) {
      const t = await table(bitten());
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      await runIt();
      if (how === 'phone') await reply(t);
      else press('Take it');
      await vi.waitFor(() => expect(t.log()).toMatch(/Bite 15 vs AC \d+.*: hit/));
      expect(t.play(0).turn.reaction).toBe(false);
      cleanup();
    }
  });

  it('asks the DM when nobody sits there, and only the DM', async () => {
    const t = await table(bitten(), { seated: ['c1'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    await runIt();
    expect(t.asks()).toEqual([]);
    expect(prompt()!.textContent).not.toMatch(/phone/);
    press(/^Shield/);
    expect(t.log()).toMatch(/: miss/);
  });

  it('keeps the turn from ending under it, and can be called off', async () => {
    const t = await table(bitten());
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const before = JSON.stringify(t.enc());
    await runIt();
    fireEvent.click(screen.getByRole('button', { name: /end turn/i }));
    await runIt();
    expect(prompt()).toBeTruthy();
    press('Call it off');
    expect(prompt()).toBeNull();
    expect(JSON.stringify(t.enc())).toBe(before);
  });

  it('takes no answer from anybody else, nor one that was not offered', async () => {
    const t = await table(bitten(), { seated: ['c0', 'c1'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    await runIt();
    const [q] = t.asks();
    expect(await t.act('c1', { type: 'react', question: q.id, take: true, choice: 'shield' }, q.id)).toBe('That is not yours to answer.');
    expect(await reply(t, 'wish')).toBe('You cannot do that now.');
    expect(await t.act('c0', { type: 'react', question: 'old', take: true, choice: 'shield' }, 'old')).toBe('That moment has passed.');
    expect(prompt()).toBeTruthy();
  });

  it('is worked out on the fight as it is by the time they answer', async () => {
    const t = await table(bitten());
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    await runIt();
    // The DM took the reaction away meanwhile: the Shield never goes up.
    t.change((r) => updatePlay(r, 'c0', setTurnSlot(r.entries[0].play, 'reaction', true)));
    await reply(t, 'shield');
    await vi.waitFor(() => expect(t.log()).toMatch(/: hit/));
    expect(t.play(0).slotsSpent[0] ?? 0).toBe(0);
  });
});

describe('§260: a turn that waits for an answer', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  /** A warlock on fire, by the goblin's hand, at one edge of their own turn. */
  const burning = (at: 'start' | 'end') =>
    start((r) => {
      const base = wizard();
      const build = {
        ...base, classes: [{ classId: 'warlock' as const, level: 5 }], spellIds: ['hellish-rebuke'], preparedIds: ['hellish-rebuke'],
        weapons: { magicBonus: {} }, defenses: { ...base.defenses, armorId: 'none' as const, shield: false },
      };
      const enc = activeEncounter(r);
      const [me, , goblin] = enc.combatants;
      const fire = {
        id: 'fire', on: me.id, by: goblin.id, label: 'Burning', conditions: [], save: { ability: 'dex' as const, dc: 10, spell: false },
        passes: 0, fails: 0, harms: { at, dice: '1d4', type: 'fire' },
      };
      const lit = updateEncounter(r, { ...enc, afflictions: [fire] });
      return { ...lit, entries: lit.entries.map((e, i) => (i ? e : { ...e, build })) };
    });
  const endTurn = () => fireEvent.click(screen.getByRole('button', { name: /end turn/i }));
  const up = (t: Awaited<ReturnType<typeof table>>) => currentCombatant(t.enc());

  it.each(['start', 'end'] as const)('asks about the %s of one, and writes it all as one step', async (at) => {
    const t = await table(burning(at));
    if (at === 'end') endTurn();
    const was = up(t)!.id;
    const before = JSON.stringify(t.enc());
    endTurn();
    expect(JSON.stringify(t.enc())).toBe(before);
    expect(t.asks()).toMatchObject([{ rosterId: 'c0', when: 'hurt', who: 'Goblin', with: 'Hellish Rebuke' }]);
    // Pressed again, it is still waiting.
    endTurn();
    expect(JSON.stringify(t.enc())).toBe(before);
    const [q] = t.asks();
    await t.act('c0', { type: 'react', question: q.id, take: true, choice: q.choices![0].id }, q.id);
    await vi.waitFor(() => expect(up(t)!.id).not.toBe(was));
    expect(t.log()).toMatch(/casts Hellish Rebuke/);
    expect(t.goblin().hp).toBeLessThan(90);
    expect(t.play(0).pactSpent).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(up(t)!.id).toBe(was);
    expect(t.goblin().hp).toBe(90);
    expect(t.play(0).pactSpent).toBe(0);
  });

  it('goes on without a word when it is let go', async () => {
    const t = await table(burning('start'));
    const was = up(t)!.id;
    endTurn();
    const [q] = t.asks();
    await t.act('c0', { type: 'react', question: q.id, take: false }, q.id);
    await vi.waitFor(() => expect(up(t)!.id).not.toBe(was));
    expect(t.log()).not.toMatch(/Hellish Rebuke/);
    expect(t.goblin().hp).toBe(90);
  });
});

describe('§263: an aura walked past somebody', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('asks whoever it burnt, and the walk waits', async () => {
    const t = await table(start((r) => {
      const base = wizard();
      const build = {
        ...base, classes: [{ classId: 'warlock' as const, level: 5 }], spellIds: ['hellish-rebuke'], preparedIds: ['hellish-rebuke'],
        weapons: { magicBonus: {} }, defenses: { ...base.defenses, armorId: 'none' as const, shield: false },
      };
      const enc = activeEncounter(r);
      const goblin = enc.combatants[2];
      const lit = updateEncounter(r, {
        ...enc,
        combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, concentratingOn: 'Spirit Guardians' } : c)),
        zones: [{
          id: 'aura', label: 'Spirit Guardians', shape: 'sphere' as const, at: goblin.at!, feet: 15, angle: 0, tint: 3, rounds: 100,
          effect: { spell: true, damage: { dice: '1d4', type: 'radiant' } }, guardians: { by: goblin.id, edition: '2024' as const, spared: [] },
        }],
      });
      return { ...lit, entries: lit.entries.map((e, i) => (i ? e : { ...e, build })) };
    }, { x: 9, y: 2 }));
    t.walk(5, 2);
    expect(t.goblin().at).toEqual({ x: 9, y: 2 });
    const [q] = t.asks();
    expect(q).toMatchObject({ rosterId: 'c0', when: 'hurt', who: 'Goblin', with: 'Hellish Rebuke' });
    await t.act('c0', { type: 'react', question: q.id, take: true, choice: q.choices![0].id }, q.id);
    await vi.waitFor(() => expect(t.goblin().at).toEqual({ x: 5, y: 2 }));
    expect(t.goblin().hp).toBeLessThan(90);
    expect(t.play(0).pactSpent).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(t.goblin()).toMatchObject({ at: { x: 9, y: 2 }, hp: 90 });
  });
});

describe('§205: a spell that waits for an answer', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  /** A sorcerer who could counter, and a mage twenty feet off. */
  const facing = (change: (r: Roster) => Roster = (r) => r) =>
    start((r) => {
      const base = wizard();
      const build = {
        ...base, classes: [{ classId: 'sorcerer' as const, level: 9 }], spellIds: ['counterspell', 'hold-person', 'magic-missile'], preparedIds: [],
        weapons: { magicBonus: {} }, defenses: { ...base.defenses, armorId: 'none' as const, shield: false },
      };
      return change({ ...r, entries: r.entries.map((e, i) => (i ? e : { ...e, build })) });
    }, { x: 6, y: 2 }, 'mage');
  const menu = () => within(document.querySelector('.rail-monster .cmd-menu') as HTMLElement);
  const castIt = (name: RegExp) => {
    fireEvent.click(menu().getByRole('button', { name: /^Abilities/ }));
    fireEvent.click(menu().getByRole('button', { name: /^Spellcasting/ }));
    fireEvent.click(menu().getByRole('button', { name }));
  };
  const reply = async (t: Awaited<ReturnType<typeof table>>, choice?: string) => {
    const [q] = t.asks();
    return t.act('c0', { type: 'react', question: q.id, take: !!choice, ...(choice ? { choice } : {}) }, q.id);
  };

  it('is stopped from the phone, with the slot and the action gone', async () => {
    const t = await table(facing());
    const before = JSON.stringify(t.enc());
    castIt(/^Fireball/);
    expect(JSON.stringify(t.enc())).toBe(before);
    expect(t.asks()).toEqual([{
      id: expect.any(String), rosterId: 'c0', when: 'casts', who: 'Mage', with: 'Fireball',
      choices: [{ id: 'counterspell-slot-3', label: 'Counterspell, level 3 slot' }],
    }]);
    expect(await reply(t, 'counterspell-slot-3')).toBeUndefined();
    // §214: the mage may stop that in turn, and the DM is asked for it.
    await vi.waitFor(() => expect(prompt()!.textContent).toMatch(/casting Counterspell/));
    fireEvent.click(within(prompt()!).getByRole('button', { name: /let/i }));
    await vi.waitFor(() => expect(t.log()).toMatch(/Mage’s Fireball fails/));
    expect(t.goblin()).toMatchObject({ actionSpent: true, usesSpent: { '3rd-level slots': 1 } });
    expect(t.play(0)).toMatchObject({ slotsSpent: expect.arrayContaining([1]), turn: { reaction: true } });
    // Nothing is left in the DM's hand to put down.
    expect(document.querySelector('.hud-aim-banner')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(t.goblin().actionSpent).toBeFalsy();
    expect(t.play(0).turn.reaction).toBe(false);
  });

  it('is put down once it is let go, and a cantrip asks nobody', async () => {
    const t = await table(facing());
    castIt(/^Fireball/);
    fireEvent.click(within(prompt()!).getByRole('button', { name: /let/i }));
    expect(prompt()).toBeNull();
    expect(t.log()).not.toMatch(/fails/);
    expect(t.goblin()).toMatchObject({ actionSpent: true, usesSpent: { '3rd-level slots': 1 } });
    expect(document.querySelector('.hud-aim-banner')!.textContent).toMatch(/Fireball/);
    cleanup();
    const other = await table(facing());
    castIt(/^Fire Bolt/);
    expect(prompt()).toBeNull();
    expect(other.goblin().actionSpent).toBe(true);
  });

  it('asks the DM for the mage when it is a character casting from a phone', async () => {
    const t = await table(facing((r) => updateEncounter(r, nextTurn(activeEncounter(r)).encounter)), { up: 'character' });
    const turn = turnKeyOf(t.enc());
    const mage = t.goblin().id;
    // The stat blocks load by themselves, and a target is offered once they have.
    await vi.waitFor(() => expect(t.view()!.board.turn!.spells.find((s) => s.id === 'hold-person')!.targets).toContain(mage));
    expect(await t.act('c0', { type: 'cast', spellId: 'hold-person', slot: 2, targets: [mage] }, turn)).toBeUndefined();
    expect(t.asks()).toEqual([]);
    expect(t.play(0).turn.action).toBe(false);
    expect(prompt()!.textContent).toMatch(/Hold Person/);
    fireEvent.click(within(prompt()!).getByRole('button', { name: /^Counterspell, level 3, 3 left/ }));
    // §214: and the one casting is asked to stop that, on their phone.
    expect(t.asks()).toMatchObject([{ when: 'casts', who: 'Mage', with: 'Counterspell' }]);
    await reply(t);
    expect(t.log()).toMatch(/Mage casts Counterspell on .*Hold Person/);
    expect(t.goblin()).toMatchObject({ reactionSpent: true, conditions: [] });
    expect(t.play(0).slotsSpent[1]).toBe(1);
    expect(t.play(0).turn.action).toBe(true);
    expect(t.play(0).concentratingOn).toBeFalsy();
    expect(t.view()!.board.told!.lines.join()).toMatch(/Hold Person fails/);
  });

  it('tells the phone how its spell went when the counter was not enough', async () => {
    const t = await table(facing((r) => updateEncounter(r, nextTurn(activeEncounter(r)).encounter)), { up: 'character' });
    const mage = t.goblin().id;
    await vi.waitFor(() => expect(t.view()!.board.turn!.spells.find((s) => s.id === 'hold-person')!.targets).toContain(mage));
    vi.spyOn(Math, 'random').mockReturnValue(0);
    await t.act('c0', { type: 'cast', spellId: 'hold-person', slot: 4, targets: [mage] }, turnKeyOf(t.enc()));
    fireEvent.click(within(prompt()!).getByRole('button', { name: /^Counterspell, level 3/ }));
    // §214: with a Counterspell of their own to answer it, which they keep.
    await reply(t);
    const said = t.view()!.board.told!.lines.join(' / ');
    expect(said).toMatch(/It is not enough/);
    expect(said).toMatch(/paralyzed/i);
    expect(said).not.toMatch(/vs DC/);
  });

  it('§206: is what "Run it" casts, stopped or landed as one step', async () => {
    const t = await table(facing((r) => {
      const enc = activeEncounter(r);
      return updateEncounter(r, { ...enc, combatants: enc.combatants.filter((c) => c.kind === 'monster' || c.rosterId === 'c0') });
    }));
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const before = JSON.stringify(t.enc());
    const run = await screen.findByRole('button', { name: 'Run it' });
    expect(document.querySelector('.rail-plan-why')!.textContent).toMatch(/Casts Cone of Cold on .* \(level 5, 1 left\)/);
    fireEvent.click(run);
    expect(t.asks()).toMatchObject([{ when: 'casts', who: 'Mage', with: 'Cone of Cold' }]);
    expect(JSON.stringify(t.enc())).toBe(before);
    await reply(t);
    await vi.waitFor(() => expect(t.play(0).currentHp).not.toBeNull());
    expect(t.goblin()).toMatchObject({ actionSpent: true, usesSpent: { '5th-level slots': 1 } });
    // Nothing is left to point: it has landed.
    expect(document.querySelector('.hud-aim-banner')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(t.play(0).currentHp).toBeNull();
    expect(t.goblin().usesSpent ?? {}).toEqual({});
  });
});

/** §267: the DM presses the same buttons a phone does. */
describe('§267: what a class does, from the DM’s tray', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });
  const as = (classId: ClassId, level: number, subclassId: string, play = {}) => start((r) => {
    const roster = { ...r, entries: r.entries.map((e, i) => (i ? e : { ...e, build: { ...e.build, classes: [{ classId, level, subclassId }] } })) };
    const up = updateEncounter(roster, nextTurn(activeEncounter(roster)).encounter);
    return updatePlay(up, 'c0', { ...up.entries[0].play, ...play });
  }, { x: 6, y: 2 });
  const press = async (name: RegExp) => fireEvent.click(await screen.findByRole('button', { name }));

  it('shoves with the mind at whoever is picked, as one step', async () => {
    const t = await table(as('adept', 3, 'discipline-of-the-open-hand-mind'), { up: 'character' });
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    await press(/^Action/);
    await press(/^Telekinetic Hand, push/);
    await press(/^Goblin/);
    expect(t.goblin().at).toEqual({ x: 10, y: 2 });
    expect(t.play(0).turn.action).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(t.goblin().at).toEqual({ x: 6, y: 2 });
    expect(t.play(0).turn.action).toBe(false);
  });

  it('does one that is not done to anybody at a press', async () => {
    const t = await table(as('reckoner', 5, 'ledger-of-blood', { currentHp: 20, resourcesSpent: { 'reckoner:reckonings': 1 } }), { up: 'character' });
    await press(/^Bonus/);
    await press(/^Blood Price/);
    expect(t.play(0).currentHp).toBe(15);
  });

  it('offers what a hit has earned beside the other things a hit may have added', async () => {
    const t = await table(as('harrier', 3, 'discipline-of-the-net'), { up: 'character' });
    t.change((r) => {
      const { play } = r.entries[0];
      return updatePlay(r, 'c0', { ...play, turn: { ...play.turn, nudges: [{ on: turnKeyOf(activeEncounter(r)), id: t.goblin().id, kind: 'reel' }] } });
    });
    await press(/^Action/);
    await press(/^Reel: Goblin/);
    expect(t.goblin().at).toEqual({ x: 4, y: 2 });
  });
});

/** §268: what a class does about somebody else's trouble. */
describe('§268: a friend who may step in, and a swing that is not a reaction', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });
  const being = (r: Roster, i: number, classId: ClassId, level: number, subclassId?: string): Roster =>
    ({ ...r, entries: r.entries.map((e, n) => (n === i ? { ...e, build: { ...e.build, ruleset: '2024', classes: [{ classId, level, subclassId }] } } : e)) });
  const reckoning = (level: number, turn = {}) => start((r) => {
    const enc = activeEncounter(r);
    const [me, , goblin] = enc.combatants;
    const next = updateEncounter(being(r, 0, 'reckoner', level), { ...enc, called: [{ by: me.id, on: goblin.id, kind: 'reckoning' }] });
    return updatePlay(next, 'c0', { ...next.entries[0].play, turn: { ...next.entries[0].play.turn, ...turn } });
  });

  it('asks the friend and not the one who was bitten, and does it as one step', async () => {
    const t = await table(start((r) => {
      const enc = activeEncounter(r);
      return updateEncounter(being(r, 1, 'adept', 3, 'discipline-of-the-still-mind'), placeCombatant(enc, enc.combatants[1].id, { x: 2, y: 6 }));
    }, FROM, 'wolf'), { seated: ['c0', 'c1'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.8);
    fireEvent.click(await screen.findByRole('button', { name: 'Run it' }));
    await vi.waitFor(() => expect(t.asks()).toHaveLength(1));
    const [q] = t.asks();
    expect(q).toMatchObject({ rosterId: 'c1', when: 'aid', with: 'Wolf hits Basher with Bite', choices: [{ id: 'still' }] });
    expect(q.free).toBeUndefined();
    expect(prompt()!.textContent).toMatch(/may step in: Wolf hits Basher with Bite/);
    expect(t.log()).not.toMatch(/Bite/);
    expect(await t.act('c1', { type: 'react', question: q.id, take: true, choice: 'still' }, q.id)).toBeUndefined();
    await vi.waitFor(() => expect(t.log()).toMatch(/uses Still for Basher: \d+ less damage/));
    expect(t.play(1).turn.reaction).toBe(true);
    expect(t.play(0).turn.reaction).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(t.play(1).turn.reaction).toBe(false);
    expect(t.log()).not.toMatch(/Bite/);
  });

  it('swings at a called creature that leaves with the reaction already gone, and says so', async () => {
    const t = await table(reckoning(9, { reaction: true }));
    vi.spyOn(Math, 'random').mockReturnValue(0.7);
    t.walk(FAR.x, FAR.y);
    expect(t.asks()).toMatchObject([{ rosterId: 'c0', when: 'leaves', free: true }]);
    await t.answer('c0', t.asks()[0].id, true);
    await vi.waitFor(() => expect(t.goblin().at).toEqual(FAR));
    expect(t.log()).toMatch(/Called In, and it is not their reaction/);
    expect(t.goblin().hp).toBeLessThan(90);
  });

  it('keeps the reaction, and swings at one that disengaged', async () => {
    const t = await table(reckoning(9), { seated: [] });
    vi.spyOn(Math, 'random').mockReturnValue(0.7);
    t.change((r) => {
      const enc = activeEncounter(r);
      return updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, stance: 'disengage' as const } : c)) });
    });
    t.walk(FAR.x, FAR.y);
    expect(t.log()).toMatch(/Called In/);
    expect(t.play(0).turn.reaction).toBe(false);
    cleanup();

    const young = await table(reckoning(8, { reaction: true }), { seated: [] });
    young.walk(FAR.x, FAR.y);
    expect(young.goblin().at).toEqual(FAR);
    expect(young.goblin().hp).toBe(90);
  });
});
