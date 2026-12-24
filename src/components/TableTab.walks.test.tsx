// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TableTab } from './TableTab';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from '../encounter';
import type { EncounterState, Square } from '../encounter';
import { activeEncounter, updateEncounter, updatePlay } from '../storage';
import type { Roster } from '../storage';
import type { StepAsk } from '../playersView';
import { claimSeat } from '../seats';
import { fixtureMonster } from '../test/fight';
import { fighter, rosterOf, wizard } from '../test/factories';

/** §202: what stops a walk halfway, and what the rest of the turn makes of it. */
const start = (foes: { id: string; at: Square }[], first: 'us' | 'them', change: (r: Roster) => Roster = (r) => r) => {
  let enc: EncounterState = { ...emptyEncounter(), mapRooms: 0, mapSize: 'small' };
  enc = addCharacter(enc, 'c0', { initiative: first === 'us' ? 30 : 1 });
  enc = addCharacter(enc, 'c1', { initiative: 0 });
  const [a, b] = enc.combatants;
  enc = placeCombatant(placeCombatant(enc, a.id, { x: 2, y: 2 }), b.id, { x: 2, y: 20 });
  for (const foe of foes) {
    enc = addMonster(enc, fixtureMonster(foe.id), { rng: () => 0.5 });
    enc = placeCombatant(enc, enc.combatants.at(-1)!.id, foe.at);
  }
  return change(updateEncounter(rosterOf(fighter(), wizard()), nextTurn(enc).encounter));
};

function table(initial: Roster) {
  let roster = initial;
  let steps: StepAsk[] = [];
  let redraw = () => {};
  const draw = () => (
    <TableTab
      roster={roster}
      onChange={(next) => { roster = next; redraw(); }}
      bestiary={[]}
      ruleset="2014"
      seats={claimSeat([], 'c0')}
      onPlayersView={() => {}}
      steps={steps}
      onStepDone={() => { steps = []; }}
    />
  );
  const { rerender } = render(draw());
  redraw = () => rerender(draw());
  redraw();
  const enc = () => activeEncounter(roster);
  return {
    enc,
    at: (i: number) => enc().combatants.find((c) => c.kind === 'character' && c.rosterId === `c${i}`)!.at,
    foe: () => enc().combatants.find((c) => c.kind === 'monster')!,
    play: () => roster.entries[0].play,
    log: () => (enc().log ?? []).map((l) => l.text).join('\n'),
    async step(to: Square) {
      steps = [{ rosterId: 'c0', to }];
      redraw();
      await vi.waitFor(() => expect(steps).toHaveLength(0));
      redraw();
    },
  };
}

/** A web nobody gets out of, held by the wizard. */
const webbed = (at: Square) => (r: Roster): Roster => {
  const enc = activeEncounter(r);
  const by = enc.combatants.find((c) => c.kind === 'character' && c.rosterId === 'c1')!.id;
  return updatePlay(
    updateEncounter(r, {
      ...enc,
      zones: [{ id: 'z9', label: 'Web', shape: 'cube', at, feet: 5, angle: 0, tint: 0, rounds: 600, condition: { id: 'web', ruleset: '2014', by, dc: 40 } }],
    }),
    'c1', { ...r.entries[1].play, concentratingOn: 'Web' },
  );
};
const ready = async () => {
  await vi.waitFor(() => expect(document.querySelector('.dmap')).toBeTruthy());
  // The stat blocks arrive after the screen does.
  await new Promise((done) => setTimeout(done, 300));
};

describe('§202: a walk that is stopped', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('is not finished by somebody the opportunity attack has hold of', async () => {
    const t = table(start([{ id: 'giant-frog', at: { x: 3, y: 2 } }], 'us'));
    await ready();
    vi.spyOn(Math, 'random').mockReturnValue(0.94);
    await t.step({ x: 2, y: 6 });
    expect(t.log()).toMatch(/grappled and restrained/);
    expect(t.log()).not.toMatch(/is free/);
    expect(t.at(0)).toEqual({ x: 2, y: 2 });
    expect(t.play().conditions).toContain('grappled');
  });

  it('nor by somebody it has dropped', async () => {
    const t = table(start([{ id: 'wolf', at: { x: 3, y: 2 } }], 'us', (r) => updatePlay(r, 'c0', { ...r.entries[0].play, currentHp: 1 })));
    await ready();
    vi.spyOn(Math, 'random').mockReturnValue(0.94);
    await t.step({ x: 2, y: 6 });
    expect(t.play().currentHp).toBe(0);
    expect(t.at(0)).toEqual({ x: 2, y: 2 });
  });

  it('gives the second swing what the first one did to them', async () => {
    const t = table(start([{ id: 'giant-frog', at: { x: 3, y: 2 } }, { id: 'giant-frog', at: { x: 1, y: 2 } }], 'us'));
    await ready();
    vi.spyOn(Math, 'random').mockReturnValue(0.94);
    await t.step({ x: 2, y: 6 });
    const bites = t.log().split('\n').filter((line) => /Bite \d+/.test(line)).reverse();
    expect(bites).toHaveLength(2);
    expect(bites[0]).not.toMatch(/restrained/);
    expect(bites[1]).toMatch(/restrained/);
  });

  it('does not bite from where the web stopped it', async () => {
    const t = table(start([{ id: 'wolf', at: { x: 8, y: 2 } }], 'them', (r) => {
      const enc = activeEncounter(r);
      return webbed({ x: 6, y: 2 })(updateEncounter(r, {
        ...enc,
        terrain: Object.fromEntries([1, 3].flatMap((y) => [4, 5, 6, 7, 8].map((x) => [`${x},${y}`, 'wall' as const]))),
      }));
    }));
    await ready();
    vi.spyOn(Math, 'random').mockReturnValue(0.3);
    fireEvent.click(await screen.findByRole('button', { name: 'Run it' }));
    expect(t.log()).toMatch(/Wolf[^\n]*Web[^\n]*restrained/);
    expect(t.log()).not.toMatch(/Bite/);
    expect(t.foe()).not.toHaveProperty('actionSpent', true);
  });
});
