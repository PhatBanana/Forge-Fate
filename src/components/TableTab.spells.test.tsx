// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TableTab } from './TableTab';
import { activeEncounter, updateEncounter, updatePlay } from '../storage';
import type { Roster } from '../storage';
import { addCharacter, addMonster, emptyEncounter, placeCombatant, startEncounter } from '../encounter';
import { castingOf } from '../casting';
import { addZone } from '../zones';
import { spellById } from '../data/spells2024';
import { deriveBuild } from '../engine/character';
import { placeGuardians } from '../fightGuardians';
import { fixtureMonster } from '../test/fight';
import { buildOf, rosterOf, wizard } from '../test/factories';

/**
 * §202 on the DM's screen: the two doors the rules modules cannot see, the
 * turn button and the legendary buttons.
 */

afterEach(cleanup);

function setup(initial: Roster) {
  const onChange = vi.fn();
  let roster = initial;
  const view = render(<TableTab roster={roster} onChange={onChange} bestiary={[]} ruleset="2024" />);
  onChange.mockImplementation((next: Roster) => {
    roster = next;
    view.rerender(<TableTab roster={roster} onChange={onChange} bestiary={[]} ruleset="2024" />);
  });
  return {
    get roster() {
      return roster;
    },
    get log() {
      return (activeEncounter(roster).log ?? []).map((line) => line.text).join('\n');
    },
  };
}

/** A cleric and one monster on the board, with the monster up first or second. */
function fight(monsterId: string, monsterFirst: boolean) {
  const build = buildOf({
    name: 'Brother Cade', ruleset: '2024', classes: [{ classId: 'cleric', level: 9 }],
    preparedIds: ['spirit-guardians'], defenses: { ...wizard().defenses, shield: false },
  });
  let enc = addCharacter({ ...emptyEncounter(), mapRooms: 0 }, 'c0', { initiative: monsterFirst ? 1 : 30 });
  enc = addMonster(enc, fixtureMonster(monsterId), { rng: () => 0.5 });
  const [cleric, monster] = enc.combatants;
  enc = { ...enc, combatants: enc.combatants.map((c) => (c.id === monster.id ? { ...c, initiative: 15 } : c)) };
  enc = placeCombatant(placeCombatant(enc, cleric.id, { x: 5, y: 5 }), monster.id, { x: 7, y: 5 });
  return { roster: updateEncounter(rosterOf(build), startEncounter(enc)), build, cleric, monster };
}

describe('§202 on the DM’s screen', () => {
  it('bites who ends a turn in the aura', async () => {
    const user = userEvent.setup();
    const { roster: started, build, cleric } = fight('goblin', true);
    const paid = { ...started.entries[0].play, concentratingOn: 'Spirit Guardians' };
    const casting = castingOf(deriveBuild(build), paid, spellById('spirit-guardians', '2024')!, 3)!;
    const view = setup(placeGuardians(updatePlay(started, 'c0', paid), cleric.id, casting, []));

    await user.click(await screen.findByRole('button', { name: /end turn/i }));

    await waitFor(() => expect(view.log).toMatch(/ends their turn in Spirit Guardians/));
  });

  it('stamps a mark with the turn its creature fell in, not the next one', async () => {
    const user = userEvent.setup();
    const { roster: started, cleric, monster } = fight('goblin', true);
    const marked = updateEncounter(
      updatePlay(started, 'c0', { ...started.entries[0].play, concentratingOn: 'Hex' }),
      addZone(
        { ...activeEncounter(started), marks: [{ by: cleric.id, on: monster.id, spell: 'Hex' }] },
        {
          label: 'Fire', shape: 'sphere', at: { x: 7, y: 5 }, feet: 5, angle: 0, tint: 0,
          effect: { damage: { dice: '100', type: 'fire' }, onEndTurn: true },
        },
      ),
    );
    const view = setup(marked);

    await user.click(await screen.findByRole('button', { name: /end turn/i }));

    await waitFor(() => expect(activeEncounter(view.roster).marks?.[0].dropped).toBe(`1:${monster.id}`));
  });

  it('arms a legendary save and spends what it costs', async () => {
    const user = userEvent.setup();
    const { roster, monster } = fight('adult-red-dragon', true);
    const view = setup(roster);

    await user.click(await screen.findByRole('button', { name: /^Wing Attack/ }));
    await user.click(screen.getByRole('button', { name: /^Resolve on 1/ }));

    expect(view.log).toMatch(/uses Wing Attack.*\(2 legendary\)/);
    expect(view.log).toMatch(/DEX save .*DC 22/);
    expect(activeEncounter(view.roster).combatants.find((c) => c.id === monster.id))
      .toMatchObject({ legendarySpent: 2 });
  });
});

it('§241: picks what Hex is on from the bar, and the rail says so', async () => {
  const user = userEvent.setup();
  const { roster, monster } = fight('goblin', false);
  roster.entries[0].build = {
    ...roster.entries[0].build, classes: [{ classId: 'warlock', level: 3 }], spellIds: ['hex'], preparedIds: ['hex'], weapons: { magicBonus: {} },
  };
  const view = setup(roster);

  await user.click((await screen.findAllByRole('button', { name: /^Bonus/ }))[0]);
  await user.click(await screen.findByRole('button', { name: /cast a spell/i }));
  await user.click((await screen.findAllByRole('button', { name: /Hex/ }))[0]);
  await user.click(await screen.findByRole('button', { name: 'Wisdom' }));
  expect(screen.getByRole('button', { name: 'Wisdom' }).getAttribute('aria-pressed')).toBe('true');
  await user.click(screen.getAllByRole('button', { name: /^Goblin/ }).find((b) => b.classList.contains('hud-target'))!);

  expect(activeEncounter(view.roster).marks).toMatchObject([{ on: monster.id, spell: 'Hex', ability: 'wis' }]);
  await user.click(screen.getByRole('button', { name: /^Show Goblin/ }));
  await waitFor(() => expect(document.querySelector('.rail-held')?.textContent)
    .toMatch(/Hex from Brother Cade: disadvantage on Wisdom checks/));
});
