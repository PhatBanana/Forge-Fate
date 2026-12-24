// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { TableTab } from './TableTab';
import { addCharacter, emptyEncounter, nextTurn, placeCombatant } from '../encounter';
import type { EncounterState } from '../encounter';
import { activeEncounter, updateEncounter } from '../storage';
import type { Roster } from '../storage';
import type { PlayersView, StepAsk } from '../playersView';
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
  const draw = (steps: StepAsk[] = []) => (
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
  return {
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
