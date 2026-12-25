// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TableTab } from './TableTab';
import { activeEncounter, updateEncounter } from '../storage';
import type { Roster } from '../storage';
import { addCharacter, addMonster, emptyEncounter, placeCombatant, startEncounter } from '../encounter';
import { fixtureMonster } from '../test/fight';
import { buildOf, rosterOf } from '../test/factories';

afterEach(cleanup);

it('§244: the DM names a quarry from the bonus action, and it is not there to name twice', async () => {
  const user = userEvent.setup();
  const build = buildOf({ name: 'Vex', classes: [{ classId: 'harrier', level: 1 }] });
  let enc = addCharacter({ ...emptyEncounter(), mapRooms: 0 }, 'c0', { initiative: 30 });
  enc = addMonster(enc, fixtureMonster('ogre'), { rng: () => 0.5 });
  const [vex, ogre] = enc.combatants;
  enc = placeCombatant(placeCombatant(enc, vex.id, { x: 5, y: 5 }), ogre.id, { x: 6, y: 5 });
  let roster: Roster = updateEncounter(rosterOf(build), startEncounter(enc));
  const onChange = vi.fn();
  const ui = () => <TableTab roster={roster} onChange={onChange} bestiary={[]} ruleset="2024" />;
  const view = render(ui());
  onChange.mockImplementation((next: Roster) => { roster = next; view.rerender(ui()); });

  await user.click((await screen.findAllByRole('button', { name: /^Bonus/ }))[0]);
  onChange.mockClear();
  await user.click(await screen.findByRole('button', { name: 'Name a quarry takes the bonus action' }));
  await user.click(screen.getByRole('button', { name: /^Ogre$/ }));

  await waitFor(() => expect(activeEncounter(roster).called).toEqual([{ by: vex.id, on: ogre.id, kind: 'quarry' }]));
  expect(roster.entries[0].play.turn.bonusAction).toBe(true);
  // One gesture is one undo.
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: /^Name a quarry/ })).toBeNull();
});
