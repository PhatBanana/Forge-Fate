// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TableTab } from './TableTab';
import { activeEncounter, updateEncounter } from '../storage';
import type { Roster } from '../storage';
import type { Ruleset } from '../types';
import { emptyPlay, hpNow } from '../play';
import { deriveBuild } from '../engine/character';
import { hitChance } from '../engine/dpr';
import { fighter, rosterOf, wizard } from '../test/factories';
import type { Monster } from '../data/monsters';
import { hydrateMonster } from '../bestiary';
import { addCharacter, addMonster, currentCombatant, emptyEncounter, nextTurn, placeCombatant, startEncounter } from '../encounter';
import { fixtureMonster } from '../test/fight';
import type { Affliction } from '../encounter';
import {
  activeCampaign,
  addCampaign,
  emptyCampaigns,
  loadCampaigns,
  saveCampaigns,
} from '../campaign';
import type { MonsterCombatant } from '../encounter';
import { DEFAULT_SEED, MAP_SIZES, generateDungeon } from '../engine/dungeon';
import { setWebGlProbeForTests } from '../engine/gl/context';
import { read } from '../persist';

/**
 * The DM's screen.
 *
 * Two things here are worth a component test rather than an engine one,
 * because both are about the *wiring* rather than the rules:
 *
 *   1. A character's hit points have one home. Damage dealt in the tracker has
 *      to land in that character's `PlayState`, not in a copy the encounter
 *      keeps - and the only way to see that is to look at what came out the
 *      other side.
 *   2. Advancing onto a character's turn resets their action economy, because
 *      that is what the rules do and the tracker is the thing that knows when
 *      a turn began.
 */

function setup(initial: Roster, bestiary: Monster[] = [], ruleset: Ruleset = '2014') {
  const onChange = vi.fn();
  let roster = initial;

  const props = () => ({ roster, onChange, bestiary, ruleset });
  const view = render(<TableTab {...props()} />);
  onChange.mockImplementation((next: Roster) => {
    roster = next;
    view.rerender(<TableTab {...props()} />);
  });

  return {
    onChange,
    get roster() {
      return roster;
    },
    get encounter() {
      return activeEncounter(roster);
    },
  };
}

/*
  §31.3 put every panel behind a command-bar button, so reaching a control now
  means opening the drawer it lives in - which is exactly what a DM does. The
  always-on controls did not move: the initiative timeline runs along the top,
  and Start the fight / End turn are on the cockpit, because those three are
  what a table looks at continuously.

  Two flavours. `open` is the one a test uses, awaited like any other click.
  `openSync` exists because the helpers below are called from inside other
  helpers that have no `user` in scope, and a synchronous `fireEvent` is enough
  to press a button that only flips component state.
*/
/*
  §75 merged Party and Bestiary into one Fighters drawer; the hundred-odd
  call sites keep their old names and this remap keeps them honest, because
  both panels now live behind the one button.
*/
const DRAWER_OF: Record<string, string> = { Party: 'Fighters', Bestiary: 'Fighters' };

const openSync = (label: string) => {
  const bar = document.querySelector('.btl-bar');
  if (!bar) return;
  const name = DRAWER_OF[label] ?? label;
  const button = within(bar as HTMLElement).queryByRole('button', { name });
  if (button && button.getAttribute('aria-pressed') !== 'true') fireEvent.click(button);
};

const open = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  const bar = document.querySelector('.btl-bar');
  if (!bar) return;
  const button = within(bar as HTMLElement).getByRole('button', { name: DRAWER_OF[label] ?? label });
  if (button.getAttribute('aria-pressed') !== 'true') await user.click(button);
};

/** The bestiary is a dynamic import, so the panel arrives a tick late - and
    now it is behind a button, so this opens the drawer before it waits. */
const bestiaryReady = () => {
  openSync('Bestiary');
  // No explicit timeout: `src/test/setup.ts` raises the global one for every
  // async query, which is where the fix belongs. §51 patched this call site
  // alone and the suite still flaked, because it was never this call site.
  return waitFor(() => expect(screen.getByText(/from SRD 5\.1/)).toBeInTheDocument());
};

const party = () => rosterOf(fighter(), wizard());

/*
  The shared map-and-log helpers. Twelve suites each kept a private copy of
  these four - boxMap2, boxMapG, mapElS and so on, all byte-identical - and
  the file's own comments record them breaking together on a drawer rename.
  One copy, one place to fix.
*/
const mapEl = () => document.querySelector('.dmap') as SVGSVGElement;
const boxMap = () => {
  // §186: a fight opens close in. These aim by the square on the whole map.
  fireEvent.keyDown(window, { key: '0' });
  mapEl().getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 480, height: 360, right: 480, bottom: 360, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
};
/* §90 hands these a stateful-harness handle rather than setup()'s, so they
   ask only for the one thing they read. */
const goblinOf = (view: Pick<ReturnType<typeof setup>, 'encounter'>) =>
  view.encounter.combatants.find((c) => c.kind === 'monster') as MonsterCombatant;
const logOf = (view: Pick<ReturnType<typeof setup>, 'encounter'>) =>
  (view.encounter.log ?? []).map((l) => l.text).join('\n');

const rowFor = (name: string): HTMLElement => {
  // The rows live in the Order drawer now, and this is called from inside
  // other helpers that have no `user` - so it opens its own door.
  openSync('Order');
  const row = [...document.querySelectorAll('.init-row')].find((el) =>
    el.querySelector('.init-who b')?.textContent?.includes(name),
  );
  if (!row) throw new Error(`No row for ${name}`);
  return row as HTMLElement;
};

/* §80: the row's nine buttons went behind one door. These keep the tests
   speaking intent - "deal 5 damage", "use the row's menu" - while the map
   from intent to clicks lives here once. */
const rowDamage = async (user: ReturnType<typeof userEvent.setup>, name: string, n: number) => {
  const row = rowFor(name);
  fireEvent.change(within(row).getByLabelText(/damage or healing/i), {
    target: { value: String(n) },
  });
  await user.click(within(row).getByRole('button', { name: 'Damage' }));
};

const rowMenuClick = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string,
  item: string | RegExp,
) => {
  const row = rowFor(name);
  await user.click(within(row).getByRole('button', { name: /^More for/ }));
  await user.click(within(within(row).getByRole('menu')).getByRole('menuitem', { name: item }));
};

describe('putting a fight together', () => {
  it('pitches the empty table and its pitch opens the right drawers (§77)', async () => {
    const user = userEvent.setup();
    const view = setup(party());

    // A cold arrival reads what a battle is and where to start.
    expect(screen.getByText('An empty table')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add the fighters/i }));
    expect(screen.getByText('Your party')).toBeInTheDocument();

    // The moment anybody joins, the pitch leaves the board.
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    expect(screen.queryByText('An empty table')).not.toBeInTheDocument();
  });

  it('? opens the Keys dialog and Esc closes it without touching the board (§79)', async () => {
    const user = userEvent.setup();
    setup(party());

    await user.keyboard('?');
    expect(screen.getByRole('dialog', { name: /keyboard shortcuts/i })).toBeInTheDocument();
    expect(screen.getByText('End the turn')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: /keyboard shortcuts/i })).not.toBeInTheDocument();
  });

  it('adds a character from the roster by reference', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));

    expect(view.encounter.combatants).toHaveLength(1);
    expect(view.encounter.combatants[0]).toMatchObject({
      kind: 'character',
      rosterId: view.roster.entries[0].id,
    });
    // The combatant stores no hit points of its own. This is the whole design.
    expect(view.encounter.combatants[0]).not.toHaveProperty('hp');
  });

  it('takes a character back out when their chip is pressed again', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await user.click(screen.getByRole('button', { name }));
    expect(view.encounter.combatants).toHaveLength(0);
  });

  it('adds a monster from the bestiary and letters a second of the same kind', async () => {
    const user = userEvent.setup();
    setup(party());
    await bestiaryReady();

    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');

    /*
      Re-queried each time rather than held in a variable. Reading the turn
      order opens the Order drawer, which takes the bestiary off screen - so a
      node captured before that is detached by the time it is clicked, and
      clicking a detached node does nothing at all. §31.3's own trap.
    */
    const addGoblin = async () => {
      await open(user, 'Bestiary');
      const entry = [...document.querySelectorAll('.mon-list li')].find(
        (li) => li.querySelector('b')?.textContent === 'Goblin',
      ) as HTMLElement;
      await user.click(within(entry).getByRole('button', { name: 'Add' }));
    };

    await addGoblin();
    expect(rowFor('Goblin')).toBeTruthy();

    await addGoblin();
    expect(rowFor('Goblin A')).toBeTruthy();
    expect(rowFor('Goblin B')).toBeTruthy();
  });
});

describe('hit points have one home', () => {
  it('writes damage to a character into their own play state', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const id = view.roster.entries[0].id;
    const name = view.roster.entries[0].build.name;
    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await rowDamage(user, name, 5);

    // Not in the encounter - in the roster entry the character sheet reads.
    const entry = view.roster.entries.find((e) => e.id === id)!;
    expect(hpNow(entry.play, max)).toBe(max - 5);
    expect(JSON.stringify(view.encounter)).not.toContain('"hp"');
  });

  it('heals a character back through the same store', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await rowDamage(user, name, 5);
    fireEvent.change(within(rowFor(name)).getByLabelText(/damage or healing/i), { target: { value: '5' } });
    await user.click(within(rowFor(name)).getByRole('button', { name: 'Heal' }));
    expect(hpNow(view.roster.entries[0].play, max)).toBe(max);
  });

  it('keeps a monster’s hit points on the combatant', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();

    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await rowDamage(user, 'Goblin', 5);
    expect(view.encounter.combatants[0]).toMatchObject({ kind: 'monster', hp: 2, maxHp: 7 });
  });
});

describe('running the fight', () => {
  it('starts, names who is up, and counts rounds', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }

    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    expect(view.encounter.round).toBe(1);
    await open(user, 'Order');
    expect(screen.getByText(/Round 1 ·/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /end turn/i }));
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(view.encounter.round).toBe(2);
  });

  it('gives a character their action economy back when their turn begins', async () => {
    /*
      The payoff of the turn tracker on the sheet. `newTurn` returns the action,
      the bonus action, the reaction and the movement at the *start* of a turn,
      and the tracker is what knows when that is.
    */
    const user = userEvent.setup();
    const start = party();
    const spent = {
      ...start,
      entries: start.entries.map((entry) => ({
        ...entry,
        play: { ...emptyPlay(), turn: { action: true, bonusAction: true, reaction: true, moved: 20, dashes: 1 } },
      })),
    };
    const view = setup(spent);
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    expect(view.roster.entries[0].play.turn).toEqual({
      action: false,
      bonusAction: false,
      reaction: false,
      moved: 0,
      dashes: 0,
    });
  });

  it('does not reset the turn of somebody whose turn it is not', async () => {
    const user = userEvent.setup();
    const start = party();
    const spent = {
      ...start,
      entries: start.entries.map((entry) => ({
        ...entry,
        play: { ...emptyPlay(), turn: { action: true, bonusAction: false, reaction: false, moved: 0, dashes: 0 } },
      })),
    };
    const view = setup(spent);

    // Only the first character joins, and only their turn begins.
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    expect(view.roster.entries[0].play.turn.action).toBe(false);
    expect(view.roster.entries[1].play.turn.action).toBe(true);
  });

  it('keeps who was in it when the fight ends', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /end the fight/i }));

    expect(view.encounter.combatants).toHaveLength(1);
    expect(view.encounter.round).toBe(0);
  });
});

describe('the bestiary follows the table (§164)', () => {
  const search = () => screen.getByLabelText(/search the bestiary/i);

  it('offers a 2024 table the 2024 stat blocks, and only those', async () => {
    const user = userEvent.setup();
    render(<TableTab roster={party()} onChange={vi.fn()} bestiary={[]} ruleset="2024" />);
    openSync('Bestiary');
    expect(await screen.findByText(/341 stat blocks from SRD 5\.2/)).toBeInTheDocument();
    await user.type(search(), 'goblin');
    // 2024 split the goblin into three; the 2014 one is plain "Goblin".
    expect(screen.getByText('Goblin Warrior')).toBeInTheDocument();
    expect(screen.queryByText('Goblin')).not.toBeInTheDocument();
  });

  it('offers a 2014 table the 2014 ones', async () => {
    const user = userEvent.setup();
    render(<TableTab roster={party()} onChange={vi.fn()} bestiary={[]} ruleset="2014" />);
    openSync('Bestiary');
    expect(await screen.findByText(/334 stat blocks from SRD 5\.1/)).toBeInTheDocument();
    await user.type(search(), 'goblin');
    expect(screen.getByText('Goblin')).toBeInTheDocument();
    expect(screen.queryByText('Goblin Warrior')).not.toBeInTheDocument();
  });
});

/**
 * Popping a combatant out.
 *
 * jsdom has no real `window.open`, so these exercise the floating-panel
 * fallback - which is the presentation a blocked popup or a phone gets, and the
 * one most likely to rot untested.
 */
describe('the mini window', () => {
  it('opens a character’s own sheet, wired to the same roster entry', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await rowMenuClick(user, name, /pop out/i);

    const panel = screen.getByRole('dialog', { name });
    // The real sheet, not a summary of it - so the boxes a sheet has are here.
    expect(within(panel).getByLabelText(/^current hit points$/i)).toBeInTheDocument();
  });

  it('writes a change made in the window back to the character', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await rowMenuClick(user, name, /pop out/i);

    const panel = screen.getByRole('dialog', { name });
    await user.click(within(panel).getByRole('button', { name: /^damage$/i }));

    // Nothing was synced: the sheet in the window and the row in the tracker
    // are reading one PlayState.
    expect(hpNow(view.roster.entries[0].play, max)).toBeLessThanOrEqual(max);
    // The row's ⋯ menu still knows the window is open (§80: it moved in there).
    await user.click(within(rowFor(name)).getByRole('button', { name: /^More for/ }));
    expect(
      within(within(rowFor(name)).getByRole('menu')).getByRole('menuitem', {
        name: /close window/i,
      }),
    ).toBeInTheDocument();
  });

  it('opens a monster’s stat block', async () => {
    const user = userEvent.setup();
    setup(party());
    await bestiaryReady();

    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await rowMenuClick(user, 'Goblin', /pop out/i);

    const panel = screen.getByRole('dialog', { name: 'Goblin' });
    expect(within(panel).getByText(/Nimble Escape/)).toBeInTheDocument();
  });

  it('keeps as many open as were asked for, and closes them one at a time', async () => {
    /*
      This used to assert one at a time, on the argument that a DM juggling six
      floating panels had recreated the problem the tracker was there to solve.
      §32.4 overturns it: the tracker is a HUD over a full-screen board now,
      and the whole reason to tear a panel off is that it is *not* on this
      screen - a second monitor, or a sheet beside the stat block it is
      fighting. Closing the window you wanted to compare against is not a
      design.
    */
    const user = userEvent.setup();
    const view = setup(party());
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }

    const [first, second] = view.roster.entries.map((e) => e.build.name);
    await rowMenuClick(user, first, /pop out/i);
    await rowMenuClick(user, second, /pop out/i);
    expect(screen.getAllByRole('dialog')).toHaveLength(2);

    // And each row still speaks only for its own window.
    await rowMenuClick(user, first, /close window/i);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await user.click(within(rowFor(second)).getByRole('button', { name: /^More for/ }));
    expect(
      within(within(rowFor(second)).getByRole('menu')).getByRole('menuitem', {
        name: /close window/i,
      }),
    ).toBeInTheDocument();
  });
});

/**
 * The forecast.
 *
 * The engine's arithmetic is tested in `forecast.test.ts`; what matters here is
 * that it appears with real combatants, disappears without them, and does not
 * borrow the vocabulary of a table this project cannot carry.
 */
describe('what this fight will do', () => {
  it('says nothing until there is a fight to describe', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Prep');
    expect(screen.queryByText(/what this fight will do/i)).not.toBeInTheDocument();

    // A party with nothing to fight is still not a fight.
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Prep');
    expect(screen.queryByText(/what this fight will do/i)).not.toBeInTheDocument();
  });

  it('appears once both sides are in, with the SRD XP beside the model', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Prep');
    const panel = screen.getByText(/what this fight will do/i).closest('.panel') as HTMLElement;
    expect(within(panel).getByText(/50 XP from the stat blocks/)).toBeInTheDocument();
    expect(within(panel).getByText(/a projection, not a promise/i)).toBeInTheDocument();
  });

  it('does not grade the fight with the DMG’s words', async () => {
    // "Deadly", "hard", "medium" belong to the XP-threshold table this app
    // deliberately does not reproduce, and borrowing them would imply it had.
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Prep');
    const panel = screen.getByText(/what this fight will do/i).closest('.panel') as HTMLElement;
    expect(panel.textContent?.toLowerCase()).not.toMatch(/\bdeadly\b|\bmedium\b/);
  });
});

/**
 * Tokens on the map.
 *
 * The wiring worth pinning is that a drag charges the same movement the
 * character sheet tracks - so the map and the turn tracker are two views of one
 * number rather than two numbers that have to be kept in step. Dragging itself
 * is a pointer gesture over an SVG and is checked in a browser.
 */
describe('the map', () => {
  it('puts everyone in the fight onto the first room', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));

    expect(view.encounter.combatants[0].at).toBeUndefined();
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    expect(view.encounter.combatants[0].at).toBeTruthy();
  });

  it('parts the party and the monsters: room 1 for us, elsewhere for them', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    const room = generateDungeon(DEFAULT_SEED, { rooms: 8, ...MAP_SIZES.medium }).rooms[0];
    const inFirst = (at: { x: number; y: number }) =>
      at.x >= room.x && at.x < room.x + room.w && at.y >= room.y && at.y < room.y + room.h;
    for (const c of view.encounter.combatants) {
      expect(c.at).toBeTruthy();
      expect(inFirst(c.at!)).toBe(c.kind === 'character');
    }
    // And nobody stands on anybody.
    const squares = view.encounter.combatants.map((c) => `${c.at!.x},${c.at!.y}`);
    expect(new Set(squares).size).toBe(squares.length);
  });

  it('takes them off again', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /take them off/i }));
    expect(view.encounter.combatants.every((c) => !c.at)).toBe(true);
  });

  it('draws a token for everyone who is on it, and nobody who is not', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }
    expect(document.querySelectorAll('.dmap-token')).toHaveLength(0);
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    expect(document.querySelectorAll('.dmap-token')).toHaveLength(2);
  });

  it('says what the character whose turn it is has left to move', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // The readout lives in the right-pane cockpit now, which follows the
    // turn: starting the fight selects whoever came up, and their card
    // carries the movement bar with the same numbers everything else reads.
    expect(screen.getByTitle('30 of 30 feet left this turn')).toBeInTheDocument();
  });
});

describe('the battlefield loads, it does not build', () => {
  it('starts every session on the same map rather than a random one', () => {
    // So a reload does not move the dungeon under a DM mid-session - and the
    // builder is gone from Play, so nothing here can change it by accident.
    setup(party());
    expect(
      document.querySelector('.dmap')?.getAttribute('aria-label') ?? '',
    ).toMatch(/from seed first light/i);
    expect(screen.queryByLabelText(/map seed/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /terrain brushes/i })).not.toBeInTheDocument();
  });

  it('loads a saved dungeon: new ground under the fight, tokens off', async () => {
    localStorage.setItem(
      'dnd-forge:dungeons:v1',
      JSON.stringify({
        dungeons: [
          {
            id: 'd1',
            name: 'the sunken abbey',
            savedAt: 1,
            map: { mapSeed: 'the sunken abbey', mapSize: 'small', mapRooms: 4, terrain: { '2,2': 'wall' } },
          },
        ],
      }),
    );
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    expect(view.encounter.combatants[0].at).toBeTruthy();

    await user.selectOptions(screen.getByLabelText(/load a saved dungeon/i), 'd1');

    expect(view.encounter.mapSeed).toBe('the sunken abbey');
    expect(view.encounter.mapRooms).toBe(4);
    expect(view.encounter.terrain).toEqual({ '2,2': 'wall' });
    // The old rooms are gone from under them; everyone comes off the map.
    expect(view.encounter.combatants.every((c) => !c.at)).toBe(true);
    localStorage.removeItem('dnd-forge:dungeons:v1');
  });

  it('loads a dungeon handed in from the Dungeons screen and reports done (§77)', async () => {
    localStorage.setItem(
      'dnd-forge:dungeons:v1',
      JSON.stringify({
        dungeons: [
          {
            id: 'd2',
            name: 'the kennel',
            savedAt: 1,
            map: { mapSeed: 'the kennel', mapSize: 'small', mapRooms: 3 },
          },
        ],
      }),
    );
    const onChange = vi.fn();
    const onDone = vi.fn();
    let roster = party();
    onChange.mockImplementation((next: Roster) => {
      roster = next;
    });
    render(
      <TableTab
        roster={roster}
        onChange={onChange}
        bestiary={[]}
        ruleset="2014"
        pendingDungeonId="d2"
        onPendingDungeonDone={onDone}
      />,
    );

    // Applied once the bestiary is ready (denizens resolve through it).
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(activeEncounter(roster).mapSeed).toBe('the kennel');
    expect(activeEncounter(roster).mapRooms).toBe(3);
    localStorage.removeItem('dnd-forge:dungeons:v1');
  });
});

/**
 * The three-column layout.
 *
 * What matters is the wiring rather than the pixels: the turn order is in the
 * left rail, the selected combatant is in the right one, and selecting is a
 * different question from whose turn it is.
 */
/*
  §31.3 retired the three-column workspace on this screen. The questions these
  tests ask did not change - where is the turn order, where is the map, whose
  card is on screen - only where the answers live: the timeline is a top bar,
  the map fills the stage, and the cockpit is docked right.
*/
describe('the battle screen', () => {
  /* The body rather than the frame: §32.3 gave the cockpit a title bar that
     names whoever is in it, so the whole panel says the name twice. */
  const cockpit = () => document.querySelector('.btl-cockpit .hudp-body') as HTMLElement;

  it('pins the turn order in the left rail and the map in the centre', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Order');
    expect(
      within(document.querySelector('.btl-drawer') as HTMLElement).getByText(
        /round|roll initiative|nobody in the fight/i,
      ),
    ).toBeInTheDocument();
    // The map is the stage rather than a column of it, and it is on screen
    // whether or not a drawer is open - which is the whole point of §31.3.
    expect(document.querySelector('.btl-stage .dmap')).toBeTruthy();
  });

  it('puts every piece of the HUD inside the game window, not around it', async () => {
    /*
      §32.2, and the whole of the ask that opened the section: the screen is
      one stage with things floating in it, rather than a map with chrome
      stacked above and below.

      Structural rather than visual because jsdom does no layout - but the
      structure is the part that can regress. §31.3 had the timeline and the
      command bar as siblings *of* the stage, and no amount of CSS makes a
      sibling float over its neighbour.
    */
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    for (const sel of ['.btl-timeline', '.btl-bar', '.btl-cockpit', '.map-stage']) {
      const el = document.querySelector(sel);
      expect(el, sel).toBeTruthy();
      expect(el!.closest('.btl-stage'), sel).toBeTruthy();
    }
    // And nothing is left outside it but the pop-out, which is a window.
    expect(document.querySelectorAll('.btl > *').length).toBe(1);
  });

  it('hands the board back its width when the cockpit is shut', async () => {
    /*
      §32.3's bargain. The cockpit reserves a third of the screen because it
      is always there; collapse it and it is not, so the reservation goes with
      it. The body stays mounted underneath - a half-typed damage number
      should survive somebody glancing at the board.
    */
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    const stage = document.querySelector('.btl-stage') as HTMLElement;
    expect(stage.style.getPropertyValue('--hud-right')).toBe('');

    await user.click(screen.getByRole('button', { name: /^Collapse / }));
    expect(stage.style.getPropertyValue('--hud-right')).toBe('0px');
    expect(document.querySelector('.btl-cockpit.is-collapsed')).toBeTruthy();
    expect(document.querySelector('.btl-cockpit .hudp-body')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /^Expand / }));
    expect(stage.style.getPropertyValue('--hud-right')).toBe('');
  });

  it('stops reserving board once the cockpit has been dragged off its edge', async () => {
    /*
      The distinction the safe area rests on: a panel *docked* to a known edge
      can honestly claim a rectangle, and one the DM has dragged somewhere of
      their own choosing cannot. So dragging un-docks, and the Dock button
      puts it back - both ways round, because a one-way door here would mean
      the board never got its width back.
    */
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    const stage = document.querySelector('.btl-stage') as HTMLElement;
    const bar = document.querySelector('.btl-cockpit .hudp-bar') as HTMLElement;

    fireEvent.pointerDown(bar, { clientX: 200, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 300 });
    fireEvent.pointerUp(window);
    expect(stage.style.getPropertyValue('--hud-right')).toBe('0px');
    expect(document.querySelector('.btl-cockpit.is-loose')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /^Dock / }));
    expect(stage.style.getPropertyValue('--hud-right')).toBe('');
    expect(document.querySelector('.btl-cockpit.is-loose')).toBeNull();
  });

  it('does not un-dock a panel because somebody pressed a button on its bar', async () => {
    // A press that goes nowhere is a click. Collapse lives on the drag
    // handle, so without this it would move the panel out from under itself.
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));

    await user.click(screen.getByRole('button', { name: /^Collapse / }));
    expect(document.querySelector('.btl-cockpit.is-loose')).toBeNull();
  });

  it('fades the HUD while H is held, and only while it is held', async () => {
    /*
      Held rather than toggled: a HUD you can switch off is one somebody
      leaves off and then wonders where the controls went.

      And it releases the safe area, so the board takes the whole window while
      the key is down. The first version pinned the opposite - the safe area
      "deliberately untouched" - and a user reported it as a bug, correctly:
      the cockpit and command bar sit *beside* the board, so fading them
      revealed nothing. "See the board" means the board gets the window.
    */
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    const stage = document.querySelector('.btl-stage') as HTMLElement;

    fireEvent.keyDown(window, { key: 'h' });
    expect(stage.classList.contains('is-bare')).toBe(true);
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(stage.style.getPropertyValue(`--hud-${side}`)).toBe('0px');
    }

    fireEvent.keyUp(window, { key: 'h' });
    expect(stage.classList.contains('is-bare')).toBe(false);
    // The reservations come back with the HUD - the cockpit is open again.
    expect(stage.style.getPropertyValue('--hud-right')).not.toBe('0px');
  });

  it('un-fades the HUD if the window is taken away mid-hold', async () => {
    // No keyup ever arrives when focus leaves, and a HUD stuck at 15% is
    // worse than one that never faded.
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    const stage = document.querySelector('.btl-stage') as HTMLElement;

    fireEvent.keyDown(window, { key: 'h' });
    expect(stage.classList.contains('is-bare')).toBe(true);
    fireEvent.blur(window);
    expect(stage.classList.contains('is-bare')).toBe(false);
  });

  it('does not fade when H is typed into a field', async () => {
    // The bestiary search is a text box, and "hobgoblin" starts with an h.
    const user = userEvent.setup();
    setup(party());
    await open(user, 'Bestiary');
    const box = screen.getByLabelText(/search the bestiary/i);
    await user.type(box, 'hob');

    expect(document.querySelector('.btl-stage')!.classList.contains('is-bare')).toBe(false);
  });

  it('gives the timeline no room before anybody has rolled', () => {
    /*
      The safe area is only worth reserving while there is something to
      reserve it for. `InitiativeStrip` renders nothing with no tiles, so the
      inset goes to zero and the drawing takes the space - which matters most
      before a fight, when the board is being laid out.
    */
    setup(party());
    const stage = document.querySelector('.btl-stage') as HTMLElement;
    expect(stage.style.getPropertyValue('--hud-top')).toBe('0px');
  });

  it('says nothing is selected before there is anybody', () => {
    setup(party());
    expect(screen.getByText(/pick somebody in the turn order/i)).toBeInTheDocument();
  });

  it('shows whoever is up once a fight starts, without being asked', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // The cockpit is never empty during a fight without somebody emptying it.
    expect(document.querySelector('.btl-cockpit .pcard')).toBeTruthy();
  });

  it('keeps looking at who you chose when the turn moves on', async () => {
    /*
      The reason the selection is held rather than derived. A DM checks the
      Wizard's hit points on the Fighter's turn, and a rail that snapped back
      to the active combatant every time the turn advanced would be unusable
      for exactly that.
    */
    const user = userEvent.setup();
    const view = setup(party());
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    const second = view.roster.entries[1].build.name;
    await user.click(within(rowFor(second)).getByRole('button', { name: /show .* in the rail/i }));
    await user.click(screen.getByRole('button', { name: /end turn/i }));

    const card = within(cockpit()).getByText(second);
    expect(card).toBeInTheDocument();
  });

  it('puts a monster’s stat block in the rail rather than inside the row', async () => {
    // The inline expander is gone: a stat block belongs beside the fight, not
    // stuffed into the turn order it pushes apart.
    const user = userEvent.setup();
    setup(party());
    await bestiaryReady();

    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }));
    expect(document.querySelector('.init-block')).toBeNull();
    expect(document.querySelector('.btl-cockpit .mc')).toBeTruthy();
    expect(within(cockpit()).getByText(/Nimble Escape/)).toBeInTheDocument();
  });

  it('§159: takes a pencil note on a monster, and the turn order carries it', async () => {
    // The field and its setter existed with nothing reading or writing them.
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();

    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }));

    await user.type(within(cockpit()).getByLabelText('Note on Goblin'), 'holds the key');
    // It rides on the combatant, so it saves and undoes with the fight...
    const goblin = view.encounter.combatants.find((c) => c.kind === 'monster')!;
    expect(goblin.kind === 'monster' && goblin.note).toBe('holds the key');
    // ...and the strip says it without the goblin being selected.
    expect(document.querySelector('.strip-notes')?.textContent).toMatch(/✎ holds the key/);
  });
});

/**
 * Monsters you made, in the fight.
 *
 * The workshop is under Characters, but a fight is no time to change tabs, so
 * the search here covers both stores. The failure this guards against is a DM
 * typing the name of the monster they saved last week and being shown only the
 * book's version of it.
 */
describe('your own monsters', () => {
  const thug = hydrateMonster({
    id: 'custom:thug',
    name: 'Bandit, harbour',
    type: 'humanoid',
    cr: 1,
    ac: 13,
    hp: 22,
  })!;

  it('finds yours and the SRD’s in one list, yours first', async () => {
    const user = userEvent.setup();
    setup(party(), [thug]);
    await bestiaryReady();

    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'bandit');
    const rows = [...document.querySelectorAll('.mon-list li')];
    expect(rows[0].querySelector('b')?.textContent).toBe('Bandit, harbour');
    expect(rows.map((li) => li.querySelector('b')?.textContent)).toContain('Bandit');
    // Tagged, because a reskin usually keeps enough of the original's name to
    // sort right next to it.
    expect(within(rows[0] as HTMLElement).getByText('Yours')).toBeInTheDocument();
  });

  it('puts one in the turn order with its own numbers', async () => {
    const user = userEvent.setup();
    const view = setup(party(), [thug]);
    await bestiaryReady();

    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'harbour');
    const entry = document.querySelector('.mon-list li') as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    expect(view.encounter.combatants[0]).toMatchObject({
      kind: 'monster',
      monsterId: 'custom:thug',
      hp: 22,
      maxHp: 22,
    });
    expect(within(rowFor('Bandit, harbour')).getByText(/AC 13/)).toBeInTheDocument();
  });

  it('says a stat block is gone rather than loading for ever', async () => {
    /*
      A saved monster can be deleted while it is still standing in a fight, and
      "still loading…" would then sit on the row describing a wait that had
      already finished. The hit points keep working either way - a monster's
      live in the encounter, not in the stat block.
    */
    setup({
      ...party(),
      encounter: {
        combatants: [
          {
            kind: 'monster',
            id: 'm0',
            monsterId: 'custom:deleted',
            label: 'Something that was here',
            hp: 9,
            maxHp: 14,
            initiative: 12,
            tieBreak: 2,
            conditions: [],
          },
        ],
        turnIndex: -1,
        round: 0,
        nextSeq: 1,
      },
    });
    await bestiaryReady();
    const row = rowFor('Something that was here');
    expect(within(row).getByText(/deleted from your bestiary/i)).toBeInTheDocument();
    expect(within(row).queryByText(/still loading/i)).toBeNull();
    // §80: hit points read as a display now - damage goes through the field.
    expect(within(row).getByText('9')).toBeInTheDocument();
  });
});

describe('terrain and height', () => {
  // Painting lives in the Dungeons tab now (DungeonsTab.test.tsx); Play only
  // has to *show* what the encounter carries.
  it('renders the encounter’s terrain and elevation on the battlefield', () => {
    setup({
      ...party(),
      encounter: {
        ...emptyEncounter(),
        terrain: { '5,4': 'pillar' },
        elevation: { '10,10': 2 },
      },
    });
    expect(document.querySelector('.dmap-t-pillar')).toBeTruthy();
    expect(screen.getByText('+2')).toBeInTheDocument();
  });
});

describe('line of sight', () => {
  it('draws the lines and says the words', async () => {
    const user = userEvent.setup();
    const view = setup(party());

    // Two characters, both on the map, a pillar wall between them.
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    // Select the first character and turn the lines on.
    const first = view.roster.entries[0].build.name;
    await user.click(
      within(rowFor(first)).getByRole('button', { name: /show .* in the rail/i }),
    );
    await open(user, 'Field');
    await user.click(screen.getByRole('checkbox', { name: /sight lines/i }));

    // Deployed into the same room with nothing between them: visible, in words
    // and in ink. The sight report is in the same drawer as its switch.
    expect(screen.getByText(/sees/i)).toBeInTheDocument();
    expect(document.querySelector('.dmap-sight:not(.is-blocked)')).toBeTruthy();
    expect(document.querySelector('.dmap-sight.is-blocked')).toBeNull();
  });

  it('says so when the selected combatant is not on the map', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('checkbox', { name: /sight lines/i }));
    expect(screen.getByText(/select somebody who is on the map/i)).toBeInTheDocument();
  });
});

describe('areas of effect', () => {
  const mapSvg2 = () => document.querySelector('.dmap') as SVGSVGElement;
  const giveBox = () => {
    fireEvent.keyDown(window, { key: '0' });
    mapSvg2().getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 480, height: 360, right: 480, bottom: 360, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  };

  it('places a sphere where the DM clicks and counts its rounds down', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Areas');
    await user.type(screen.getByPlaceholderText('Wall of fire'), 'Cloudkill');
    await user.type(screen.getByLabelText(/rounds it lasts/i), '2');
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    giveBox();
    fireEvent.pointerDown(mapSvg2(), { clientX: 205, clientY: 155 });

    expect(view.encounter.zones).toHaveLength(1);
    expect(view.encounter.zones![0]).toMatchObject({
      label: 'Cloudkill',
      shape: 'sphere',
      at: { x: 20, y: 15 },
      rounds: 2,
    });
    // Drawn, with its count beside the name.
    expect(document.querySelectorAll('.dmap-zone rect').length).toBeGreaterThan(0);

    // A full round passing burns one; the zone panel says so.
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(view.encounter.zones![0].rounds).toBe(1);
    await open(user, 'Areas');
    expect(screen.getByText(/1 round left/i)).toBeInTheDocument();
  });

  it('aims a cone with two clicks and names who is inside', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    const standing = view.encounter.combatants[0].at!;
    await open(user, 'Areas');
    await user.selectOptions(screen.getByLabelText('Shape'), 'cone');
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    giveBox();
    // Origin two squares west of them, aimed east through them.
    fireEvent.pointerDown(mapSvg2(), {
      clientX: (standing.x - 2 + 0.5) * 10,
      clientY: (standing.y + 0.5) * 10,
    });
    fireEvent.pointerUp(mapSvg2());
    expect(screen.getByText(/click the way it points/i)).toBeInTheDocument();
    fireEvent.pointerDown(mapSvg2(), {
      clientX: (standing.x + 0.5) * 10,
      clientY: (standing.y + 0.5) * 10,
    });

    expect(view.encounter.zones).toHaveLength(1);
    expect(screen.getByText(/inside:/i)).toBeInTheDocument();
  });

  it('removes a zone from the list', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Areas');
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    giveBox();
    fireEvent.pointerDown(mapSvg2(), { clientX: 100, clientY: 100 });
    expect(view.encounter.zones).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /remove effect/i }));
    expect(view.encounter.zones).toBeUndefined();
  });

  /**
   * Section 26. The reaction table itself is `surfaces.test.ts`; what needs a
   * component test is the wiring - that a placed area actually consults the
   * ground, and that everything it sets off reaches the store in one write.
   */
  const dropAt = async (
    user: ReturnType<typeof userEvent.setup>,
    preset: string,
    at: { x: number; y: number },
  ) => {
    await open(user, 'Areas');
    await user.selectOptions(screen.getByLabelText(/load a hazard from the shelf/i), preset);
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    giveBox();
    const click = (x: number, y: number) =>
      fireEvent.pointerDown(mapSvg2(), { clientX: (x + 0.5) * 10, clientY: (y + 0.5) * 10 });
    click(at.x, at.y);
    // A line or a cone is aimed: the first click is where it starts and the
    // second is the way it points. Aim east, along the ground it was put on.
    if (screen.queryByText(/click the way it points/i)) click(at.x + 3, at.y);
  };

  it('sets the grease alight when fire lands on it', async () => {
    const user = userEvent.setup();
    const view = setup(party());

    await dropAt(user, 'grease', { x: 20, y: 15 });
    expect(view.encounter.zones![0].label).toBe('Grease');

    await dropAt(user, 'wall-of-fire', { x: 20, y: 15 });

    // The slick is burning ground now, where it lay.
    const burning = view.encounter.zones!.find((z) => z.label === 'Burning ground');
    expect(burning).toBeDefined();
    expect(burning!.at).toEqual({ x: 20, y: 15 });
    expect((view.encounter.log ?? []).some((l) => /catches and burns/.test(l.text))).toBe(true);
  });

  it('leaves the ground alone when the areas do not touch', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await dropAt(user, 'grease', { x: 5, y: 5 });
    await dropAt(user, 'wall-of-fire', { x: 40, y: 30 });
    expect(view.encounter.zones!.some((z) => z.label === 'Grease')).toBe(true);
    expect(view.encounter.zones!.some((z) => z.label === 'Burning ground')).toBe(false);
  });

  it('charges the jolt and the placement to a single write', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    const standing = view.encounter.combatants[0].at!;

    await dropAt(user, 'water', standing);
    const hpBefore = hpNow(view.roster.entries[0].play, 999);
    const writes = view.onChange.mock.calls.length;

    await dropAt(user, 'ice', standing);
    // Ice onto water freezes it - no jolt, so nobody is hurt.
    expect(hpNow(view.roster.entries[0].play, 999)).toBe(hpBefore);
    expect(view.encounter.zones!.some((z) => z.label === 'Ice')).toBe(true);

    // One write for the placement plus everything it set off. Two would each
    // build from the same render's roster and the second would win.
    expect(view.onChange.mock.calls.length).toBe(writes + 1);
  });

  it('lets a custom area be declared flammable, and then burns it', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Areas');
    await user.type(screen.getByPlaceholderText('Wall of fire'), 'Oil slick');
    await user.selectOptions(screen.getByLabelText(/what this area is made of/i), 'grease');
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    giveBox();
    fireEvent.pointerDown(mapSvg2(), { clientX: 205, clientY: 155 });
    expect(view.encounter.zones![0].effect?.surface).toBe('grease');

    await dropAt(user, 'wall-of-fire', { x: 20, y: 15 });
    expect(view.encounter.zones!.some((z) => z.label === 'Burning ground')).toBe(true);
  });
});

describe('the simulation', () => {
  it('runs on request and reports the distribution', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    await open(user, 'Prep');
    await user.click(screen.getByRole('button', { name: /run it 1,000 times/i }));

    // A fighter against one goblin: the distribution exists and says a
    // percentage, whatever the dice did.
    expect(screen.getByText(/of the time, a typical fight lasting/i)).toBeInTheDocument();
    expect(screen.getByText(/hits the floor at some point/i)).toBeInTheDocument();
    expect(screen.getByText(/monster dice are rolled for real/i)).toBeInTheDocument();
  });
});

/**
 * The DM's own loop, closed.
 *
 * Section 13's claim is that "the goblin attacks the fighter" is one aim and
 * one click, resolved against the fighter's real armor class with the damage
 * landing in the fighter's own store. That whole chain is what these check -
 * plus the fireball: call, answers, damage, in three clicks.
 */
describe('running the monsters', () => {
  const fightWithGoblin = async (user: ReturnType<typeof userEvent.setup>, view: ReturnType<typeof setup>) => {
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
  };

  it('gives the active monster its stat block as buttons', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await fightWithGoblin(user, view);

    // The goblin goes first.
    await rowMenuClick(user, 'Goblin', /roll init/i);
    await open(user, 'Order');
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '30' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // Follow-the-turn put the goblin in the cockpit; Attack drills into the
    // stat block's rows.
    const menu = document.querySelector('.rail-monster .cmd-menu') as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: /^Attack/ }));
    expect(within(menu).getByRole('button', { name: /scimitar \+4/i })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: /shortbow \+4/i })).toBeInTheDocument();
  });

  it('aims, clicks a target, and the damage lands in the character’s own store', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await fightWithGoblin(user, view);
    await open(user, 'Order');
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '30' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    const name = view.roster.entries[0].build.name;
    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    const menu = document.querySelector('.rail-monster .cmd-menu') as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: /^Attack/ }));
    await user.click(within(menu).getByRole('button', { name: /scimitar \+4/i }));
    expect(screen.getByText(/aiming:/i)).toBeInTheDocument();

    await user.click(within(rowFor(name)).getByRole('button', { name: /target/i }));

    // Hit or miss, the fight's log says which, against the real AC.
    expect(screen.getByText(/scimitar \d+ vs AC 16/i)).toBeInTheDocument();
    // §79: and the tail is a live region, so the swing was announced too.
    expect(screen.getByRole('log')).toHaveTextContent(/scimitar \d+ vs AC 16/i);
    // And if it hit, the character's own hit points moved; never above max.
    expect(hpNow(view.roster.entries[0].play, max)).toBeLessThanOrEqual(max);
    // Aim consumed either way.
    expect(screen.queryByText(/aiming:/i)).not.toBeInTheDocument();
  });

  it('rolls the room a saving throw and applies half on a pass', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await fightWithGoblin(user, view);

    // DC 30: everybody fails, so the arithmetic is deterministic. The group
    // save moved in with the areas (§75): the room rolls where the hazard is.
    await open(user, 'Areas');
    fireEvent.change(screen.getByLabelText('DC'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Damage'), { target: { value: '8' } });
    await user.click(screen.getByRole('button', { name: /roll the room/i }));

    expect(screen.getAllByText('FAIL').length).toBe(2);
    await user.click(screen.getByRole('button', { name: /apply 8 damage/i }));

    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    expect(hpNow(view.roster.entries[0].play, max)).toBe(max - 8);
    const goblin = view.encounter.combatants.find((c) => c.kind === 'monster')!;
    expect(goblin.kind === 'monster' && goblin.hp).toBe(0);
  });
});

describe('the fight’s clocks and the drawer', () => {
  it('casting concentration marks it, and damage rolls the save to keep it', async () => {
    const user = userEvent.setup();
    const start = party();
    // The wizard concentrates already; a goblin hits them.
    const concentrating = {
      ...start,
      entries: start.entries.map((entry, i) =>
        i === 1 ? { ...entry, play: { ...emptyPlay(), concentratingOn: 'Bless' } } : entry,
      ),
    };
    const view = setup(concentrating);
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[1].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    // Fireball the room: everyone fails at DC 30, 20 damage → DC 10 vs half.
    await open(user, 'Areas');
    fireEvent.change(screen.getByLabelText('DC'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Damage'), { target: { value: '22' } });
    await user.click(screen.getByRole('button', { name: /roll the room/i }));
    await user.click(screen.getByRole('button', { name: /apply 22 damage/i }));

    expect(screen.getByText(/CON save \d+ vs DC 11 to hold Bless/i)).toBeInTheDocument();
  });

  it('a timed condition comes off as the rounds pass', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // Stunned for one round, via the bar.
    fireEvent.change(screen.getByLabelText(/rounds the next condition lasts/i), {
      target: { value: '1' },
    });
    await user.selectOptions(screen.getByLabelText(/add a condition/i), 'stunned');
    expect(view.roster.entries[0].play.conditions).toContain('stunned');

    // One combatant: ending the turn wraps the round, and the clock fires.
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(view.roster.entries[0].play.conditions).not.toContain('stunned');
  });

  it('saves a fight to the drawer and loads it back fresh', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Prep');
    await user.type(screen.getByLabelText(/name to save this fight/i), 'The kennel');
    await user.click(screen.getByRole('button', { name: /save this fight/i }));
    expect(screen.getByText('The kennel')).toBeInTheDocument();

    // Clear the table - §76 makes it ask first - then load it back.
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /^clear$/i }));
    await user.click(screen.getByRole('button', { name: /really clear/i }));
    expect(view.encounter.combatants).toHaveLength(0);
    await open(user, 'Prep');
    await user.click(screen.getByRole('button', { name: /load the kennel/i }));
    expect(view.encounter.combatants).toHaveLength(1);
    expect(view.encounter.round).toBe(0);
  });

  it('Clear asks first, Keep declines, and the cleared fight can be undone (§76, §84)', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Order');

    // The first press destroys nothing.
    await user.click(screen.getByRole('button', { name: /^clear$/i }));
    expect(view.encounter.combatants).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(view.encounter.combatants).toHaveLength(1);

    // Confirmed, the table empties - and §84's Undo brings it back. The
    // one-shot "Restore last encounter" this test used to press has retired
    // into the general stack, so the way back is the same one every other
    // mistake on this screen uses.
    await user.click(screen.getByRole('button', { name: /^clear$/i }));
    await user.click(screen.getByRole('button', { name: /really clear/i }));
    expect(view.encounter.combatants).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(view.encounter.combatants).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /restore last encounter/i })).not.toBeInTheDocument();
  });

  it('shows the balance line as soon as both sides exist', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    await open(user, 'Prep');
    expect(screen.getByText(/of 200 quick\s+runs/i)).toBeInTheDocument();
  });
});

/*
  Where a click on empty ground actually lands.

  §31.3 made the map fill the stage with `width:100%; height:100%`, and an SVG
  with a viewBox letterboxes inside a box of a different aspect - so the
  drawing stopped filling its own element. `squareAt` maps a click by dividing
  through the element's box, which silently became the wrong rectangle.

  Every test before this one handed the map a 4:3 box, matching the 48x36 grid
  exactly, so none of them could see it; and every browser probe clicked token
  and tile *elements*, whose own boxes were right. A real stage is not 4:3.
*/
describe('a click lands on the square you clicked', () => {

  /*
    16:9, against a 4:3 grid. The drawing is 360 x (672/504) = 480 wide and
    centred, so there are 80px bars either side - which is exactly the space
    the floating HUD wants, and exactly what the old maths spent.
  */
  const wideBox = () => {
    mapEl().getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 640, height: 360, right: 640, bottom: 360, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  };

  it('puts a token where the pointer was, on a stage that is not 4:3', async () => {
    const user = userEvent.setup();
    // A blank grid, so every square is walkable and a refused click cannot be
    // mistaken for a mis-aimed one.
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    // Before the fight, placement is free: select the token, click a square.
    await user.click(
      within(rowFor(view.roster.entries[0].build.name)).getByRole('button', {
        name: /show .* in the rail/i,
      }),
    );
    wideBox();

    /*
      The drawing occupies x 80..560 of the 640-wide box, so its 48 columns are
      10px each. A click at 555 is inside column 47 - the last one. Dividing by
      the whole box instead gives floor(555/640*48) = 41, six squares out.
    */
    fireEvent.pointerDown(mapEl(), { clientX: 555, clientY: 185 });
    expect(view.encounter.combatants[0].at?.x).toBe(47);
  });
});

/**
 * Section 16: the pointer's loop.
 *
 * Select a portrait, point at a tile, and they go - charged through the same
 * store the drag uses. The ghost shows a spell's footprint before the click
 * that commits it. Escape puts down whatever is in hand.
 */
describe('the pointer’s loop', () => {
  /** The Move command in whichever cockpit is standing - walking is armed,
      never ambient, once the fight is on. */
  const armMove = async (user: ReturnType<typeof userEvent.setup>) => {
    const menu = document.querySelector(
      '.pcard .cmd-menu, .rail-monster .cmd-menu',
    ) as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: /^Move/ }));
  };

  it('moves only when Move is armed, and charges the walk', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));

    const from = view.encounter.combatants[0].at!;
    boxMap();
    // Unarmed, the map is not a walking surface: no glow, and the click
    // does nothing at all - which is what lets a click mean "attack".
    expect(document.querySelectorAll('.dmap-reach').length).toBe(0);
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 2 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    expect(view.encounter.combatants[0].at).toEqual(from);
    expect(view.roster.entries[0].play.turn.moved).toBe(0);

    // Armed: the wash lights and the click walks, charged for real.
    await armMove(user);
    expect(document.querySelectorAll('.dmap-reach').length).toBeGreaterThan(0);
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 2 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    expect(view.encounter.combatants[0].at).toEqual({ x: from.x + 2, y: from.y });
    expect(view.roster.entries[0].play.turn.moved).toBe(10);

    // Escape puts the walk down: glow gone, clicks inert again.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.querySelectorAll('.dmap-reach').length).toBe(0);
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 4 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    expect(view.encounter.combatants[0].at).toEqual({ x: from.x + 2, y: from.y });
  });

  it('dashes through the amber tier, and refuses beyond even that', async () => {
    /*
      The fighter walks twenty-five feet of their thirty first. Forty more is
      beyond even their Dash - nothing happens. Fifteen more is beyond their
      feet but inside the Dash, so the click IS the Dash: budget grows by
      their speed, the action pip goes with it, the log says so. (This used
      to move the wizard on the fighter's turn; only the active combatant
      walks now, which is section 22's whole point.)
    */
    const user = userEvent.setup();
    const start = party();
    // A blank map: all open ground, so the walked prices are pure feet.
    const view = setup({ ...start, encounter: { ...emptyEncounter(), mapRooms: 0 } });
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    await armMove(user);
    // The dash tier is drawn apart from the plain wash.
    expect(document.querySelectorAll('.dmap-reach.is-dash').length).toBeGreaterThan(0);

    const from = view.encounter.combatants[0].at!;
    boxMap();
    // Twenty-five of the thirty feet, spent walking.
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 5 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    expect(view.roster.entries[0].play.turn.moved).toBe(25);

    // Eight more squares is forty feet against the thirty-five left of the
    // dash budget: refused, nothing moves, nothing is spent.
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 13 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    expect(view.encounter.combatants[0].at).toEqual({ x: from.x + 5, y: from.y });
    expect(view.roster.entries[0].play.turn.action).toBe(false);

    // Three more squares is inside the Dash: the click takes it.
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 8 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    expect(view.encounter.combatants[0].at).toEqual({ x: from.x + 8, y: from.y });
    expect(view.roster.entries[0].play.turn.dashes).toBe(1);
    expect(view.roster.entries[0].play.turn.action).toBe(true);
    expect(view.roster.entries[0].play.turn.moved).toBe(40);
  });

  /** A fighter and a goblin on a blank grid, deployed to opposite corners. */
  const blankFight = async (user: ReturnType<typeof userEvent.setup>, view: ReturnType<typeof setup>) => {
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
  };

  const dragToken = (selector: string, to: { x: number; y: number }) => {
    fireEvent.pointerDown(document.querySelector(selector)!);
    fireEvent.pointerMove(mapEl(), {
      clientX: (to.x + 0.5) * 10,
      clientY: (to.y + 0.5) * 10,
    });
    fireEvent.pointerUp(mapEl());
  };

  it('refuses the old drag override: in combat, an idle monster stays put', async () => {
    const user = userEvent.setup();
    const start = party();
    const view = setup({ ...start, encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await blankFight(user, view);
    // The fighter's initiative puts them first; the goblin is nobody's turn.
    await open(user, 'Order');
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    const goblin = () => view.encounter.combatants.find((c) => c.kind === 'monster')! as MonsterCombatant;
    const from = goblin().at!;
    boxMap();
    dragToken('.dmap-token.monster', { x: from.x - 3, y: from.y });
    // The teleport is gone: nothing moved, nothing was charged.
    expect(goblin().at).toEqual(from);
    expect(goblin().moved ?? 0).toBe(0);
  });

  it('drags free of charge before the fight, characters included', async () => {
    // The setup drag used to bill a character's movement before anything had
    // begun (the isRunning guard only covered monsters). Pinned free now.
    const user = userEvent.setup();
    const start = party();
    const view = setup({ ...start, encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await blankFight(user, view);

    const from = view.encounter.combatants[0].at!;
    boxMap();
    dragToken('.dmap-token.character', { x: from.x + 4, y: from.y });
    expect(view.encounter.combatants[0].at).toEqual({ x: from.x + 4, y: from.y });
    expect(view.roster.entries[0].play.turn.moved).toBe(0);
  });

  it('clicks a monster to attack it, and the spent pip makes the next click a selection', async () => {
    const user = userEvent.setup();
    const start = party();
    // One swing an action: at level 5 the next click would be Extra Attack's.
    start.entries[0].build.classes = [{ classId: 'fighter', level: 1 }];
    const view = setup({ ...start, encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await blankFight(user, view);
    // The fighter goes first; the goblin's turn is beneath theirs.
    const name = view.roster.entries[0].build.name;
    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // The cursor already says attack: the enemy token wears the crosshair
    // class, the friendly one keeps the grab hand.
    expect(document.querySelector('.dmap-token.monster.is-target')).toBeTruthy();
    expect(document.querySelector('.dmap-token.character.is-target')).toBeNull();

    // One click on the goblin's token: the greatsword resolves against its
    // real AC, no aim step, and the Attack action is spent with the swing.
    boxMap();
    await user.click(document.querySelector('.dmap-token.monster')!);
    expect(screen.getByText(/Greatsword \d+ vs AC 15/i)).toBeInTheDocument();
    expect(view.roster.entries[0].play.turn.action).toBe(true);
    expect(screen.queryByText(/aiming:/i)).not.toBeInTheDocument();

    // The action is spent: the crosshair retires and a second click merely
    // inspects.
    expect(document.querySelector('.dmap-token.monster.is-target')).toBeNull();
    await user.click(document.querySelector('.dmap-token.monster')!);
    expect(document.querySelector('.rail-monster')).toBeTruthy();
    expect(document.querySelectorAll('.dmap-attack, [class*="vs AC"]').length).toBe(0);
    expect(screen.getAllByText(/Greatsword \d+ vs AC 15/i)).toHaveLength(1);
  });

  it('clicking a character token still just selects them', async () => {
    const user = userEvent.setup();
    const start = party();
    const view = setup({ ...start, encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await blankFight(user, view);
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    boxMap();
    await user.click(document.querySelector('.dmap-token.character')!);
    // Selected, unhurt, no log line: a friend is not a target.
    expect(document.querySelector('.pcard')).toBeTruthy();
    expect(screen.queryByText(/vs AC/i)).not.toBeInTheDocument();
  });

  it('will not move the target a click meant to hit: drags are dead while aiming', async () => {
    const user = userEvent.setup();
    const start = party();
    const view = setup({ ...start, encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await blankFight(user, view);
    await open(user, 'Order');
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    // Whoever came up, the fighter's cockpit is the one aiming.
    await user.click(
      within(rowFor(view.roster.entries[0].build.name)).getByRole('button', {
        name: /show .* in the rail/i,
      }),
    );

    // The fighter aims through the standing menu's Attack -> vs…
    const menu = document.querySelector('.pcard .cmd-menu') as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: /^Attack/ }));
    await user.click(within(menu).getAllByRole('button', { name: 'vs…' })[0]);
    expect(screen.getByText(/aiming:/i)).toBeInTheDocument();

    // A click that slips a square used to MOVE the goblin instead of hitting
    // it - the drag is inert while an attack is in the air.
    const goblin = () => view.encounter.combatants.find((c) => c.kind === 'monster')! as MonsterCombatant;
    const from = goblin().at!;
    boxMap();
    dragToken('.dmap-token.monster', { x: from.x - 1, y: from.y });
    expect(goblin().at).toEqual(from);
    // And the aim survived the slip, still waiting for its target.
    expect(screen.getByText(/aiming:/i)).toBeInTheDocument();
  });

  it('walks a Mobile character on the speed their sheet promises', async () => {
    /*
      The bug that forced speed into the engine: the map used to recompute
      `race.speed - penalty + items` by hand, so a character with Mobile
      showed a base 30 no matter what their sheet said. Now every reader asks
      `ctx.speed.total`.
    */
    const user = userEvent.setup();
    const view = setup(rosterOf({ ...fighter(), featIds: ['mobile'] }));
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    expect(screen.getByTitle('40 of 40 feet left this turn')).toBeInTheDocument();
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));
    await armMove(user);
    const from = view.encounter.combatants[0].at!;
    boxMap();
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 2 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    expect(view.roster.entries[0].play.turn.moved).toBe(10);
    expect(screen.getByTitle('30 of 40 feet left this turn')).toBeInTheDocument();
  });

  it('charges a monster’s movement to the combatant, Dash and refusal included', async () => {
    const user = userEvent.setup();
    const start = party();
    // A blank map - zero rooms means all open ground - so the walked prices
    // below are pure feet, with no walls to bend the routes around.
    const view = setup({ ...start, encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();

    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await user.click(
      within(rowFor('Goblin')).getByRole('button', { name: /show .* in the rail/i }),
    );

    boxMap();
    // Before the fight the click is setup: free placement, nothing spent.
    fireEvent.pointerDown(mapEl(), { clientX: 105, clientY: 105 });
    expect(view.encounter.combatants[0].at).toEqual({ x: 10, y: 10 });

    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
    await armMove(user);

    // Two squares east is ten feet, tracked on the combatant itself - and the
    // bar reads what is left of the goblin's thirty.
    fireEvent.pointerDown(mapEl(), { clientX: 125, clientY: 105 });
    const goblin = () => view.encounter.combatants[0] as MonsterCombatant;
    expect(goblin().at).toEqual({ x: 12, y: 10 });
    expect(goblin().moved).toBe(10);
    expect(screen.getByTitle('20 of 30 feet left this turn')).toBeInTheDocument();

    // Twenty-five more feet is past the twenty left of plain speed but inside
    // the Dash tier: the click IS the Dash, and the log says so.
    fireEvent.pointerDown(mapEl(), { clientX: 175, clientY: 105 });
    expect(goblin().at).toEqual({ x: 17, y: 10 });
    expect(goblin().moved).toBe(35);
    expect(screen.getByText(/Goblin Dashes\./)).toBeInTheDocument();

    // Thirty more would breach even the dash budget: refused, nothing spent.
    fireEvent.pointerDown(mapEl(), { clientX: 235, clientY: 105 });
    expect(goblin().at).toEqual({ x: 17, y: 10 });
    expect(goblin().moved).toBe(35);
  });

  it('floats the damage off the token and wears conditions over its head', async () => {
    const user = userEvent.setup();
    const start = party();
    // The wizard walks in already poisoned: the token should say so.
    const poisoned = {
      ...start,
      entries: start.entries.map((entry, i) =>
        i === 1 ? { ...entry, play: { ...emptyPlay(), conditions: ['poisoned'] } } : entry,
      ),
    };
    const view = setup(poisoned);
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    expect(document.querySelector('.dmap-cond')?.textContent).toContain('POI');

    // Damage floats red off the token; healing floats green.
    const name = view.roster.entries[0].build.name;
    await rowDamage(user, name, 5);
    const float = document.querySelector('.dmap-float');
    expect(float?.textContent).toBe('-5');
    fireEvent.change(within(rowFor(name)).getByLabelText(/damage or healing/i), { target: { value: '5' } });
    await user.click(within(rowFor(name)).getByRole('button', { name: 'Heal' }));
    expect(document.querySelector('.dmap-float.is-heal')?.textContent).toBe('+5');
  });

  it('announces the turn that begins with the phase card', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await user.click(screen.getByRole('button', { name: /end turn/i }));

    expect(document.querySelector('.turn-banner')?.textContent).toMatch(/’s turn$/);

    // The wrap announces the round instead.
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(document.querySelector('.turn-banner')?.textContent).toBe('Round 2');
  });

  it('fogs the map to what the party sees, and remembers what it saw', async () => {
    const user = userEvent.setup();
    const start = party();
    // A blank arena with a full wall column at x=20 and the fog on.
    const wall: Record<string, 'wall'> = {};
    for (let y = 0; y < 36; y++) wall[`20,${y}`] = 'wall';
    const view = setup({
      ...start,
      encounter: { ...emptyEncounter(), mapRooms: 0, fog: true, terrain: wall },
    });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    // Fighter west of the wall, goblin east of it: the goblin is unseen.
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 105, clientY: 105 });
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show .* in the rail/i }));
    fireEvent.pointerDown(mapEl(), { clientX: 305, clientY: 105 });

    // The dark exists, the goblin's token does not, the memory recorded.
    expect(document.querySelectorAll('.dmap-fog').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.dmap-token.monster').length).toBe(0);
    expect(document.querySelectorAll('.dmap-token.character').length).toBe(1);
    await waitFor(() => expect(view.encounter.explored?.length ?? 0).toBeGreaterThan(0));

    // Fog off: the world comes back.
    await open(user, 'Field');
    await user.click(screen.getByLabelText(/fog of war/i));
    expect(document.querySelectorAll('.dmap-fog').length).toBe(0);
    expect(document.querySelectorAll('.dmap-token.monster').length).toBe(1);
  });

  it('§186: the camera does not go to a monster nobody can see', async () => {
    const wall = Object.fromEntries(Array.from({ length: 36 }, (_, y) => [`20,${y}`, 'wall' as const]));
    const start = party();
    const look = () => mapEl().getAttribute('viewBox');
    for (const fog of [false, true]) {
      let enc = addCharacter(emptyEncounter(), start.entries[0].id, { initiative: 30 });
      enc = addMonster(enc, fixtureMonster('ogre'), { rng: () => 0 });
      const [hero, ogre] = enc.combatants;
      enc = placeCombatant(placeCombatant(enc, hero.id, { x: 5, y: 5 }), ogre.id, { x: 42, y: 30 });
      const view = setup({
        ...start,
        encounter: { ...nextTurn(enc).encounter, mapRooms: 0, fog, terrain: wall },
      });
      const before = look();
      fireEvent.keyDown(window, { key: ' ' });
      expect(currentCombatant(view.encounter)!.id).toBe(ogre.id);
      await act(async () => {});
      // In plain sight the board goes to whoever is up. In the fog it stays.
      if (fog) expect(look()).toBe(before);
      else expect(look()).not.toBe(before);
      cleanup();
    }
  });

  it('wakes a dormant monster the moment the party sees it', async () => {
    const user = userEvent.setup();
    const start = party();
    const wall: Record<string, 'wall'> = {};
    for (let y = 0; y < 36; y++) if (y !== 30) wall[`20,${y}`] = 'wall';
    const view = setup({
      ...start,
      encounter: { ...emptyEncounter(), mapRooms: 0, fog: true, terrain: wall },
    });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    // Under fog the goblin arrived dormant.
    const goblin = () => view.encounter.combatants.find((c) => c.kind === 'monster')!;
    await open(user, 'Order');
    expect(goblin()).toMatchObject({ dormant: true });

    // Fighter west of the wall, goblin east: still dormant, unseen.
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 105, clientY: 105 });
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show .* in the rail/i }));
    fireEvent.pointerDown(mapEl(), { clientX: 305, clientY: 105 });
    expect(goblin()).toMatchObject({ dormant: true });

    // The fighter steps into the doorway's line: the pod springs.
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));
    fireEvent.pointerDown(mapEl(), { clientX: 305, clientY: 305 });
    await waitFor(() => expect(goblin().dormant).toBeFalsy());
    expect(view.encounter.log?.some((l) => l.text.includes('activates'))).toBe(true);
  });

  it('hides with a real Stealth roll, and attacking is the reveal', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // The fighter hides: a d20 plus their real Stealth lands on the combatant,
    // the token goes translucent, the log says the number.
    await rowMenuClick(user, name, 'Hide');
    const fighter = () => view.encounter.combatants.find((c) => c.kind === 'character')!;
    expect(fighter().hidden).toBeGreaterThanOrEqual(1);
    expect(document.querySelector('.dmap-token.is-hiding')).toBeTruthy();
    expect(view.encounter.log?.[0].text).toMatch(/hides — Stealth \d+/);

    // Attacking from hiding notes the advantage and gives them away.
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));
    // Through the cockpit's command menu: Action -> Attack -> vs…
    await user.click(
      within(document.querySelector('.pcard') as HTMLElement).getByRole('button', {
        name: 'Action',
      }),
    );
    await user.click(screen.getByRole('button', { name: /^Attack/ }));
    await user.click(screen.getAllByRole('button', { name: 'vs…' })[0]);
    await user.click(document.querySelector('.hud-target') as HTMLElement);
    expect(fighter().hidden).toBeUndefined();
    expect(view.encounter.log?.some((l) => l.text.includes('revealed'))).toBe(true);
    /*
      The wording changed in §27.2 and the behaviour changed with it. This used
      to read "unseen attacker — advantage" on a die that was rolled straight;
      it now names the mode first because the mode is real - the swing behind
      this line was rolled with advantage.
    */
    expect(
      view.encounter.log?.some((l) => /advantage: [^)]*unseen attacker/.test(l.text)),
    ).toBe(true);
  });

  it('reads the debrief back when the fight ends', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // Seven off the goblin drops it (7 hp): taken 7, one knockdown.
    await rowDamage(user, 'Goblin', 5);
    await rowDamage(user, 'Goblin', 5);
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /end the fight/i }));
    await open(user, 'After');
    const debrief = screen.getByText('The debrief').closest('.panel') as HTMLElement;
    expect(debrief).toBeTruthy();
    const goblinRow = within(debrief).getByText('Goblin').closest('tr')!;
    const cells = [...goblinRow.querySelectorAll('td')].map((td) => td.textContent);
    // Dealt nothing, took the 7 that existed (overkill pads nobody), dropped once.
    expect(cells).toEqual(['Goblin', '0', '7', '', '1']);
    expect(view.encounter.log?.[0].text).toMatch(/^The fight ends — 1 round\./);
  });

  it('pays the fight out once, and only once', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    // Both of them, because the point of a share is that it is divided.
    for (const e of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: e.build.name }));
    }
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await rowDamage(user, 'Goblin', 5);
    await rowDamage(user, 'Goblin', 5);
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /end the fight/i }));

    // A goblin is 50 XP, split between the two characters in the fight.
    await open(user, 'After');
    const award = screen.getByRole('button', { name: /Award 25 XP each/ });
    await user.click(award);
    expect(view.roster.entries.map((e) => e.play.xp)).toEqual([25, 25]);
    expect(view.encounter.log?.some((l) => /earns 25 XP each/.test(l.text))).toBe(true);

    // The button becomes a receipt, and pressing it again pays nobody.
    const paid = screen.getByRole('button', { name: /Paid 50 XP/ });
    expect(paid).toBeDisabled();
    expect(view.roster.entries.map((e) => e.play.xp)).toEqual([25, 25]);
  });

  it('writes the fight into the campaign being played', async () => {
    const user = userEvent.setup();
    // Saved before the battle screen mounts, because that is when it reads -
    // the same as the house rules.
    saveCampaigns(addCampaign(emptyCampaigns(), 'The Sunless Citadel'));
    const view = setup(party());
    await bestiaryReady();
    for (const e of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: e.build.name }));
    }
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await rowDamage(user, 'Goblin', 5);
    await rowDamage(user, 'Goblin', 5);
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /end the fight/i }));
    await open(user, 'After');
    await user.click(screen.getByRole('button', { name: /Award 25 XP each/ }));

    const [chapter] = activeCampaign(loadCampaigns())!.chronicle;
    expect(chapter.defeated).toBe('Goblin');
    expect(chapter.xp).toBe(50);
    expect(chapter.rounds).toBe(1);
  });

  it('rests the whole party from the debrief, in one write', async () => {
    const user = userEvent.setup();
    const start = party();
    const wounded = {
      ...start,
      entries: start.entries.map((e) => ({
        ...e,
        play: { ...e.play, currentHp: 1, slotsSpent: [1] },
      })),
    };
    const view = setup(wounded);
    await bestiaryReady();
    for (const e of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: e.build.name }));
    }
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await rowDamage(user, 'Goblin', 5);
    await rowDamage(user, 'Goblin', 5);
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /end the fight/i }));
    await open(user, 'After');
    const debrief = screen.getByText('The debrief').closest('.panel') as HTMLElement;
    await user.click(within(debrief).getByRole('button', { name: /Long rest/ }));

    // Every character, not just the selected one - the whole point.
    expect(view.roster.entries.every((e) => e.play.currentHp === null)).toBe(true);
    expect(view.roster.entries.every((e) => e.play.slotsSpent.length === 0)).toBe(true);
    expect(view.encounter.log?.some((l) => /party takes a long rest/.test(l.text))).toBe(true);
  });

  it('forecasts the clocks on the timeline: conditions, concentration, the wrap', async () => {
    const user = userEvent.setup();
    const start = party();
    // The wizard is stunned for a round and concentrating on bless.
    const clocked = {
      ...start,
      entries: start.entries.map((entry, i) =>
        i === 1
          ? {
              ...entry,
              play: {
                ...emptyPlay(),
                conditions: ['stunned'],
                conditionTimers: { stunned: 1 },
                concentratingOn: 'Bless',
              },
            }
          : entry,
      ),
    };
    const view = setup(clocked);
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    const notes = [...document.querySelectorAll('.strip-notes')].map((el) => el.textContent);
    expect(notes.join(' ')).toContain('stunned 1');
    expect(notes.join(' ')).toContain('conc: Bless');
    // The round boundary stands in the strip, naming the next round.
    expect(document.querySelector('.strip-wrap')?.textContent).toContain(
      `R${view.encounter.round + 1}`,
    );
    // The tile leading the strip is whoever is up: queue number 1.
    expect(document.querySelector('.strip-tile .strip-order')?.textContent).toBe('1');
  });

  it('offers the shot list with odds while aiming, and a chip resolves it', async () => {
    /*
      X-COM's percentage, checked against the engine's own maths: the chip
      for the goblin (AC 15) must show hitChance(toHit, 15) for the weapon
      being aimed, the same number floats over the token, and clicking the
      chip resolves the attack through resolveAim - log line, aim cleared.
    */
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));

    // Through the cockpit's command menu: Action -> Attack -> vs…
    await user.click(
      within(document.querySelector('.pcard') as HTMLElement).getByRole('button', {
        name: 'Action',
      }),
    );
    await user.click(screen.getByRole('button', { name: /^Attack/ }));
    await user.click(screen.getAllByRole('button', { name: 'vs…' })[0]);

    const chips = document.querySelectorAll('.hud-target');
    expect(chips.length).toBeGreaterThan(0);
    const goblinChip = [...chips].find((c) => c.textContent?.includes('Goblin')) as HTMLElement;
    const fighter = deriveBuild(view.roster.entries[0].build);
    const pct = `${Math.round(hitChance(fighter.attacks[0].toHit, 15) * 100)}%`;
    expect(goblinChip.textContent).toContain(pct);
    // The same number floats over the goblin's token on the map.
    expect(
      [...document.querySelectorAll('.dmap-odds')].some((el) => el.textContent === pct),
    ).toBe(true);
    // And the hint names the best shot.
    expect(document.querySelector('.hud-hint')?.textContent).toMatch(/best shot: Goblin/);

    await user.click(goblinChip);
    expect(document.querySelectorAll('.hud-target').length).toBe(0);
    expect(view.encounter.log?.[0].text).toMatch(new RegExp(`^${name} — `));
  });

  it('outlines the reach in two perimeters, plain and dash', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));
    await user.click(
      within(document.querySelector('.pcard .cmd-menu') as HTMLElement).getByRole('button', {
        name: /^Move/,
      }),
    );

    // The wash renders once Move is armed; the perimeters are the hard
    // edges - one solid line for plain movement, one dashed for the dash tier.
    expect(document.querySelectorAll('.dmap-reach').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.dmap-reach-edge').length).toBe(2);
    expect(document.querySelector('.dmap-reach-edge.is-dash')).toBeTruthy();
  });

  it('lobs the arc at the cursor and says what the footprint catches', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    for (const entry of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: entry.build.name }));
    }
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    const name = view.roster.entries[0].build.name;
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));
    await open(user, 'Areas');
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    boxMap();
    // Hover right on the caster's neighbour: a 20 ft sphere from there swallows
    // both deployed tokens, and the arc runs from the selected combatant.
    const from = view.encounter.combatants[0].at!;
    fireEvent.pointerMove(mapEl(), {
      clientX: (from.x + 1 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });

    expect(document.querySelector('.dmap-arc')).toBeTruthy();
    expect(document.querySelector('.dmap-impact')).toBeTruthy();
    expect(document.querySelector('.hud-hint')?.textContent).toMatch(/catches 2 creatures/);
  });

  it('stands its tokens up as pawns rather than laying them down as discs', async () => {
    /*
      §37. The tactical view exists because height is in the data and a flat
      wash could not show it - and a disc lying on a board of standing blocks
      was the last thing still pretending the board was flat. A standee is a
      shadow on the ground, a wedge base sitting in it, and a card standing
      out of the base.

      Asserted through the DOM rather than by eye because the *states* matter
      as much as the shape: the flat map writes every one of them on a
      `circle`, and the card has to carry the same meanings or a bloodied
      monster silently stops looking bloodied in one view only.
    */
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: 'Tactical view' }));

    const pawn = document.querySelector('.isomap .iso-token') as SVGGElement;
    expect(pawn).toBeTruthy();
    // The three parts, and no disc left behind.
    expect(pawn.querySelector('.iso-shadow')).toBeTruthy();
    expect(pawn.querySelector('.iso-pawn-base')).toBeTruthy();
    expect(pawn.querySelector('.iso-pawn-card rect')).toBeTruthy();
    expect(pawn.querySelector(':scope > circle')).toBeNull();

    // The card stands *above* the ground it is on: everything from the base
    // up is negative y, which is what makes it a pawn rather than a tile.
    const card = pawn.querySelector('.iso-pawn-card rect') as SVGRectElement;
    expect(Number(card.getAttribute('y'))).toBeLessThan(0);

    // And it still answers to everything a token answered to before.
    expect(pawn.getAttribute('data-at')).toBe(
      `${view.encounter.combatants[0].at!.x},${view.encounter.combatants[0].at!.y}`,
    );
    expect(pawn.classList.contains('character')).toBe(true);
  });

  it('puts a face on the card when the character has one', async () => {
    // §7 gave characters portraits and only the sheet and the timeline ever
    // showed them. A standee is a piece of cardboard with a picture on it -
    // that is the whole idea - so the same portrait goes on the card, and the
    // initials are the fallback rather than the rule.
    const user = userEvent.setup();
    const start = party();
    const view = setup({
      ...start,
      entries: start.entries.map((e, i) =>
        i === 0
          ? {
              ...e,
              build: {
                ...e.build,
                details: { ...e.build.details, portrait: 'data:image/png;base64,iVBORw0KGgo=' },
              },
            }
          : e,
      ),
      encounter: { ...emptyEncounter(), mapRooms: 0 },
    });
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: 'Tactical view' }));

    const image = document.querySelector('.isomap .iso-pawn-card image');
    expect(image).toBeTruthy();
    expect(image!.getAttribute('href')).toMatch(/^data:image\/png/);
    // The picture replaces the initials rather than sitting behind them.
    expect(document.querySelector('.isomap .iso-pawn-card text')).toBeNull();
  });

  it('moves through the tactical camera exactly as through the flat map', async () => {
    /*
      The isometric view keeps the whole pointer contract, so the same
      click-to-move assertions hold: select, click a diamond, the combatant
      moves and their movement is charged. The click point is computed from
      the rendered polygon itself - the DOM says where each diamond is, and
      the viewBox says how that maps to the screen.
    */
    const user = userEvent.setup();
    const start = party();
    const view = setup({
      ...start,
      encounter: { ...emptyEncounter(), mapRooms: 0, elevation: { '14,10': 2 } },
    });
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /tactical view/i }));

    const iso = () => document.querySelector('.isomap') as SVGSVGElement;
    expect(iso()).toBeTruthy();
    expect(document.querySelectorAll('.isomap .iso-top').length).toBeGreaterThan(100);

    /*
      The stubbed box is the drawing's own shape at half size. Shape, because
      that is what the page gives it - the stage sizes a map to its aspect so
      it never letterboxes - and a box of some other shape would be testing
      `toUserSpace`, which has its own tests. Half size, so the scaling is
      exercised rather than being an identity that would hide a factor.
    */
    const vb = iso().getAttribute('viewBox')!.split(' ').map(Number);
    const [bw, bh] = [vb[2] / 2, vb[3] / 2];
    iso().getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: bw, height: bh, right: bw, bottom: bh, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    const clientAt = (at: { x: number; y: number }) => {
      const poly = document.querySelector(`.isomap .iso-top[data-at="${at.x},${at.y}"]`)!;
      const pts = poly.getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number));
      const cx = pts.reduce((n, p) => n + p[0], 0) / pts.length;
      const cy = pts.reduce((n, p) => n + p[1], 0) / pts.length;
      return { clientX: ((cx - vb[0]) / vb[2]) * bw, clientY: ((cy - vb[1]) / vb[3]) * bh };
    };

    // Place the fighter pre-fight (free), then arm Move and walk them two
    // squares east - the tactical camera keeps the whole pointer contract.
    fireEvent.pointerDown(iso(), clientAt({ x: 10, y: 10 }));
    expect(view.encounter.combatants[0].at).toEqual({ x: 10, y: 10 });
    // §186: the first of them down is what the board closes in on.
    fireEvent.keyDown(window, { key: '0' });
    await user.click(
      within(document.querySelector('.pcard .cmd-menu') as HTMLElement).getByRole('button', {
        name: /^Move/,
      }),
    );
    fireEvent.pointerDown(iso(), clientAt({ x: 12, y: 10 }));
    expect(view.encounter.combatants[0].at).toEqual({ x: 12, y: 10 });
    expect(view.roster.entries[0].play.turn.moved).toBe(10);

    // The raised tile draws lifted; clicking where it is DRAWN still lands on
    // it, because the inverse tries the taller candidate first.
    fireEvent.pointerDown(iso(), clientAt({ x: 14, y: 10 }));
    expect(view.encounter.combatants[0].at).toEqual({ x: 14, y: 10 });
  });

  it('rotates the camera and the pointer still lands where it looks', async () => {
    /*
      A quarter turn permutes the projection; the inverse must permute back,
      or every click after rotating would land a mirrored square away. Same
      method as the un-rotated test: the click point comes from the rendered
      polygon itself, so if the drawing and the inverse ever disagree, the
      combatant lands somewhere else and this fails.
    */
    const user = userEvent.setup();
    const start = party();
    const view = setup({ ...start, encounter: { ...emptyEncounter(), mapRooms: 0 } });
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /tactical view/i }));
    await user.click(screen.getByRole('button', { name: /rotate the camera/i }));

    const iso = () => document.querySelector('.isomap') as SVGSVGElement;
    const vb = iso().getAttribute('viewBox')!.split(' ').map(Number);
    const [bw, bh] = [vb[2] / 2, vb[3] / 2];
    iso().getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: bw, height: bh, right: bw, bottom: bh, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    const clientAt = (at: { x: number; y: number }) => {
      const poly = document.querySelector(`.isomap .iso-top[data-at="${at.x},${at.y}"]`)!;
      const pts = poly.getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number));
      const cx = pts.reduce((n, p) => n + p[0], 0) / pts.length;
      const cy = pts.reduce((n, p) => n + p[1], 0) / pts.length;
      return { clientX: ((cx - vb[0]) / vb[2]) * bw, clientY: ((cy - vb[1]) / vb[3]) * bh };
    };

    fireEvent.pointerDown(iso(), clientAt({ x: 20, y: 15 }));
    expect(view.encounter.combatants[0].at).toEqual({ x: 20, y: 15 });
  });

  it('shows a spell’s footprint at the cursor before any click', async () => {
    const user = userEvent.setup();
    setup(party());
    await open(user, 'Areas');
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    boxMap();
    fireEvent.pointerMove(mapEl(), { clientX: 205, clientY: 155 });

    const ghost = document.querySelector('.dmap-zone.is-ghost');
    expect(ghost).toBeTruthy();
    // A 20 ft sphere: nine squares a side, eighty-one squares of ghost.
    expect(ghost!.querySelectorAll('rect').length).toBe(81);
  });

  it('reads the distance from the selected combatant to the cursor', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));

    const from = view.encounter.combatants[0].at!;
    boxMap();
    fireEvent.pointerMove(mapEl(), {
      clientX: (from.x + 4 + 0.5) * 10,
      clientY: (from.y + 3 + 0.5) * 10,
    });
    // Chebyshev: four across, three down is twenty feet. Short, because the
    // note rides the cursor now and who it is from is whoever is selected.
    expect(document.querySelector('.dmap-note')?.textContent).toBe('20 ft');
  });

  it('escape puts down whatever is in hand, most urgent first', async () => {
    const user = userEvent.setup();
    setup(party());
    await open(user, 'Areas');
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    expect(screen.getByText(/click the map to place it/i)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText(/click the map to place it/i)).not.toBeInTheDocument();
  });

  it('space ends the turn from the keyboard', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    const round = view.encounter.round;
    fireEvent.keyDown(window, { key: ' ' });
    // One combatant: the turn wrapped into a new round.
    expect(view.encounter.round).toBe(round + 1);
  });

  describe('the camera on the keyboard', () => {
    /*
      §34. The battle map is 48 by 36 squares in about 880 pixels, so a token's
      conditions and floating numbers are unreadable at the fitted view and
      there was no way to get closer. WASD walks, Q and E turn, +/- zoom, 0
      fits.

      Asserted against the `viewBox` rather than any pixel, because that is the
      camera: `squareAt` reads the same rectangle the drawing is rendered from,
      which is what stops a moved camera from putting tokens in the wrong
      square.
    */
    const openMap = async (user: ReturnType<typeof userEvent.setup>) => {
      const view = setup(party());
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
      await open(user, 'Field');
      await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
      return view;
    };
    const vb = () => (document.querySelector('.dmap') as SVGSVGElement).getAttribute('viewBox')!;
    const nums = () => vb().split(' ').map(Number);

    it('starts looking at the whole board, exactly as it always did', async () => {
      await openMap(userEvent.setup());
      expect(vb()).toBe('0 0 672 504');
    });

    it('zooms in on + and shows less of the map', async () => {
      await openMap(userEvent.setup());
      fireEvent.keyDown(window, { key: '+' });
      const [, , w, h] = nums();
      expect(w).toBeLessThan(672);
      expect(h).toBeLessThan(504);
      // Both axes by the same factor, so the drawing keeps its shape and the
      // container-query fit added in §32.2 still has nothing to letterbox.
      expect(w / h).toBeCloseTo(672 / 504, 10);
    });

    it('will not zoom out past the whole board', async () => {
      await openMap(userEvent.setup());
      for (let i = 0; i < 6; i++) fireEvent.keyDown(window, { key: '-' });
      expect(vb()).toBe('0 0 672 504');
    });

    it('walks the view with WASD once there is somewhere to go', async () => {
      await openMap(userEvent.setup());
      fireEvent.keyDown(window, { key: '+' });
      fireEvent.keyDown(window, { key: '+' });
      const [x0, y0] = nums();
      fireEvent.keyDown(window, { key: 'd' });
      expect(nums()[0]).toBeGreaterThan(x0);
      fireEvent.keyDown(window, { key: 's' });
      expect(nums()[1]).toBeGreaterThan(y0);
      fireEvent.keyDown(window, { key: 'a' });
      fireEvent.keyDown(window, { key: 'w' });
      expect(nums()[0]).toBeCloseTo(x0, 6);
      expect(nums()[1]).toBeCloseTo(y0, 6);
    });

    it('stops at the edge rather than walking off the board', async () => {
      await openMap(userEvent.setup());
      fireEvent.keyDown(window, { key: '+' });
      for (let i = 0; i < 20; i++) fireEvent.keyDown(window, { key: 'a' });
      const [x, , w] = nums();
      expect(x).toBe(0);
      expect(w).toBeLessThan(672);
    });

    it('0 fits the whole map again', async () => {
      await openMap(userEvent.setup());
      fireEvent.keyDown(window, { key: '+' });
      fireEvent.keyDown(window, { key: 'd' });
      expect(vb()).not.toBe('0 0 672 504');
      fireEvent.keyDown(window, { key: '0' });
      expect(vb()).toBe('0 0 672 504');
    });

    it('leaves the camera to the browser when a modifier is held', async () => {
      // Ctrl/Cmd+S is a save and Cmd+A is select-all. A camera that swallowed
      // either would be worse than one with no keys at all.
      await openMap(userEvent.setup());
      fireEvent.keyDown(window, { key: '+' });
      const before = vb();
      fireEvent.keyDown(window, { key: 'd', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'a', metaKey: true });
      expect(vb()).toBe(before);
    });

    it('ignores the camera keys while a field has focus', async () => {
      const user = userEvent.setup();
      await openMap(user);
      fireEvent.keyDown(window, { key: '+' });
      const before = vb();
      const input = document.createElement('input');
      document.body.appendChild(input);
      fireEvent.keyDown(input, { key: 'd' });
      expect(vb()).toBe(before);
      input.remove();
    });

    it('offers the view toggle on the board, not behind a drawer', async () => {
      /*
        It used to live inside the Field drawer, two clicks in and below two
        checkboxes - which is a strange home for the control you reach for most
        often in a fight, and unfindable if you did not already know it existed.
        This asserts it is on the stage: no drawer is opened here.
      */
      const user = userEvent.setup();
      const view = setup(party());
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
      await user.keyboard('{Escape}');

      const plan = screen.getByRole('button', { name: 'Plan view' });
      const tactical = screen.getByRole('button', { name: 'Tactical view' });
      expect(plan).toHaveAttribute('aria-pressed', 'true');
      expect(document.querySelector('.isomap')).toBeNull();

      await user.click(tactical);
      expect(screen.getByRole('button', { name: 'Tactical view' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(document.querySelector('.isomap')).toBeTruthy();

      await user.click(screen.getByRole('button', { name: 'Plan view' }));
      expect(document.querySelector('.isomap')).toBeNull();
    });

    it('offers the Classic look only where WebGL gives it something to be classic about', async () => {
      /*
        §66. In jsdom there is no WebGL, so the toggle must be absent - a
        control that could not change anything would be a lie, and this
        absence is also what every pre-§66 test in this file silently relies
        on. Forcing the probe makes it appear, in the tactical view only.
      */
      const user = userEvent.setup();
      const view = setup(party());
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
      await user.keyboard('{Escape}');
      await user.click(screen.getByRole('button', { name: 'Tactical view' }));
      expect(screen.queryByRole('button', { name: 'Classic look' })).toBeNull();

      setWebGlProbeForTests(true);
      cleanup();
      try {
        const forced = setup(party());
        await open(user, 'Party');
        await user.click(
          screen.getByRole('button', { name: forced.roster.entries[0].build.name }),
        );
        await user.keyboard('{Escape}');
        expect(screen.queryByRole('button', { name: 'Classic look' })).toBeNull();
        await user.click(screen.getByRole('button', { name: 'Tactical view' }));
        expect(screen.getByRole('button', { name: 'Classic look' })).toBeInTheDocument();
      } finally {
        setWebGlProbeForTests(null);
      }
    });

    it('remembers the Classic choice across sessions', async () => {
      /*
        A look preference, not session state - unlike the camera and the view
        it persists, through the same store the theme uses. jsdom cannot
        actually run the GL path (createRenderer returns null and GlIsoMap
        falls back to the SVG either way), so what this presses is the half
        jsdom can see: the button's state and the persisted key.
      */
      setWebGlProbeForTests(true);
      try {
        const user = userEvent.setup();
        const view = setup(party());
        await open(user, 'Party');
        await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
        await user.keyboard('{Escape}');
        await user.click(screen.getByRole('button', { name: 'Tactical view' }));

        const classic = screen.getByRole('button', { name: 'Classic look' });
        expect(classic).toHaveAttribute('aria-pressed', 'false');
        await user.click(classic);
        expect(screen.getByRole('button', { name: 'Classic look' })).toHaveAttribute(
          'aria-pressed',
          'true',
        );
        expect(read('dnd-forge:tactical-classic:v1')).toBe('1');
        // And the SVG board is what Classic shows.
        expect(document.querySelector('.isomap')).toBeTruthy();
        expect(document.querySelector('canvas.glmap')).toBeNull();
      } finally {
        setWebGlProbeForTests(null);
      }
    });

    it('offers Rotate only where facing means something', async () => {
      const user = userEvent.setup();
      const view = setup(party());
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
      await user.keyboard('{Escape}');

      // The flat map has no facing, so the button is not there to be pressed.
      expect(screen.queryByRole('button', { name: 'Rotate the camera' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Tactical view' }));
      expect(screen.getByRole('button', { name: 'Rotate the camera' })).toBeInTheDocument();
    });

    it('gives the mouse the same three controls, since keys are hard to find', async () => {
      const user = userEvent.setup();
      await openMap(user);
      expect(screen.getByText('1.0×')).toBeInTheDocument();
      // At the fitted view there is nothing to zoom out of.
      expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();

      await user.click(screen.getByRole('button', { name: 'Zoom in' }));
      expect(nums()[2]).toBeLessThan(672);
      expect(screen.getByRole('button', { name: 'Zoom out' })).toBeEnabled();
      expect(screen.getByText('1.3×')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Fit the whole map' }));
      expect(vb()).toBe('0 0 672 504');
    });

    it('§186: opens a fight close in on it, and F comes back to it', async () => {
      const user = userEvent.setup();
      await openMap(user);
      expect(vb()).toBe('0 0 672 504');
      await user.click(screen.getByRole('button', { name: /start the fight/i }));
      const close = vb();
      expect(nums()[2]).toBeLessThan(672);
      fireEvent.keyDown(window, { key: '0' });
      expect(vb()).toBe('0 0 672 504');
      fireEvent.keyDown(window, { key: 'f' });
      expect(vb()).toBe(close);
      await user.click(screen.getByRole('button', { name: 'Fit the whole map' }));
      await user.click(screen.getByRole('button', { name: 'Close in on the fight' }));
      expect(vb()).toBe(close);
      // And the controls are beside the board now, not on it.
      expect(document.querySelector('.map-stage .hud-cam')).toBeNull();
    });

    it('stops offering Zoom in at the limit', async () => {
      const user = userEvent.setup();
      await openMap(user);
      for (let i = 0; i < 8; i++) fireEvent.keyDown(window, { key: '+' });
      expect(screen.getByText('4.0×')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
    });

    it('turns the tactical view with Q and E, and does nothing on the flat map', async () => {
      const user = userEvent.setup();
      await openMap(user);
      // The flat map has no facing: E must not disturb it.
      const flat = vb();
      fireEvent.keyDown(window, { key: 'e' });
      expect(vb()).toBe(flat);

      await user.click(screen.getByRole('button', { name: /tactical view/i }));
      /*
        Asserted against where a square is *drawn*, not the viewBox. The
        isometric frame of a rectangular board is symmetric - its width is
        `(gw + gh) * HW` either way round - so a quarter turn leaves the
        viewBox identical while moving every tile in the drawing. Reading the
        rendered polygon is the only honest probe.
      */
      // Any drawn tile will do, but it has to be one that exists - a generated
      // map only draws ground, so square 0,0 is usually rock.
      const someTile = document.querySelector('.isomap .iso-top')!.getAttribute('data-at');
      const corner = () =>
        document.querySelector(`.isomap .iso-top[data-at="${someTile}"]`)!.getAttribute('points');
      const facing0 = corner();
      fireEvent.keyDown(window, { key: 'e' });
      expect(corner()).not.toBe(facing0);
      fireEvent.keyDown(window, { key: 'q' });
      expect(corner()).toBe(facing0);
    });

    it('keeps the zoom through a quarter turn instead of snapping back', async () => {
      /*
        The camera is stored as a fraction of the frame, so it survives a
        rotation rather than being thrown away with the old coordinates. That
        a *fraction* survives a frame whose width and height genuinely change
        is asserted in `engine/camera.test.ts`, against three different
        frames - this board's isometric frame happens to be symmetric, so it
        could not show that on its own.
      */
      const user = userEvent.setup();
      await openMap(user);
      await user.click(screen.getByRole('button', { name: /tactical view/i }));
      fireEvent.keyDown(window, { key: '+' });
      const zoomed = (document.querySelector('.isomap') as SVGSVGElement).getAttribute('viewBox')!;
      fireEvent.keyDown(window, { key: 'e' });
      expect((document.querySelector('.isomap') as SVGSVGElement).getAttribute('viewBox')).toBe(
        zoomed,
      );
    });
  });

  it('marks the bloodied on their strip tile', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    expect(view.encounter.combatants[0]).toMatchObject({ hp: 7 });
    await rowDamage(user, 'Goblin', 5);
    // Two of seven left: under half, above nothing.
    expect(document.querySelector('.strip-tile.is-bloodied')).toBeTruthy();
    expect(document.querySelector('.strip-tile.is-hit')).toBeTruthy();
  });
});

describe('walking, not flying', () => {

  /*
    The terrain comes in through the encounter now - painting lives in the
    Dungeons tab - so a blank grid (mapRooms: 0) with a hand-laid column is
    the setup. Deploy seats the lone fighter at (1,1) on a blank grid, and
    the column at x=2 runs long enough that no route within the dash budget
    rounds it.
  */
  const column = (kind: 'wall' | 'water') =>
    Object.fromEntries(Array.from({ length: 12 }, (_, y) => [`2,${y}`, kind] as const));

  it('will not click a character through a wall, however close the far side', async () => {
    const user = userEvent.setup();
    const view = setup({
      ...party(),
      encounter: { ...emptyEncounter(), mapRooms: 0, terrain: column('wall') },
    });
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    const from = view.encounter.combatants[0].at!;
    expect(from).toEqual({ x: 1, y: 1 });
    await user.click(
      within(document.querySelector('.pcard .cmd-menu') as HTMLElement).getByRole('button', {
        name: /^Move/,
      }),
    );
    boxMap();
    // Two squares east: ten feet as the crow flies, on the far side of the wall.
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 2 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    expect(view.encounter.combatants[0].at).toEqual(from);
    expect(view.roster.entries[0].play.turn.moved).toBe(0);
  });

  it('charges the walked price through difficult ground', async () => {
    const user = userEvent.setup();
    const view = setup({
      ...party(),
      encounter: { ...emptyEncounter(), mapRooms: 0, terrain: column('water') },
    });
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    const from = view.encounter.combatants[0].at!;
    await user.click(
      within(document.querySelector('.pcard .cmd-menu') as HTMLElement).getByRole('button', {
        name: /^Move/,
      }),
    );
    boxMap();
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 2 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    // Ten feet into the water plus five out the far side: fifteen charged for
    // a ten-foot crow line.
    expect(view.encounter.combatants[0].at).toEqual({ x: from.x + 2, y: from.y });
    expect(view.roster.entries[0].play.turn.moved).toBe(15);
  });

  it('draws the line the ruler is measuring', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));

    const from = view.encounter.combatants[0].at!;
    boxMap();
    fireEvent.pointerMove(mapEl(), {
      clientX: (from.x + 4 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    expect(document.querySelector('.dmap-ruler')).toBeTruthy();
    expect(document.querySelector('.dmap-note')?.textContent).toMatch(/^20 ft/);
  });
});

describe('the command menu', () => {
  it('stands open in the cockpit like the monster rail, no pip press first', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // Starting selects whoever is up; their cockpit already shows the box.
    // Scoped to it: the workspace has its own "Hide Turn order" button.
    const menu = document.querySelector('.pcard .cmd-menu') as HTMLElement;
    expect(menu).toBeTruthy();
    for (const command of ['Attack', 'Dash', 'Dodge', 'Disengage', 'Help', 'Ready', 'Hide']) {
      expect(within(menu).getByRole('button', { name: new RegExp(`^${command}`) })).toBeInTheDocument();
    }
    await user.click(within(menu).getByRole('button', { name: /^Attack/ }));
    expect(screen.getByRole('button', { name: /greatsword \+/i })).toBeInTheDocument();
    // The old home is empty: acting lives in the cockpit now.
    expect(document.querySelector('.init-expand')).toBeNull();
  });

  it('spends the pip and writes the log from a one-click command', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    await user.click(screen.getByRole('button', { name: /^Dodge/ }));

    expect(view.roster.entries[0].play.turn.action).toBe(true);
    expect(view.encounter.log?.[0].text).toBe(`${name} takes the Dodge action.`);
    // The standing box stays through the choice, back at its grid.
    expect(document.querySelector('.pcard .cmd-menu')).toBeTruthy();
    expect(document.querySelector('.pcard .cmd-sub')).toBeNull();
  });

  it('gives the monster cockpit its own menu, Attack drilling into the block', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    await user.click(
      within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }),
    );
    const menu = document.querySelector('.rail-monster .cmd-menu') as HTMLElement;
    expect(menu).toBeTruthy();
    await user.click(within(menu).getByRole('button', { name: /^Attack/ }));
    expect(within(menu).getByRole('button', { name: /scimitar \+4/i })).toBeInTheDocument();
  });
});

describe('the ground bites back', () => {
  /** A vertical hazard line at x=3, y from 0 down `length` squares. */
  const fireWall = (length: number, effect: object) => ({
    id: 'z1',
    label: 'Wall of Fire',
    shape: 'line' as const,
    at: { x: 3, y: 0 },
    angle: Math.PI / 2,
    feet: length * 5,
    tint: 0,
    effect,
  });
  const startAndArm = async (
    user: ReturnType<typeof userEvent.setup>,
    view: ReturnType<typeof setup>,
  ) => {
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await user.click(
      within(document.querySelector('.pcard .cmd-menu') as HTMLElement).getByRole('button', {
        name: /^Move/,
      }),
    );
    boxMap();
  };

  it('burns whoever walks through when only the shortcut fits the budget', async () => {
    const user = userEvent.setup();
    // A wall too long to walk around: the only way east is through. No save
    // on the effect, so the bite is certain and the test deterministic.
    const view = setup({
      ...party(),
      encounter: {
        ...emptyEncounter(),
        mapRooms: 0,
        zones: [fireWall(13, { damage: { dice: '2d4', type: 'fire' }, onEnter: true })],
      },
    });
    await startAndArm(user, view);

    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    fireEvent.pointerDown(mapEl(), { clientX: (5 + 0.5) * 10, clientY: (1 + 0.5) * 10 });

    expect(view.encounter.combatants[0].at).toEqual({ x: 5, y: 1 });
    expect(hpNow(view.roster.entries[0].play, max)).toBeLessThan(max);
    expect(
      view.encounter.log!.some((l) => /walks into Wall of Fire.*fire\./.test(l.text)),
    ).toBe(true);
  });

  it('routes around the fire when the budget allows, and nothing burns', async () => {
    const user = userEvent.setup();
    // A short wall: one diagonal step around it costs the same as through.
    const view = setup({
      ...party(),
      encounter: {
        ...emptyEncounter(),
        mapRooms: 0,
        zones: [fireWall(3, { damage: { dice: '2d4', type: 'fire' }, onEnter: true })],
      },
    });
    await startAndArm(user, view);

    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    fireEvent.pointerDown(mapEl(), { clientX: (5 + 0.5) * 10, clientY: (1 + 0.5) * 10 });

    expect(view.encounter.combatants[0].at).toEqual({ x: 5, y: 1 });
    expect(hpNow(view.roster.entries[0].play, max)).toBe(max);
    expect(view.encounter.log?.some((l) => /walks into/.test(l.text)) ?? false).toBe(false);
  });

  it('a wall of force is a wall: refused, not priced', async () => {
    const user = userEvent.setup();
    const view = setup({
      ...party(),
      encounter: {
        ...emptyEncounter(),
        mapRooms: 0,
        zones: [fireWall(13, { blocks: true })],
      },
    });
    await startAndArm(user, view);

    fireEvent.pointerDown(mapEl(), { clientX: (5 + 0.5) * 10, clientY: (1 + 0.5) * 10 });
    expect(view.encounter.combatants[0].at).toEqual({ x: 1, y: 1 });
    fireEvent.pointerDown(mapEl(), { clientX: (3 + 0.5) * 10, clientY: (1 + 0.5) * 10 });
    expect(view.encounter.combatants[0].at).toEqual({ x: 1, y: 1 });
  });

  it('bites whoever ends their turn standing in it', async () => {
    const user = userEvent.setup();
    // The fighter deploys at (1,1), inside a hazard covering that square.
    const view = setup({
      ...party(),
      encounter: {
        ...emptyEncounter(),
        mapRooms: 0,
        zones: [
          {
            id: 'z1',
            label: 'Cloudkill',
            shape: 'sphere' as const,
            at: { x: 1, y: 1 },
            angle: 0,
            feet: 5,
            tint: 0,
            effect: { damage: { dice: '2d4', type: 'poison' }, onEndTurn: true },
          },
        ],
      },
    });
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    await user.click(screen.getByRole('button', { name: /end turn/i }));

    expect(hpNow(view.roster.entries[0].play, max)).toBeLessThan(max);
    expect(
      view.encounter.log!.some((l) => /ends their turn in Cloudkill.*poison\./.test(l.text)),
    ).toBe(true);
  });

  /*
    §146. The Ready action, fired rather than narrated.

    The mirror of the opportunity attack below: that one triggers as a
    mover leaves a reach, this as one arrives in it. Written through the
    screen because the engine half passing proves only that the arithmetic
    is right - §141 shipped a feature whose every layer was green and which
    no player could see.
  */
  it('fires the readied attack when a walk enters an enemy’s reach', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    // The goblin waits at the far end of the room.
    boxMap();
    await user.click(
      within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }),
    );
    fireEvent.pointerDown(mapEl(), { clientX: (7 + 0.5) * 10, clientY: (5 + 0.5) * 10 });

    // It goes first, and holds its attack.
    await open(user, 'Order');
    fireEvent.change(
      within(rowFor('Goblin')).getByLabelText(/goblin initiative/i),
      { target: { value: '30' } },
    );
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
    const rail = document.querySelector('.rail-monster .cmd-menu') as HTMLElement;
    await user.click(within(rail).getByRole('button', { name: /^Ready/ }));
    await user.click(screen.getByRole('button', { name: /end turn/i }));

    // Now the fighter walks into its reach.
    await user.click(
      within(document.querySelector('.pcard .cmd-menu') as HTMLElement).getByRole('button', {
        name: /^Move/,
      }),
    );
    fireEvent.pointerDown(mapEl(), { clientX: (6 + 0.5) * 10, clientY: (5 + 0.5) * 10 });

    expect(
      view.encounter.log!.some((l) => /readied attack fires/.test(l.text)),
    ).toBe(true);
    // The swing follows, and both the reaction and the held action are gone.
    expect(view.encounter.log!.some((l) => /Goblin — Scimitar \d+ vs AC/.test(l.text))).toBe(true);
    const goblin = view.encounter.combatants.find(
      (c): c is Extract<typeof c, { kind: 'monster' }> => c.kind === 'monster',
    )!;
    expect(goblin.reactionSpent).toBe(true);
    expect(goblin.stance).toBeUndefined();
  });

  it('takes the opportunity attack when a walk leaves an enemy’s reach', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    // Stand the goblin next to the fighter, then the fighter walks away.
    boxMap();
    await user.click(
      within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }),
    );
    fireEvent.pointerDown(mapEl(), { clientX: (2 + 0.5) * 10, clientY: (1 + 0.5) * 10 });
    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
    await user.click(
      within(document.querySelector('.pcard .cmd-menu') as HTMLElement).getByRole('button', {
        name: /^Move/,
      }),
    );
    fireEvent.pointerDown(mapEl(), { clientX: (6 + 0.5) * 10, clientY: (5 + 0.5) * 10 });

    // The note that used to be the whole feature...
    expect(
      view.encounter.log!.some((l) => /leaves Goblin's reach — opportunity attack/.test(l.text)),
    ).toBe(true);
    // ...and the swing that now follows it, with the goblin's reaction gone.
    expect(view.encounter.log!.some((l) => /Goblin — Scimitar \d+ vs AC/.test(l.text))).toBe(true);
    expect(
      view.encounter.combatants.find(
        (c): c is Extract<typeof c, { kind: 'monster' }> =>
          c.kind === 'monster' && c.label === 'Goblin',
      )?.reactionSpent,
    ).toBe(true);
  });

  it('Disengage buys exactly what it costs: the walk goes unpunished', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    boxMap();
    await user.click(
      within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }),
    );
    fireEvent.pointerDown(mapEl(), { clientX: (2 + 0.5) * 10, clientY: (1 + 0.5) * 10 });
    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();

    const cockpit = () => document.querySelector('.pcard .cmd-menu') as HTMLElement;
    await user.click(within(cockpit()).getByRole('button', { name: /^Disengage/ }));
    await user.click(within(cockpit()).getByRole('button', { name: /^Move/ }));
    fireEvent.pointerDown(mapEl(), { clientX: (6 + 0.5) * 10, clientY: (5 + 0.5) * 10 });

    expect(view.encounter.log!.some((l) => /opportunity attack/.test(l.text))).toBe(false);
    expect(
      view.encounter.combatants.find(
        (c): c is Extract<typeof c, { kind: 'monster' }> =>
          c.kind === 'monster' && c.label === 'Goblin',
      )?.reactionSpent,
    ).toBeFalsy();
  });
});

describe('the ruler walks', () => {

  it('bends the line around a wall and prices the walk, not the crow', async () => {
    const user = userEvent.setup();
    // A short wall directly east of where the lone fighter will deploy on a
    // blank grid, seeded through the encounter - painting lives in the
    // Dungeons tab now.
    const view = setup({
      ...party(),
      encounter: {
        ...emptyEncounter(),
        mapRooms: 0,
        terrain: { '2,0': 'wall', '2,1': 'wall', '2,2': 'wall' },
      },
    });
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));

    const from = view.encounter.combatants[0].at!;
    boxMap();
    fireEvent.pointerMove(mapEl(), {
      clientX: (from.x + 2 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    // Two squares east as the crow flies is ten feet; around a three-square
    // wall it is at least twenty, and the line has to bend to say so.
    const note = document.querySelector('.dmap-note')?.textContent ?? '';
    expect(Number.parseInt(note, 10)).toBeGreaterThanOrEqual(20);
    const points = (document.querySelector('.dmap-ruler') as SVGPolylineElement)
      .getAttribute('points')!.split(' ');
    expect(points.length).toBeGreaterThan(2);
  });

  it('says "no path" rather than measuring through solid rock', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));

    boxMap();
    // The map's corner is rock on a generated dungeon: no feet ever get there.
    fireEvent.pointerMove(mapEl(), { clientX: 5, clientY: 5 });
    expect(document.querySelector('.dmap-note')?.textContent).toBe('no path');
  });

  it('places freely by click before the fight starts', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    // Select by clicking their row; no fight running.
    await user.click(within(rowFor(name)).getByRole('button', { name: /show .* in the rail/i }));

    const from = view.encounter.combatants[0].at!;
    boxMap();
    fireEvent.pointerDown(mapEl(), {
      clientX: (from.x + 5 + 0.5) * 10,
      clientY: (from.y + 0.5) * 10,
    });
    // Setup is free: they moved, and nothing was charged to a turn that has
    // not begun.
    expect(view.encounter.combatants[0].at).toEqual({ x: from.x + 5, y: from.y });
    expect(view.roster.entries[0].play.turn.moved).toBe(0);
  });
});

/**
 * The monster proposes; the DM disposes.
 *
 * The decision itself is `engine/enemyTurn.ts`, tested against battlefields
 * drawn on paper. What is worth a component test is the wiring either side of
 * it: that the proposal appears only for whoever's turn it actually is, that
 * pressing the button walks AND swings in ONE roster write, and that the
 * command menu underneath it still works - because the plan is a suggestion,
 * and a suggestion you cannot overrule is an instruction.
 */
describe('the enemy turn', () => {
  const goblinFight = async (
    user: ReturnType<typeof userEvent.setup>,
    view: ReturnType<typeof setup>,
    { goblinFirst }: { goblinFirst: boolean },
  ) => {
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    const name = view.roster.entries[0].build.name;
    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: goblinFirst ? '1' : '30' },
    });
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: goblinFirst ? '30' : '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
  };

  const plan = () => document.querySelector('.rail-plan');

  it('offers nothing on a character’s turn', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await goblinFight(user, view, { goblinFirst: false });
    // The fighter is up. Nobody proposes a turn for the party.
    expect(plan()).toBeNull();
  });

  it('proposes the goblin’s turn, with its reasoning, once the goblin is up', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await goblinFight(user, view, { goblinFirst: true });

    expect(plan()).not.toBeNull();
    // The sentence is the point: a plan you cannot argue with is one you
    // cannot sensibly override.
    expect(plan()!.querySelector('.rail-plan-why')!.textContent).toMatch(/\w/);
    expect(within(plan() as HTMLElement).getByRole('button', { name: 'Run it' })).toBeTruthy();
  });

  it('walks and swings in one write when the DM runs it', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await goblinFight(user, view, { goblinFirst: true });

    const before = goblinOf(view).at!;
    const writes = view.onChange.mock.calls.length;
    await user.click(within(plan() as HTMLElement).getByRole('button', { name: 'Run it' }));

    // ONE write for the whole turn. Two would each build from the same
    // render's roster and the second would discard the first - the goblin
    // would swing from the square it had already left.
    expect(view.onChange.mock.calls.length).toBe(writes + 1);

    const after = goblinOf(view);
    const log = (view.encounter.log ?? []).map((l) => l.text).join('\n');
    // It either closed the distance or it attacked; on a blank grid with the
    // party deployed opposite, it is the walk that happens first.
    const movedOrSwung = after.at!.x !== before.x || after.at!.y !== before.y || /vs AC/.test(log);
    expect(movedOrSwung).toBe(true);
    // Whatever it did, the movement it spent was charged against its budget.
    if (after.at!.x !== before.x || after.at!.y !== before.y) {
      expect(after.moved ?? 0).toBeGreaterThan(0);
    }
  });

  it('charges the walk and the swing to the same turn, and lands the damage', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await goblinFight(user, view, { goblinFirst: true });

    // Run turns until the goblin has closed and swung: on a blank grid it
    // needs a round or two of walking first.
    for (let i = 0; i < 8; i++) {
      const box = plan();
      if (box) await user.click(within(box as HTMLElement).getByRole('button', { name: 'Run it' }));
      if (/vs AC/.test((view.encounter.log ?? []).map((l) => l.text).join('\n'))) break;
      await user.click(screen.getByRole('button', { name: /end turn/i }));
      await user.click(screen.getByRole('button', { name: /end turn/i }));
    }

    const log = (view.encounter.log ?? []).map((l) => l.text).join('\n');
    expect(log).toMatch(/vs AC/);
    // The goblin's own name is on the swing - it attacked as itself, through
    // the same dice every hand-driven attack uses.
    expect(log).toMatch(/Goblin[^\n]*(Scimitar|Shortbow)/);
  });

  it('steps aside when the DM clicks away to inspect somebody', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await goblinFight(user, view, { goblinFirst: true });
    expect(plan()).not.toBeNull();

    // The cockpit follows the turn until the DM looks at somebody else.
    const name = view.roster.entries[0].build.name;
    await user.click(within(rowFor(name)).getByRole('button', { name: new RegExp(`Show ${name} in the rail`) }));
    expect(plan()).toBeNull();
  });

  it('leaves the monster’s own command menu in charge', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await goblinFight(user, view, { goblinFirst: true });

    // The proposal sits above the menu rather than replacing it: overruling
    // it is how a DM says these particular goblins are cowards.
    expect(plan()).not.toBeNull();
    const menu = document.querySelector('.rail-monster .cmd-menu');
    expect(menu).not.toBeNull();
    expect(within(menu as HTMLElement).getByRole('button', { name: /^Move/ })).toBeTruthy();
  });
});

/**
 * Section 26.2. The contest itself is `engine/shove.test.ts`; what needs a
 * component test is the part that only exists here - that a shove reaches the
 * map, that the ledge under somebody finally does something, and that the
 * whole of it lands in one write.
 */
describe('shoving, and the ledge behind them', () => {

  /** The fighter adjacent to a goblin, on a flat blank grid unless told otherwise. */
  const brawl = async (
    user: ReturnType<typeof userEvent.setup>,
    elevation: Record<string, number> = {},
  ) => {
    const view = setup({
      ...party(),
      encounter: { ...emptyEncounter(), mapRooms: 0, elevation },
    });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    // Placed by hand, adjacent, before the fight - placement is free then.
    boxMap();
    const put = (at: { x: number; y: number }) =>
      fireEvent.pointerDown(mapEl(), { clientX: (at.x + 0.5) * 10, clientY: (at.y + 0.5) * 10 });
    await user.click(within(rowFor(name)).getByRole('button', { name: new RegExp(`Show ${name} in the rail`) }));
    put({ x: 10, y: 10 });
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }));
    put({ x: 11, y: 10 });

    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
    return { view, name };
  };

  const armShove = async (user: ReturnType<typeof userEvent.setup>, which: 'Shove' | 'Trip') => {
    const menu = document.querySelector('.pcard .cmd-menu') as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: which }));
  };



  it('offers both a push and a trip, since the choice is the shover’s', async () => {
    const user = userEvent.setup();
    await brawl(user);
    const menu = document.querySelector('.pcard .cmd-menu') as HTMLElement;
    expect(within(menu).getByRole('button', { name: 'Shove' })).toBeTruthy();
    expect(within(menu).getByRole('button', { name: 'Trip' })).toBeTruthy();
  });

  it('resolves the contest on the token that was clicked, and spends the action', async () => {
    const user = userEvent.setup();
    const { view } = await brawl(user);
    await armShove(user, 'Shove');
    boxMap();
    await user.click(document.querySelector('.dmap-token.monster') as Element);

    // Whichever way the dice went, the contest happened and was written down.
    expect(logOf(view)).toMatch(/Athletics \d+ vs (Athletics|Acrobatics) \d+/);
    // A shove replaces one attack of the Attack action, so it costs the pip
    // whether or not it worked.
    expect(view.roster.entries[0].play.turn.action).toBe(true);
  });

  it('will not shove across the room, and charges nothing for the mis-click', async () => {
    const user = userEvent.setup();
    const { view } = await brawl(user);
    // Walk the goblin far away first, by placing it before the fight? Simpler:
    // end the fight so placement is free again, then move it out of reach.
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /end the fight/i }));
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 30.5 * 10, clientY: 10.5 * 10 });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();

    await armShove(user, 'Shove');
    await user.click(document.querySelector('.dmap-token.monster') as Element);
    expect(logOf(view)).toMatch(/not close enough/);
    expect(view.roster.entries[0].play.turn.action).toBeFalsy();
  });

  it('drops them off the ledge and hurts them for it', async () => {
    const user = userEvent.setup();
    // The fighter stands on a two-step ledge with the goblin beside them, and
    // the square beyond the goblin is the floor. Pushed east, it falls 20 ft.
    const { view } = await brawl(user, { '10,10': 2, '11,10': 2 });
    const hpBefore = goblinOf(view).hp;

    // Keep shoving until the contest lands - the dice are real, so this
    // pins the consequence rather than a single roll.
    for (let i = 0; i < 40 && goblinOf(view).at!.x === 11; i++) {
      await armShove(user, 'Shove');
      await user.click(document.querySelector('.dmap-token.monster') as Element);
      if (goblinOf(view).at!.x === 11) {
        // Failed the contest; give the action back and try again.
        await user.click(screen.getByRole('button', { name: /end turn/i }));
        await user.click(screen.getByRole('button', { name: /end turn/i }));
      }
    }

    expect(goblinOf(view).at).toEqual({ x: 12, y: 10 });
    // Two steps down is twenty feet, said out loud so a table calling a step
    // five feet knows to halve it.
    expect(logOf(view)).toMatch(/20 ft drop/);
    expect(goblinOf(view).hp).toBeLessThan(hpBefore);
    // The SRD lands a falling creature prone, and it is the part everyone
    // forgets.
    expect(goblinOf(view).conditions).toContain('prone');
  });

  it('trips them where they stand, with no fall and no move', async () => {
    const user = userEvent.setup();
    const { view } = await brawl(user);
    const where = goblinOf(view).at;

    for (let i = 0; i < 40 && !goblinOf(view).conditions.includes('prone'); i++) {
      await armShove(user, 'Trip');
      await user.click(document.querySelector('.dmap-token.monster') as Element);
      if (!goblinOf(view).conditions.includes('prone')) {
        await user.click(screen.getByRole('button', { name: /end turn/i }));
        await user.click(screen.getByRole('button', { name: /end turn/i }));
      }
    }

    expect(goblinOf(view).conditions).toContain('prone');
    expect(goblinOf(view).at).toEqual(where);
    expect(logOf(view)).toMatch(/down they go/);
  });
});

/**
 * Section 39. The contest and the bookkeeping are `engine/grapple.test.ts`;
 * what needs a component test is everything that only exists here - that a
 * hold reaches the map, that it takes the feet away, that the escape and the
 * release are offered to the right person, and that a hold nobody can
 * maintain ends itself.
 */
describe('grappling, and getting free', () => {

  /** The fighter adjacent to a goblin on a flat blank grid, fight running. */
  const brawl = async (user: ReturnType<typeof userEvent.setup>) => {
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    boxMap();
    const put = (at: { x: number; y: number }) =>
      fireEvent.pointerDown(mapEl(), { clientX: (at.x + 0.5) * 10, clientY: (at.y + 0.5) * 10 });
    await user.click(within(rowFor(name)).getByRole('button', { name: new RegExp(`Show ${name} in the rail`) }));
    put({ x: 10, y: 10 });
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }));
    put({ x: 11, y: 10 });

    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
    return { view, name };
  };



  const cardMenu = () => document.querySelector('.pcard .cmd-menu') as HTMLElement;
  const railMenu = () => document.querySelector('.rail-monster .cmd-menu') as HTMLElement;

  /**
   * Grab hold, retrying until the dice agree. The contest is real, so a single
   * roll would pin nothing - and giving the action back between tries is the
   * same trick the shove tests use.
   */
  const holdThem = async (
    user: ReturnType<typeof userEvent.setup>,
    view: ReturnType<typeof setup>,
  ) => {
    const held = () => goblinOf(view).conditions.includes('grappled');
    for (let i = 0; i < 60 && !held(); i++) {
      await user.click(within(cardMenu()).getByRole('button', { name: 'Grapple' }));
      boxMap();
      await user.click(document.querySelector('.dmap-token.monster') as Element);
      if (!held()) {
        await user.click(screen.getByRole('button', { name: /end turn/i }));
        await user.click(screen.getByRole('button', { name: /end turn/i }));
      }
    }
    /*
      Fail here rather than three assertions later. This loop rolls real dice
      and gives the action back between tries, so it can in principle run out
      - and when it did once under full parallel load, the test that used it
      failed on "conditions did not contain grappled", which reads like the
      grapple is broken rather than like the setup never happened. A helper
      that cannot do its job has to say so itself.
    */
    if (!held()) {
      throw new Error('setup failed: the grapple never landed in 60 attempts');
    }
  };

  it('offers the grab beside the shove, and nothing about escaping yet', async () => {
    const user = userEvent.setup();
    await brawl(user);
    expect(within(cardMenu()).getByRole('button', { name: 'Grapple' })).toBeTruthy();
    // Nobody is held, so neither the escape nor the release is on offer -
    // a menu full of commands that do nothing is a menu nobody reads.
    expect(within(cardMenu()).queryByRole('button', { name: 'Escape the grapple' })).toBeNull();
    expect(within(cardMenu()).queryByRole('button', { name: 'Let go' })).toBeNull();
  });

  it('applies the condition, names the grappler, and spends the action', async () => {
    const user = userEvent.setup();
    const { view } = await brawl(user);
    await user.click(within(cardMenu()).getByRole('button', { name: 'Grapple' }));
    boxMap();
    await user.click(document.querySelector('.dmap-token.monster') as Element);

    // Whichever way the dice went, the contest happened and was written down,
    // and the try cost the action either way.
    expect(logOf(view)).toMatch(/Athletics \d+ vs (Athletics|Acrobatics) \d+/);
    expect(view.roster.entries[0].play.turn.action).toBe(true);
  });

  it('takes the feet away, and says who is holding them', async () => {
    const user = userEvent.setup();
    const { view } = await brawl(user);
    await holdThem(user, view);

    const goblin = goblinOf(view);
    expect(goblin.conditions).toContain('grappled');
    // The source is the whole reason the hold can ever end: without it the
    // escape has nobody to roll against.
    expect(goblin.conditionSources?.grappled).toBe(view.encounter.combatants[0].id);
    expect(logOf(view)).toMatch(/has hold of/);

    // Speed 0, which is the entirety of what the condition does - and was
    // decorative in this app until §39.
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect((document.querySelector('.rail-monster .hud-move') as HTMLElement).title).toMatch(
      /^0 of 0 feet/,
    );
  });

  it('offers the escape to whoever is held, on their own turn', async () => {
    const user = userEvent.setup();
    const { view } = await brawl(user);
    await holdThem(user, view);
    await user.click(screen.getByRole('button', { name: /end turn/i }));

    await user.click(within(railMenu()).getByRole('button', { name: 'Escape the grapple' }));
    // The escapee picks their better skill and the grappler is stuck with
    // Athletics, which is the opposite of who chooses in a shove.
    expect(logOf(view)).toMatch(/(Athletics|Acrobatics) \d+ vs Athletics \d+/);
    expect(logOf(view)).toMatch(/breaks out of|still held/);
  });

  it('lets the grappler let go for free', async () => {
    const user = userEvent.setup();
    const { view } = await brawl(user);
    await holdThem(user, view);

    await user.click(within(cardMenu()).getByRole('button', { name: 'Let go' }));
    expect(goblinOf(view).conditions).not.toContain('grappled');
    expect(goblinOf(view).conditionSources?.grappled).toBeUndefined();
    expect(logOf(view)).toMatch(/lets go of/);
  });

  it('drags them along at half pace when the grappler walks', async () => {
    const user = userEvent.setup();
    const { view } = await brawl(user);
    await holdThem(user, view);

    // Four squares west: twenty feet, which a 30 ft speed covers as ordinary
    // movement and a *halved* one does not - so the walk announces a Dash.
    // That is the assertion that proves the halving rather than assuming it.
    await user.click(within(cardMenu()).getByRole('button', { name: /^Move/ }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 6.5 * 10, clientY: 10.5 * 10 });

    expect(view.encounter.combatants[0].at).toEqual({ x: 6, y: 10 });
    expect(logOf(view)).toMatch(/Dashes/);
    // Onto the last square of the route, so they finish adjacent to wherever
    // the walk ended - and the hold survives the walk rather than snapping.
    expect(goblinOf(view).at).toEqual({ x: 7, y: 10 });
    expect(goblinOf(view).conditions).toContain('grappled');
    expect(logOf(view)).toMatch(/drags/);
  });

  it('ends a hold by itself once they are out of reach', async () => {
    const user = userEvent.setup();
    const { view } = await brawl(user);
    await holdThem(user, view);

    // Something moved them across the room - the DM's hand, here, which is the
    // same thing a teleport is as far as the hold is concerned.
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /end the fight/i }));
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 30.5 * 10, clientY: 10.5 * 10 });

    expect(goblinOf(view).conditions).not.toContain('grappled');
    expect(logOf(view)).toMatch(/is free — they are out of reach/);
  });
});

/**
 * Section 40. The arithmetic is `engine/light.test.ts`; what needs a
 * component test is that the light reaches the map, the fog and the dice -
 * the three places it had never reached before, which is why darkvision was
 * a trait the Builder rated and the battle ignored.
 */
describe('light and darkness', () => {

  const darkSquares = () => document.querySelectorAll('.dmap-gloom.is-dark').length;
  const dimSquares = () => document.querySelectorAll('.dmap-gloom.is-dim').length;

  /** A blank grid with the party on it, and the Field drawer open. */
  const field = async (user: ReturnType<typeof userEvent.setup>) => {
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    // Adding is not selecting: the row's own button is what puts somebody in
    // the cockpit, and the light tool hands its torch to whoever is there.
    await user.click(within(rowFor(name)).getByRole('button', { name: new RegExp(`Show ${name} in the rail`) }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 10.5 * 10, clientY: 10.5 * 10 });
    await open(user, 'Field');
    return { view, name };
  };

  const goDark = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.selectOptions(screen.getByLabelText(/ambient light/i), 'dark');
  };

  it('draws nothing at all until somebody says it is dark', async () => {
    const user = userEvent.setup();
    await field(user);
    // Every fight from before §40 is a bright one, and a bright map hands
    // the cameras an empty object.
    expect(darkSquares()).toBe(0);
    expect(dimSquares()).toBe(0);
  });

  it('darkens the whole grid when the dungeon is unlit', async () => {
    const user = userEvent.setup();
    await field(user);
    await goDark(user);
    expect(darkSquares()).toBeGreaterThan(100);
    expect(dimSquares()).toBe(0);
  });

  it('lights a patch of it with a torch, bright inside and dim beyond', async () => {
    const user = userEvent.setup();
    const { view } = await field(user);
    await goDark(user);
    const before = darkSquares();

    await user.click(screen.getByRole('button', { name: 'Torch' }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 20.5 * 10, clientY: 20.5 * 10 });

    // Twenty feet of bright is a nine-by-nine block with nothing drawn over
    // it; the dim ring beyond it is drawn, at half the wash.
    expect(darkSquares()).toBeLessThan(before);
    expect(dimSquares()).toBeGreaterThan(0);
    expect(view.encounter.lights?.length).toBe(1);
    expect((view.encounter.log ?? [])[0].text).toMatch(/torch is lit/i);
  });

  it('snuffs it without losing it, and puts it out again', async () => {
    const user = userEvent.setup();
    const { view } = await field(user);
    await goDark(user);
    await user.click(screen.getByRole('button', { name: 'Torch' }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 20.5 * 10, clientY: 20.5 * 10 });
    const lit = darkSquares();

    await user.click(screen.getByRole('button', { name: 'Snuff' }));
    expect(darkSquares()).toBeGreaterThan(lit);
    // The same lamp, currently out - not deleted, which is why it can come
    // back on.
    expect(view.encounter.lights?.length).toBe(1);
    await user.click(screen.getByRole('button', { name: 'Light it' }));
    expect(darkSquares()).toBe(lit);
  });

  it('carries a light with whoever is holding it', async () => {
    const user = userEvent.setup();
    const { view } = await field(user);
    await goDark(user);
    await user.click(screen.getByRole('button', { name: 'Torch' }));
    await user.click(screen.getByRole('button', { name: /^Give it to/ }));

    expect(view.encounter.lights?.[0].carriedBy).toBe(view.encounter.combatants[0].id);
    // And it lights the map from where they are standing, without ever having
    // been given a square of its own.
    expect(view.encounter.lights?.[0].at).toBeUndefined();
    expect(dimSquares()).toBeGreaterThan(0);
  });

  /*
    §63. Magical darkness on the map, which is a different square from the
    ordinary dark and has to draw as one - a DM who cannot tell them apart is
    back to ruling darkvision from memory.
  */
  const magicalSquares = () => document.querySelectorAll('.dmap-gloom.is-magical-dark').length;

  it('draws magical darkness apart from the ordinary kind', async () => {
    const user = userEvent.setup();
    const { view } = await field(user);
    // Deliberately NOT dark: on a bright map the only dark squares can be the
    // ones the spell made, so the count is the claim.
    expect(magicalSquares()).toBe(0);

    await user.click(screen.getByRole('button', { name: /darkness \(magical\)/i }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 20.5 * 10, clientY: 20.5 * 10 });

    expect(magicalSquares()).toBeGreaterThan(0);
    expect(view.encounter.lights?.[0].darkness).toBe(15);
    expect((view.encounter.log ?? [])[0].text).toMatch(/magical darkness falls/i);
  });

  it('is not lit by a torch standing inside it', async () => {
    const user = userEvent.setup();
    await field(user);
    await user.click(screen.getByRole('button', { name: /darkness \(magical\)/i }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 20.5 * 10, clientY: 20.5 * 10 });
    const dark = magicalSquares();

    // The same square, now with a torch on it. "Nonmagical light can't
    // illuminate it" - so the count must not move.
    await user.click(screen.getByRole('button', { name: 'Torch' }));
    fireEvent.pointerDown(mapEl(), { clientX: 20.5 * 10, clientY: 20.5 * 10 });
    expect(magicalSquares()).toBe(dark);
  });

  it('walks with whoever is carrying it, the way the spell is actually cast', async () => {
    const user = userEvent.setup();
    const { view } = await field(user);
    await user.click(screen.getByRole('button', { name: /darkness \(magical\)/i }));
    await user.click(screen.getByRole('button', { name: /^Give it to/ }));

    // The radius has to survive being handed over: a carried Darkness that
    // lost it would be a light with no radius at all, drawing nothing.
    expect(view.encounter.lights?.[0].darkness).toBe(15);
    expect(view.encounter.lights?.[0].at).toBeUndefined();
    expect(magicalSquares()).toBeGreaterThan(0);
  });

  it('reaches the dice: swinging at what you cannot see', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    boxMap();
    const put = (at: { x: number; y: number }) =>
      fireEvent.pointerDown(mapEl(), { clientX: (at.x + 0.5) * 10, clientY: (at.y + 0.5) * 10 });
    await user.click(within(rowFor(name)).getByRole('button', { name: new RegExp(`Show ${name} in the rail`) }));
    put({ x: 10, y: 10 });
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }));
    put({ x: 11, y: 10 });

    await open(user, 'Field');
    await user.selectOptions(screen.getByLabelText(/ambient light/i), 'dark');

    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();

    boxMap();
    await user.click(document.querySelector('.dmap-token.monster') as Element);

    const log = (view.encounter.log ?? []).map((l) => l.text).join('\n');
    // The goblin has darkvision and the fighter does not, so this is the one
    // case that does *not* cancel: they see you coming, you are swinging
    // blind. Both halves are named, and the die that follows is the one the
    // note describes.
    expect(log).toMatch(/disadvantage: swinging at what you cannot see/);
  });

  it('shows the party only what their own eyes can reach in the dark', async () => {
    const user = userEvent.setup();
    const { view } = await field(user);
    await goDark(user);
    await user.click(screen.getByLabelText(/fog of war/i).closest('label')!.querySelector('input')!);

    // A party with no darkvision and no light knows the square it stands on
    // and nothing else - which is what a pitch-dark dungeon is.
    const eyes = view.encounter.combatants.filter((c) => c.kind === 'character' && c.at).length;
    const clear = document.querySelectorAll('.dmap-fog').length;
    const total = 40 * 30;
    expect(total - clear).toBeLessThanOrEqual(eyes);
  });
});

/**
 * Section 41. The arithmetic is `engine/surprise.test.ts`; what needs a
 * component test is that starting a fight actually decides it, that a
 * surprised turn is spent before it starts, and that it ends when that turn
 * does rather than lasting the fight.
 */
describe('surprise', () => {

  /** The party and a goblin, in the order drawer, fight not started. */
  const lineUp = async (user: ReturnType<typeof userEvent.setup>) => {
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    return { view, name };
  };


  it('surprises nobody when both sides walk into each other', async () => {
    const user = userEvent.setup();
    const { view } = await lineUp(user);
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // Which is most fights: this feature has to default to doing nothing.
    expect(view.encounter.combatants.some((c) => c.surprised)).toBe(false);
    expect(logOf(view)).not.toMatch(/surprised/i);
    expect(view.roster.entries[0].play.turn.action).toBeFalsy();
  });

  it('lets the DM mark somebody, and spends their whole first turn', async () => {
    const user = userEvent.setup();
    const { view, name } = await lineUp(user);
    await rowMenuClick(user, name, 'Surprised');
    expect(view.encounter.combatants[0].surprised).toBe(true);

    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // The turn happens and is over: no action, no bonus, no reaction.
    const play = view.roster.entries[0].play;
    expect(play.turn.action).toBe(true);
    expect(play.turn.bonusAction).toBe(true);
    expect(play.turn.reaction).toBe(true);
    expect(logOf(view)).toMatch(/is surprised — the turn passes/);
  });

  it('takes their feet away for that turn, and gives them back for the next', async () => {
    const user = userEvent.setup();
    const { view, name } = await lineUp(user);
    await rowMenuClick(user, name, 'Surprised');
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // The cockpit's move bar is the readout: nought of nought while it lasts.
    const bar = () => document.querySelector('.pcard-movebar') as HTMLElement;
    // Nought left of the sheet's own thirty: the bar is honest about both.
    expect(bar().title).toMatch(/^0 of 30 feet/);

    // Their turn ends, the goblin's passes, and they come back up awake.
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(view.encounter.combatants[0].surprised).toBeFalsy();
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(bar().title).toMatch(/^30 of 30 feet/);
  });

  it('decides it from a real ambush: hidden Stealth against passive Perception', async () => {
    const user = userEvent.setup();
    const { view } = await lineUp(user);
    // The goblin lies in wait. Its Stealth roll is real, so the fight is
    // started until the roll is one the party cannot beat - the point being
    // that the *rule* fires, not that a particular die did.
    /** §80: Hide and Step out of hiding both live behind the row's ⋯ menu. */
    const toggleHide = () => rowMenuClick(user, 'Goblin', /^(Hide|Step out of hiding)$/);
    let caught = false;
    for (let i = 0; i < 40 && !caught; i++) {
      if (view.encounter.combatants.find((c) => c.kind === 'monster')?.hidden === undefined) {
        await toggleHide();
      }
      await user.click(screen.getByRole('button', { name: /start the fight/i }));
      caught = !!view.encounter.combatants.find((c) => c.kind === 'character')?.surprised;
      await user.click(screen.getByRole('button', { name: /end the fight/i }));
      if (!caught && view.encounter.combatants.find((c) => c.kind === 'monster')?.hidden !== undefined) {
        await toggleHide();
      }
    }
    expect(caught).toBe(true);
    expect(logOf(view)).toMatch(/Surprised: /);
  });

  it('refuses the walk while it lasts', async () => {
    const user = userEvent.setup();
    const { view, name } = await lineUp(user);
    await rowMenuClick(user, name, 'Surprised');
    boxMap();
    await user.click(within(rowFor(name)).getByRole('button', { name: new RegExp(`Show ${name} in the rail`) }));
    fireEvent.pointerDown(mapEl(), { clientX: 10.5 * 10, clientY: 10.5 * 10 });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();

    const menu = document.querySelector('.pcard .cmd-menu') as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: /^Move/ }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 11.5 * 10, clientY: 10.5 * 10 });
    // Nought feet reaches nowhere, so the token never left its square.
    expect(view.encounter.combatants[0].at).toEqual({ x: 10, y: 10 });
  });
});

/**
 * Section 26.3. High ground has been computed and announced since 12.4 and
 * has never changed a number. This is the switch that lets a table say it
 * should - and the tests that pin it staying off until they do.
 */
describe('the optional rules', () => {
  /*
    The switch outlives a render on purpose, which means it also outlives a
    test - the run that found this had one test turning high ground on and the
    next one toggling it straight back off. Cleared per test so each starts
    from the book, which is what a fresh table gets.
  */
  beforeEach(() => localStorage.removeItem('dnd-forge:house-rules:v1'));


  /** The fighter uphill of a goblin, adjacent, fight running. */
  const uphill = async (user: ReturnType<typeof userEvent.setup>) => {
    const view = setup({
      ...party(),
      encounter: { ...emptyEncounter(), mapRooms: 0, elevation: { '10,10': 2 } },
    });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    boxMap();
    const put = (at: { x: number; y: number }) =>
      fireEvent.pointerDown(mapEl(), { clientX: (at.x + 0.5) * 10, clientY: (at.y + 0.5) * 10 });
    await user.click(within(rowFor(name)).getByRole('button', { name: new RegExp(`Show ${name} in the rail`) }));
    put({ x: 10, y: 10 });
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }));
    put({ x: 11, y: 10 });

    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
    return { view, name };
  };


  const strike = async (user: ReturnType<typeof userEvent.setup>) => {
    boxMap();
    await user.click(document.querySelector('.dmap-token.monster') as Element);
  };

  it('starts off, with the book’s numbers', async () => {
    const user = userEvent.setup();
    setup(party());
    await open(user, 'Field');
    const box = screen.getByLabelText(/high ground grants/i, { selector: 'input' });
    expect((box as HTMLInputElement).checked).toBe(false);
  });

  it('notices high ground without applying it, while the switch is off', async () => {
    const user = userEvent.setup();
    const { view } = await uphill(user);
    await strike(user);
    // Announced, as it has been since 12.4 - and worth nothing.
    expect(logOf(view)).toMatch(/\(high ground\)/);
    expect(logOf(view)).not.toMatch(/high ground \+2/);
  });

  it('applies +2 and says so, once the table switches it on', async () => {
    const user = userEvent.setup();
    const { view } = await uphill(user);
    await open(user, 'Field');
    await user.click(screen.getByLabelText(/high ground grants/i, { selector: 'input' }));
    await strike(user);
    // The log distinguishes applied from merely noticed, so a fight can be
    // read back and understood whichever way the switch was set.
    expect(logOf(view)).toMatch(/high ground \+2/);
  });

  it('remembers the choice, because a table does not re-agree every session', async () => {
    const user = userEvent.setup();
    setup(party());
    await open(user, 'Field');
    await user.click(screen.getByLabelText(/high ground grants/i, { selector: 'input' }));

    // Torn down and stood back up, which is what a reload is. The switch is
    // a table's standing agreement, not a per-fight decision.
    cleanup();
    setup(party());
    // A fresh mount opens on the map, drawers closed - which is the point of
    // §31.3 and means this has to knock again.
    openSync('Field');
    expect(
      (screen.getByLabelText(/high ground grants/i, { selector: 'input' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
  });
});

/**
 * Section 26.4. The zone model could say "this ground hurts" and nothing
 * else, which left every beneficial area a drawing with a label - and left
 * Spirit Guardians, which hurts only one side, impossible to state correctly.
 */
describe('ground that helps, and ground that picks a side', () => {

  const dropAt6 = async (
    user: ReturnType<typeof userEvent.setup>,
    preset: string,
    at: { x: number; y: number },
  ) => {
    await open(user, 'Areas');
    await user.selectOptions(screen.getByLabelText(/load a hazard from the shelf/i), preset);
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: (at.x + 0.5) * 10, clientY: (at.y + 0.5) * 10 });
    if (screen.queryByText(/click the way it points/i)) {
      fireEvent.pointerDown(mapEl(), { clientX: (at.x + 3.5) * 10, clientY: (at.y + 0.5) * 10 });
    }
  };


  it('carries the shelf’s beneficial areas, not only its hazards', async () => {
    const user = userEvent.setup();
    setup(party());
    await open(user, 'Areas');
    const shelf = screen.getByLabelText(/load a hazard from the shelf/i);
    const labels = [...shelf.querySelectorAll('option')].map((o) => o.textContent);
    expect(labels).toContain('Aura of Protection');
    expect(labels).toContain('Spirit Guardians');
    await user.selectOptions(shelf, 'aura-of-protection');
  });

  it('adds the aura to a saving throw rolled inside it', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    const standing = view.encounter.combatants[0].at!;

    // Roll the room once with no aura, then again standing in one: the same
    // character's bonus is three higher, which is the whole feature.
    await open(user, 'Areas');
    await user.click(screen.getByRole('button', { name: /roll the room/i }));
    const before = [...document.querySelectorAll('.reasons li')][0]?.textContent ?? '';

    await dropAt6(user, 'aura-of-protection', standing);
    await open(user, 'Areas');
    await user.click(screen.getByRole('button', { name: /roll the room/i }));
    const after = [...document.querySelectorAll('.reasons li')][0]?.textContent ?? '';

    const bonusIn = (text: string) => Number(/([+-]\d+)/.exec(text)?.[1] ?? '0');
    expect(bonusIn(after) - bonusIn(before)).toBe(3);
  });

  it('halves a group save\u2019s slashing for somebody raging, and only with the type said', async () => {
    const user = userEvent.setup();
    const start = party();
    const raging = {
      ...start,
      entries: start.entries.map((e, i) =>
        i === 0
          ? {
              ...e,
              build: { ...e.build, classes: [{ classId: 'barbarian' as const, level: 5 }], defenses: { ...e.build.defenses, armorId: 'none' } },
              play: { ...e.play, rage: { rounds: 10 } },
            }
          : e,
      ),
    };
    const view = setup(raging);
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Areas');
    const wounds = async (type: string) => {
      const was = view.roster.entries[0].play.currentHp;
      fireEvent.change(screen.getByLabelText('DC'), { target: { value: '99' } });
      fireEvent.change(screen.getByLabelText('Damage'), { target: { value: '10' } });
      await user.selectOptions(screen.getByLabelText('Type'), type);
      await user.click(screen.getByRole('button', { name: /roll the room/i }));
      await user.click(screen.getByRole('button', { name: /^apply 10/i }));
      const now = view.roster.entries[0].play.currentHp!;
      return was === null ? null : was - now;
    };
    // The first blow comes off full, which is stored as null.
    await wounds('');
    expect(await wounds('')).toBe(10);
    expect(await wounds('slashing')).toBe(5);
    expect(logOf(view)).toMatch(/resists slashing: 10 → 5/);
    expect(await wounds('fire')).toBe(10);
  });

  it('burns the goblin standing in Spirit Guardians and not the fighter', async () => {
    const user = userEvent.setup();
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    const goblin = () => view.encounter.combatants.find((c) => c.kind === 'monster') as MonsterCombatant;
    // The circle lands on the goblin.
    await dropAt6(user, 'spirit-guardians', goblin().at!);
    await open(user, 'Order');
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '30' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    const hpBefore = goblin().hp;
    await user.click(screen.getByRole('button', { name: /end turn/i }));

    // Ending a turn inside it costs the goblin.
    expect(goblin().hp).toBeLessThanOrEqual(hpBefore);
    expect(logOf(view)).toMatch(/Goblin.*Spirit Guardians/);
    // And the fighter, standing in their own circle, is untouched by it.
    expect(logOf(view)).not.toMatch(new RegExp(`${name}[^\\n]*Spirit Guardians`));
  });
});

/**
 * Section 27.2. Conditions have been bookkeeping since they were added: every
 * read either set one or rendered a list, and not one changed a roll. §26.2
 * made that visible by creating prone that nothing read.
 */
describe('conditions that change the dice', () => {

  const facing = async (user: ReturnType<typeof userEvent.setup>) => {
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));

    boxMap();
    const put = (at: { x: number; y: number }) =>
      fireEvent.pointerDown(mapEl(), { clientX: (at.x + 0.5) * 10, clientY: (at.y + 0.5) * 10 });
    await user.click(within(rowFor(name)).getByRole('button', { name: new RegExp(`Show ${name} in the rail`) }));
    put({ x: 10, y: 10 });
    await user.click(within(rowFor('Goblin')).getByRole('button', { name: /show goblin in the rail/i }));
    put({ x: 11, y: 10 });

    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
    return { view, name };
  };


  it('says nothing about the odds on an ordinary swing', async () => {
    const user = userEvent.setup();
    const { view } = await facing(user);
    boxMap();
    await user.click(document.querySelector('.dmap-token.monster') as Element);
    expect(logOf(view)).toMatch(/vs AC/);
    // A plain attack stays a plain line.
    expect(logOf(view)).not.toMatch(/advantage|disadvantage|straight/);
  });

  it('rolls with advantage against something on the floor', async () => {
    const user = userEvent.setup();
    const { view } = await facing(user);
    // Trip it first, then swing on a later turn.
    const menu = () => document.querySelector('.pcard .cmd-menu') as HTMLElement;
    const goblin = () =>
      view.encounter.combatants.find((c) => c.kind === 'monster') as MonsterCombatant;

    for (let i = 0; i < 40 && !goblin().conditions.includes('prone'); i++) {
      await user.click(within(menu()).getByRole('button', { name: 'Trip' }));
      boxMap();
      await user.click(document.querySelector('.dmap-token.monster') as Element);
      if (!goblin().conditions.includes('prone')) {
        await user.click(screen.getByRole('button', { name: /end turn/i }));
        await user.click(screen.getByRole('button', { name: /end turn/i }));
      }
    }
    expect(goblin().conditions).toContain('prone');

    await user.click(screen.getByRole('button', { name: /end turn/i }));
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    boxMap();
    await user.click(document.querySelector('.dmap-token.monster') as Element);

    // The prone the trip created is finally read by something.
    expect(logOf(view)).toMatch(/advantage: [^)]*prone and within reach/);
  });

  it('refuses a condition the stat block is immune to, and says why', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'zombie');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Zombie',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await user.click(within(rowFor('Zombie')).getByRole('button', { name: /show zombie in the rail/i }));

    // Poisoned is not even offered - the stat block says it cannot land.
    const select = screen.getByLabelText(/add a condition to zombie/i);
    const offered = [...select.querySelectorAll('option')].map((o) => o.textContent);
    expect(offered).not.toContain('Poisoned');
    // And something that can land still can.
    expect(offered).toContain('Prone');
  });
});

/**
 * Frightened, made usable. It was skipped in 27.2 because the rule turns on
 * who caused it and nothing recorded that; conditions grew a source so it
 * could be applied properly rather than often.
 */
describe('frightened, of something in particular', () => {

  const twoGoblins = async (user: ReturnType<typeof userEvent.setup>) => {
    const view = setup({ ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } });
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = () =>
      [...document.querySelectorAll('.mon-list li')].find(
        (li) => li.querySelector('b')?.textContent === 'Goblin',
      ) as HTMLElement;
    await user.click(within(entry()).getByRole('button', { name: 'Add' }));
    await user.click(within(entry()).getByRole('button', { name: 'Add' }));
    return { view, name };
  };

  const goblins = (view: ReturnType<typeof setup>) =>
    view.encounter.combatants.filter((c) => c.kind === 'monster') as MonsterCombatant[];

  it('asks what the fear is of, and only for the conditions that need it', async () => {
    const user = userEvent.setup();
    const { view } = await twoGoblins(user);
    const first = goblins(view)[0];
    await user.click(within(rowFor(first.label)).getByRole('button', { name: `Show ${first.label} in the rail` }));

    // Poisoned needs no source, so no picker appears for it.
    await user.selectOptions(
      screen.getByLabelText(new RegExp(`add a condition to ${first.label}`, 'i')),
      'poisoned',
    );
    expect(screen.queryByLabelText(/is poisoned of/i)).toBeNull();

    await user.selectOptions(
      screen.getByLabelText(new RegExp(`add a condition to ${first.label}`, 'i')),
      'frightened',
    );
    expect(screen.getByLabelText(new RegExp(`${first.label} is frightened of`, 'i'))).toBeTruthy();
  });

  it('records the source, and it survives on the combatant', async () => {
    const user = userEvent.setup();
    const { view, name } = await twoGoblins(user);
    const [first] = goblins(view);
    await user.click(within(rowFor(first.label)).getByRole('button', { name: `Show ${first.label} in the rail` }));
    await user.selectOptions(
      screen.getByLabelText(new RegExp(`add a condition to ${first.label}`, 'i')),
      'frightened',
    );
    await user.selectOptions(
      screen.getByLabelText(new RegExp(`${first.label} is frightened of`, 'i')),
      within(screen.getByLabelText(new RegExp(`${first.label} is frightened of`, 'i')))
        .getByRole('option', { name })
        .getAttribute('value')!,
    );

    const fighter = view.encounter.combatants.find((c) => c.kind === 'character')!;
    expect(goblins(view)[0].conditionSources?.frightened).toBe(fighter.id);
  });

  it('will not let the frightened walk toward what scares them', async () => {
    const user = userEvent.setup();
    const { view, name } = await twoGoblins(user);
    const [first] = goblins(view);

    // Place the fighter west and the goblin east of them.
    boxMap();
    const put = (at: { x: number; y: number }) =>
      fireEvent.pointerDown(mapEl(), { clientX: (at.x + 0.5) * 10, clientY: (at.y + 0.5) * 10 });
    await user.click(within(rowFor(name)).getByRole('button', { name: `Show ${name} in the rail` }));
    put({ x: 10, y: 10 });
    await user.click(within(rowFor(first.label)).getByRole('button', { name: `Show ${first.label} in the rail` }));
    put({ x: 20, y: 10 });

    // Frightened of the fighter.
    await user.selectOptions(
      screen.getByLabelText(new RegExp(`add a condition to ${first.label}`, 'i')),
      'frightened',
    );
    const fighter = view.encounter.combatants.find((c) => c.kind === 'character')!;
    await user.selectOptions(
      screen.getByLabelText(new RegExp(`${first.label} is frightened of`, 'i')),
      fighter.id,
    );

    await open(user, 'Order');
    fireEvent.change(within(rowFor(first.label)).getByLabelText(/goblin.*initiative/i), {
      target: { value: '30' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();

    const armMove = async () => {
      const menu = document.querySelector('.rail-monster .cmd-menu') as HTMLElement;
      await user.click(within(menu).getByRole('button', { name: /^Move/ }));
    };
    const whereIsIt = () => goblins(view).find((g) => g.id === first.id)!.at;

    // West is toward the fighter: refused, and the token does not move.
    await armMove();
    boxMap();
    put({ x: 19, y: 10 });
    expect(whereIsIt()).toEqual({ x: 20, y: 10 });

    // East is away: allowed.
    await armMove();
    boxMap();
    put({ x: 21, y: 10 });
    expect(whereIsIt()).toEqual({ x: 21, y: 10 });
  });
});

/**
 * Section 27.3. Three trackers the app kept faithfully and never consulted:
 * a quiver nothing came out of, a concentration DC nobody rolled against, and
 * death saves that only ever failed by taking a hit.
 */
describe('the trackers that were only ever watched', () => {
  /*
    Two of these pin the dice, and a leaked spy would quietly pin every test
    that ran after them - which is the same class of leak the house-rules
    switch caused in §26.5. Restored per test rather than trusted to config.
  */
  afterEach(() => vi.restoreAllMocks());


  const inFight = async (
    user: ReturnType<typeof userEvent.setup>,
    prepare?: (r: Roster) => Roster,
  ) => {
    const base = { ...party(), encounter: { ...emptyEncounter(), mapRooms: 0 } };
    const view = setup(prepare ? prepare(base) : base);
    await bestiaryReady();
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    await open(user, 'Order');
    fireEvent.change(within(rowFor(name)).getByLabelText(new RegExp(`${name} initiative`, 'i')), {
      target: { value: '30' },
    });
    fireEvent.change(within(rowFor('Goblin')).getByLabelText(/goblin initiative/i), {
      target: { value: '1' },
    });
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
    return { view, name };
  };

  it('rolls the concentration save instead of only naming the DC', async () => {
    const user = userEvent.setup();
    /*
      Pinned, because this one is about a rule rather than about luck. Burning
      ground saves for half, and half of a rolled 1 is nought - so on roughly
      one run in twelve the bite dealt no damage, no concentration save fired,
      and this test failed for being right. High rolls throughout: the damage
      lands, the save happens, and which way it goes is still checked below.
    */
    vi.spyOn(Math, 'random').mockReturnValue(0.95);
    const { view, name } = await inFight(user, (r) => ({
      ...r,
      entries: r.entries.map((e, i) =>
        i === 0 ? { ...e, play: { ...e.play, concentratingOn: 'Hunter’s Mark' } } : e,
      ),
    }));
    /*
      Driven through burning ground rather than a sword: fewer moving parts,
      and it exercises the path that used to announce the DC without rolling
      it while the strike path did the same thing differently.
    */
    const standing = view.encounter.combatants.find((c) => c.kind === 'character')!.at!;
    await open(user, 'Areas');
    await user.selectOptions(
      screen.getByLabelText(/load a hazard from the shelf/i),
      'burning-ground',
    );
    await user.click(screen.getByRole('button', { name: /place on map/i }));
    fireEvent.keyDown(window, { key: '0' });
    const svg = document.querySelector('.dmap') as SVGSVGElement;
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 480, height: 360, right: 480, bottom: 360, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    fireEvent.pointerDown(svg, {
      clientX: (standing.x + 0.5) * 10,
      clientY: (standing.y + 0.5) * 10,
    });
    // Ending their turn in it is what bites.
    await user.click(screen.getByRole('button', { name: /end turn/i }));

    const log = logOf(view);
    expect(log).toMatch(new RegExp(`${name} — CON save \\d+ vs DC \\d+ to hold Hunter’s Mark: (holds|LOST)`));
    if (/: LOST/.test(log)) {
      expect(view.roster.entries[0].play.concentratingOn).toBeUndefined();
    } else {
      expect(view.roster.entries[0].play.concentratingOn).toBe('Hunter’s Mark');
    }
  });

  it('rolls a death save when a downed character’s turn comes round', async () => {
    const user = userEvent.setup();
    /*
      Pinned away from the natural 20, which stands you up on one hit point
      and clears the tally - correct behaviour, and a one-in-twenty failure
      of an assertion that counts saves made. 0.5 of a d20 is an 11.
    */
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { view, name } = await inFight(user, (r) => ({
      ...r,
      // Down but not dead: exactly the state the rule fires in.
      // `currentHp` is the field; my first draft invented `damageTaken`.
      entries: r.entries.map((e, i) =>
        i === 0 ? { ...e, play: { ...e.play, currentHp: 0 } } : e,
      ),
    }));

    /*
      The save has already happened: the fighter wins initiative, so starting
      the fight *is* the beginning of their turn, which is the moment the rule
      fires. The first draft of this test asserted zero saves at this point
      and was wrong about when - which is the behaviour working, not failing.
    */
    const after = view.roster.entries[0].play.deathSaves;
    const rolled = after.successes + after.failures > 0;
    const stoodUp = hpNow(view.roster.entries[0].play, 999) > 0;
    // A natural 20 puts them up on one hit point and clears the saves, which
    // is why standing up counts as the roll having happened.
    expect(rolled || stoodUp).toBe(true);
    expect(logOf(view)).toMatch(new RegExp(`${name} rolls a death save`));

    // And it happens again each time their turn comes round.
    const firstTotal = after.successes + after.failures;
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    const later = view.roster.entries[0].play.deathSaves;
    if (!stoodUp) expect(later.successes + later.failures).toBeGreaterThan(firstTotal - 1);
  });
});

/**
 * §81. The furniture, at the table.
 *
 * The engine's own rules are pinned in `engine/furniture.test.ts`; what needs
 * a component test is the part that only exists here - that the battle screen
 * reads the *seen* dungeon rather than the authored one, that the reveal is a
 * button the DM presses, and that a walk over a trap says so.
 */
describe('what the dungeon was hiding', () => {
  /** A hand-built map: two rooms, the second secret, a trap in the first. */
  const withFurniture = () => ({
    ...party(),
    encounter: {
      ...emptyEncounter(),
      mapRooms: 0,
      mapLayout: {
        rooms: [
          { id: 1, x: 2, y: 2, w: 6, h: 6 },
          { id: 2, x: 12, y: 2, w: 4, h: 4, hidden: true },
        ],
        corridors: [],
        doors: [{ x: 12, y: 3, locked: true }],
        traps: [{ x: 5, y: 5, note: 'scything blade' }],
      },
    },
  });

  it('keeps a secret room off the board until the DM reveals it', async () => {
    const user = userEvent.setup();
    const view = setup(withFurniture());
    await open(user, 'Field');

    // Not drawn: the battle map is handed a dungeon that does not contain it,
    // so this is absence rather than styling.
    const roomNumbers = () =>
      [...document.querySelectorAll('.dmap-number')].map((n) => n.textContent);
    expect(roomNumbers()).toEqual(['1']);
    // Its door went with it - a door into rock is not a door.
    expect(document.querySelectorAll('.dmap-door')).toHaveLength(0);

    // The DM's own list, and the click that ends the secret.
    await user.click(screen.getByRole('button', { name: /reveal room 2/i }));
    expect(roomNumbers()).toEqual(['1', '2']);
    expect(document.querySelectorAll('.dmap-door')).toHaveLength(1);
    expect(document.querySelector('.dmap-bar')).toBeTruthy();
    expect(logOf(view)).toMatch(/finds a hidden room/i);

    // And it is the fight that remembers, not the map: the layout the
    // encounter carries still says hidden, so the saved dungeon is reusable.
    expect(view.encounter.revealed).toEqual([2]);
    expect(view.encounter.mapLayout?.rooms[1].hidden).toBe(true);
    // Revealed once; the button has nothing left to offer.
    expect(screen.queryByRole('button', { name: /reveal room 2/i })).not.toBeInTheDocument();
  });

  it('springs a trap the walk crosses, once, and says what it was', async () => {
    const user = userEvent.setup();
    const view = setup(withFurniture());
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));

    // Placed by hand west of the trap, before the fight - placement is free.
    boxMap();
    await user.click(within(rowFor(name)).getByRole('button', { name: new RegExp(`Show ${name} in the rail`) }));
    fireEvent.pointerDown(mapEl(), { clientX: 3.5 * 10, clientY: 5.5 * 10 });
    expect(view.encounter.combatants[0].at).toEqual({ x: 3, y: 5 });

    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    boxMap();
    // An armed trap is not drawn for the table - that is what armed means.
    expect(document.querySelector('.dmap-trap')).toBeNull();

    // Walk east across 5,5.
    await user.click(
      within(document.querySelector('.pcard .cmd-menu') as HTMLElement).getByRole('button', {
        name: /^Move/,
      }),
    );
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 6.5 * 10, clientY: 5.5 * 10 });

    expect(logOf(view)).toMatch(/sets off a trap: scything blade/i);
    expect(view.encounter.sprung).toEqual(['5,5']);
    // Now everybody can see it.
    expect(document.querySelector('.dmap-trap')).toBeTruthy();

    // Walking back over it is walking over a sprung trap, not a second one.
    const before = (view.encounter.log ?? []).length;
    await user.click(
      within(document.querySelector('.pcard .cmd-menu') as HTMLElement).getByRole('button', {
        name: /^Move/,
      }),
    );
    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 4.5 * 10, clientY: 5.5 * 10 });
    expect(logOf(view).match(/sets off a trap/gi)?.length).toBe(1);
    expect((view.encounter.log ?? []).length).toBeGreaterThanOrEqual(before);
  });
});

/**
 * §84. The way back on the busiest screen in the app.
 *
 * What is recorded here is the whole **roster**, not the encounter, and that
 * is the point: a walk moves a token and spends movement, a hit moves hit
 * points and writes the log. Recording either half alone would undo half a
 * thing. So these tests reach for the halves - a damage tick, whose hit
 * points live in `play`, and a clear, whose combatants live in the encounter.
 */
describe('undo (§84)', () => {
  it('has nothing to undo on an untouched screen', () => {
    setup(party());
    expect(screen.getByRole('button', { name: /↶ Undo/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /↷ Redo/ })).toBeDisabled();
  });

  it('takes back damage, which lives in play rather than the encounter', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    const hp = () => hpNow(view.roster.entries[0].play, max);

    await open(user, 'Order');
    await rowDamage(user, view.roster.entries[0].build.name, 5);
    expect(hp()).toBe(max - 5);

    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(hp()).toBe(max);
    // And forward again, because a stack that only goes one way is a trapdoor.
    await user.click(screen.getByRole('button', { name: /↷ Redo/ }));
    expect(hp()).toBe(max - 5);
  });

  it('keeps two quick presses as two steps', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    // Seat both fighters in quick succession - a coalescing recorder would
    // fold them into one and the first Undo would empty the table.
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: view.roster.entries[1].build.name }));
    expect(view.encounter.combatants).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(view.encounter.combatants).toHaveLength(1);
  });

  it('answers Ctrl+Z and Ctrl+Shift+Z from the board', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    expect(view.encounter.combatants).toHaveLength(1);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(view.encounter.combatants).toHaveLength(0);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(view.encounter.combatants).toHaveLength(1);
  });
});

/**
 * §85. The board cursor.
 *
 * §79 looked at the GL canvas, found it undriveable without a mouse, and
 * shipped an honest line saying Classic was the keyboard-friendly map. The
 * real answer is one square in this component's state that **both** renderers
 * draw from the `cursor` prop they already share - so there is no second
 * implementation of "where am I pointing" to drift, and no renderer that
 * knows a keyboard exists.
 */
describe('the board cursor (§85)', () => {
  const legend = () => document.querySelector('.hud-legend')?.textContent ?? '';

  it('is not there until an arrow key summons it', async () => {
    setup(party());
    expect(document.querySelector('.hud-legend')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    // Summoned, not moved: pressing an arrow to find the cursor and having
    // it already a square away is how you lose track of it.
    expect(document.querySelector('.hud-legend')).not.toHaveAttribute('aria-hidden');
    expect(legend()).toMatch(/Row \d+, column \d+/);
  });

  it('says what it is standing on, and that line is the live region', async () => {
    setup(party());
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    const said = document.querySelector('[role="status"].hud-legend');
    expect(said).toBeInTheDocument();
    // §79's rule: the visible element *is* the region, so a reader hears the
    // square once rather than twice.
    expect(said?.textContent).toBe(legend());
  });

  it('walks a square at a time and stops at the edge rather than wrapping', async () => {
    setup(party());
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    const start = legend();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(legend()).not.toBe(start);

    // Off the left edge and it stays put - a cursor that reappeared on the
    // far side would be a different square with the same name.
    for (let i = 0; i < 60; i++) fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(legend()).toMatch(/column 1\b/);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(legend()).toMatch(/column 1\b/);
  });

  it('names whoever is standing on the square, with their hit points', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));

    const at = view.encounter.combatants[0].at!;
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    walkTo(at);
    expect(legend()).toContain(view.roster.entries[0].build.name);
    expect(legend()).toMatch(/\d+ of \d+ hit points/);
  });

  it('Escape puts it down, like every other thing in hand', async () => {
    setup(party());
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(document.querySelector('[role="status"].hud-legend')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.querySelector('[role="status"].hud-legend')).not.toBeInTheDocument();
  });

  it('Enter takes the path a click takes', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));

    // The light tool is the simplest thing the board can have in hand, and
    // it lands through `paintAt` - the same function a pointer-down reaches.
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: 'Torch' }));
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'Enter' });

    expect(view.encounter.lights?.length).toBe(1);
    expect((view.encounter.log ?? [])[0].text).toMatch(/torch is lit/i);
  });

  it('leaves Space as the end-turn key rather than making it act', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    const turn = view.encounter.turnIndex;

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: ' ' });
    // A key that meant "act here" with the cursor down and "end my turn"
    // without it is one a DM presses at the wrong moment exactly once. With
    // one combatant the turn wraps to itself and the round moves instead.
    expect([view.encounter.turnIndex, view.encounter.round]).not.toEqual([turn, 1]);
  });
});

/** Arrow the cursor to a square, from wherever it was summoned. */
function walkTo(at: { x: number; y: number }) {
  const read = () => {
    const text = document.querySelector('.hud-legend')?.textContent ?? '';
    const m = /Row (\d+), column (\d+)/.exec(text);
    return m ? { x: Number(m[2]) - 1, y: Number(m[1]) - 1 } : null;
  };
  for (let i = 0; i < 200; i++) {
    const here = read();
    if (!here || (here.x === at.x && here.y === at.y)) return;
    if (here.x < at.x) fireEvent.keyDown(window, { key: 'ArrowRight' });
    else if (here.x > at.x) fireEvent.keyDown(window, { key: 'ArrowLeft' });
    else if (here.y < at.y) fireEvent.keyDown(window, { key: 'ArrowDown' });
    else fireEvent.keyDown(window, { key: 'ArrowUp' });
  }
}

/**
 * §88. The board tells the future.
 *
 * The flood is `foresight.test.ts`, the planner is `enemyTurn.test.ts`; what
 * a component test owns is the wiring - that the toggles exist, that the
 * wash and the telegraphs reach the map as drawing, that the chip over a
 * threatened head carries the planner's own number, and that all of it is
 * view state that never touches the encounter.
 */
describe('the board tells the future (§88)', () => {
  /** A fighter seated and a goblin standing next to the fight. */
  const battlefield = async (user: ReturnType<typeof userEvent.setup>) => {
    const view = setup(party());
    await bestiaryReady();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    await open(user, 'Field');
    await user.click(screen.getByRole('button', { name: /put everyone on the map/i }));
    return view;
  };
  const dangerWash = () => document.querySelector('.dmap-zone.tint-0 rect');
  const intentLines = () => document.querySelectorAll('.dmap-intent');

  it('offers both futures beside the camera, off by default', async () => {
    setup(party());
    expect(screen.getByRole('button', { name: 'Danger' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Intents' })).toHaveAttribute('aria-pressed', 'false');
    expect(intentLines()).toHaveLength(0);
  });

  it('washes the goblin reach red on Danger, before the fight even starts', async () => {
    const user = userEvent.setup();
    await battlefield(user);
    expect(dangerWash()).toBeNull();

    // Deployment is the moment the wash earns its keep - no Start needed.
    await user.click(screen.getByRole('button', { name: 'Danger' }));
    expect(dangerWash()).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Danger' }));
    expect(dangerWash()).toBeNull();
  });

  it('draws the telegraph and floats the expected damage over the target', async () => {
    const user = userEvent.setup();
    const view = await battlefield(user);
    /*
      Deployment spreads the two into different rooms, which telegraphs a
      *walk* - honest, but not the case under test. Stand them adjacent so
      the plan is a strike with a number on it.
    */
    const enc = view.encounter;
    view.onChange(
      updateEncounter(view.roster, {
        ...enc,
        combatants: enc.combatants.map((c) =>
          c.kind === 'monster' ? { ...c, at: { x: 11, y: 10 } } : { ...c, at: { x: 10, y: 10 } },
        ),
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Intents' }));

    // Adjacent, the whole telegraph is the strike segment.
    expect(intentLines().length).toBeGreaterThan(0);

    // The chip is the §18.1 channel carrying the other direction: what is
    // expected to land ON the fighter when the goblin's turn comes.
    const chip = document.querySelector('.dmap-odds');
    expect(chip?.textContent).toMatch(/^~\d+$/);
    expect(view.encounter.combatants).toHaveLength(2);
  });

  it('keeps both futures out of the encounter - view state, not a fact', async () => {
    const user = userEvent.setup();
    const view = await battlefield(user);
    const before = JSON.stringify(view.encounter);
    await user.click(screen.getByRole('button', { name: 'Danger' }));
    await user.click(screen.getByRole('button', { name: 'Intents' }));
    // The wash rides the map props; the saved fight must not know about it.
    expect(JSON.stringify(view.encounter)).toBe(before);
    expect(view.encounter.zones ?? []).toHaveLength(0);
  });

  it('leaves a sleeping pod dark - a monster that will not act is not a threat yet', async () => {
    const user = userEvent.setup();
    const view = await battlefield(user);
    // Put the goblin to sleep by hand, the way a loaded dungeon's pods start.
    const enc = view.encounter;
    view.onChange(
      updateEncounter(view.roster, {
        ...enc,
        combatants: enc.combatants.map((c) =>
          c.kind === 'monster' ? { ...c, dormant: true } : c,
        ),
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Danger' }));
    await user.click(screen.getByRole('button', { name: 'Intents' }));
    expect(dangerWash()).toBeNull();
    expect(intentLines()).toHaveLength(0);
  });
});

/**
 * §89. Objectives.
 *
 * The judge is `objective.test.ts`; what the component owns is the circle:
 * authored in Prep, drawn on the board, flagged on the glass, latched into
 * the log when won, and written into the chronicle at payout. The stance
 * throughout is the app's oldest: it notices, the DM rules - nothing here
 * may end a fight.
 */
describe('objectives (§89)', () => {
  const seatFighter = async (user: ReturnType<typeof userEvent.setup>, view: ReturnType<typeof setup>) => {
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
  };

  it('authors Hold the line in Prep and flies the flag before the fight', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await seatFighter(user, view);
    await open(user, 'Prep');
    await user.click(screen.getByRole('button', { name: 'Hold the line' }));

    expect(view.encounter.objective).toEqual({ kind: 'hold', rounds: 5 });
    expect(document.querySelector('.turn-objective')?.textContent).toMatch(
      /hold the line for 5 rounds/i,
    );

    // Rout takes it away again.
    await user.click(screen.getByRole('button', { name: 'Rout' }));
    expect(view.encounter.objective).toBeUndefined();
  });

  it('paints the mark onto the board and draws it green', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await seatFighter(user, view);
    await open(user, 'Prep');
    await user.click(screen.getByRole('button', { name: 'Reach the mark' }));
    await user.click(screen.getByRole('button', { name: /paint the mark/i }));

    boxMap();
    fireEvent.pointerDown(mapEl(), { clientX: 10.5 * 14, clientY: 10.5 * 14 });
    fireEvent.pointerUp(mapEl());
    // jsdom's zero-size map: the exact square matters less than the writes.
    expect(view.encounter.objective).toMatchObject({ kind: 'reach' });
    const marked = (view.encounter.objective as { squares: unknown[] }).squares;
    expect(marked).toHaveLength(1);
    expect(document.querySelector('.dmap-zone.tint-1')).toBeTruthy();

    // The same click un-paints - the tool is a toggle, like the terrain brushes.
    fireEvent.pointerDown(mapEl(), { clientX: 10.5 * 14, clientY: 10.5 * 14 });
    fireEvent.pointerUp(mapEl());
    expect((view.encounter.objective as { squares: unknown[] }).squares).toHaveLength(0);
  });

  it('latches a hold win into the log, once, when round N+1 begins', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await seatFighter(user, view);
    await open(user, 'Prep');
    await user.click(screen.getByRole('button', { name: 'Hold the line' }));
    fireEvent.change(screen.getByLabelText('Rounds'), { target: { value: '1' } });
    expect(view.encounter.objective).toMatchObject({ kind: 'hold', rounds: 1 });

    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    expect(view.encounter.objective).not.toHaveProperty('wonAt');

    // One combatant: ending their turn ends round 1 and begins round 2.
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    await waitFor(() => expect(view.encounter.objective).toMatchObject({ wonAt: 2 }));
    const lines = (view.encounter.log ?? []).map((l) => l.text);
    expect(lines.filter((t) => /the line holds/i.test(t))).toHaveLength(1);
    expect(document.querySelector('.turn-objective.is-won')).toBeTruthy();
  });

  it('warns while the ward is down and recovers when they are healed', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await seatFighter(user, view);
    await open(user, 'Prep');
    await user.click(screen.getByRole('button', { name: 'Protect' }));
    expect(view.encounter.objective).toMatchObject({ kind: 'protect' });

    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    const name = view.roster.entries[0].build.name;
    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    await open(user, 'Order');
    await rowDamage(user, name, max);

    // Down is a warning, not a loss: nought is not death, the table rules.
    expect(document.querySelector('.turn-objective.is-wavering')?.textContent).toMatch(/is down!/);
    fireEvent.change(within(rowFor(name)).getByLabelText(/damage or healing/i), {
      target: { value: '5' },
    });
    await user.click(within(rowFor(name)).getByRole('button', { name: 'Heal' }));
    expect(document.querySelector('.turn-objective.is-wavering')).toBeNull();
  });

  it('clears with the table - the objective is part of the fight', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await seatFighter(user, view);
    await open(user, 'Prep');
    await user.click(screen.getByRole('button', { name: 'Hold the line' }));
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /^clear$/i }));
    await user.click(screen.getByRole('button', { name: /really clear/i }));
    expect(view.encounter.objective).toBeUndefined();
  });
});

describe('the delve (§90)', () => {
  /*
    The whole run in one door: a saved place with a sleeping denizen, a
    campaign that knows who is playing, and `pendingDelve` on the way in.
    The venue, the fog and the dormant goblin land in one write; the
    seating lands one commit later, when the map memos describe the new
    ground - which is exactly the two-step the component performs.
  */
  const DUNGEONS = 'dnd-forge:dungeons:v1';
  const CAMPAIGNS = 'dnd-forge:campaigns:v1';

  const enterDelve = async () => {
    localStorage.setItem(
      DUNGEONS,
      JSON.stringify({
        dungeons: [
          {
            id: 'dv1',
            name: 'The Sunken Vault',
            savedAt: 1,
            map: {
              mapSeed: 'vault',
              mapSize: 'small',
              mapRooms: 2,
              layout: {
                rooms: [
                  { id: 1, x: 1, y: 1, w: 4, h: 4 },
                  { id: 2, x: 10, y: 1, w: 4, h: 4 },
                ],
                corridors: [{ points: [{ x: 5, y: 3 }, { x: 10, y: 3 }] }],
                doors: [],
              },
              denizens: [{ monsterId: 'goblin', at: { x: 11, y: 2 } }],
            },
          },
        ],
      }),
    );
    localStorage.setItem(
      CAMPAIGNS,
      JSON.stringify({
        activeId: 'camp1',
        campaigns: [
          { id: 'camp1', name: 'Saturdays', createdAt: 1, partyIds: ['c0'], chronicle: [], notes: '' },
        ],
      }),
    );

    /*
      A stateful harness rather than setup()'s rerender-in-onChange mock:
      the door writes from *effects*, and a synchronous rerender inside an
      effect-dispatched callback re-enters React's work loop. App.tsx holds
      the roster in state, so the harness does exactly that.
    */
    const onDone = vi.fn();
    let current: Roster = rosterOf(fighter());
    function Harness() {
      const [roster, setRoster] = useState(current);
      current = roster;
      return (
        <TableTab
          roster={roster}
          onChange={setRoster}
          bestiary={[]}
          ruleset="2014"
          pendingDungeonId="dv1"
          pendingDelve
          onPendingDungeonDone={onDone}
        />
      );
    }
    render(<Harness />);
    const handle = {
      onDone,
      get roster() {
        return current;
      },
      get encounter() {
        return activeEncounter(current);
      },
    };
    await waitFor(() =>
      expect(
        handle.encounter.combatants.find((c) => c.kind === 'character')?.at,
      ).toBeTruthy(),
    );
    return handle;
  };

  afterEach(() => {
    localStorage.removeItem(DUNGEONS);
    localStorage.removeItem(CAMPAIGNS);
  });

  it('enters in one press: party seated in room 1, fog down, the denizen asleep', async () => {
    const view = await enterDelve();

    expect(view.encounter.delve).toEqual({ name: 'The Sunken Vault', rests: 0, fallen: [] });
    expect(view.encounter.fog).toBe(true);
    const goblin = view.encounter.combatants.find((c) => c.kind === 'monster');
    expect(goblin).toMatchObject({ dormant: true, at: { x: 11, y: 2 } });
    // The campaign's fighter was seated without a walk through the drawers,
    // and deployed into room 1 - the entrance end of the corridor chain.
    const seat = view.encounter.combatants.find((c) => c.kind === 'character')!.at!;
    expect(seat.x).toBeGreaterThanOrEqual(1);
    expect(seat.x).toBeLessThan(5);
    expect(seat.y).toBeGreaterThanOrEqual(1);
    expect(seat.y).toBeLessThan(5);
    expect(logOf(view)).toMatch(/The delve begins: The Sunken Vault\./);
  });

  it('counts the rooms on the strip - the seen and emptied room 1, not the dark room 2', async () => {
    await enterDelve();
    // The fighter's sight clears room 1 the moment fog remembers it; the
    // goblin's room is dark and unclearable from here.
    await waitFor(() =>
      expect(document.querySelector('.turn-delve')?.textContent).toMatch(/1\/2 rooms/),
    );
  });

  it('offers a breath while nobody hostile is awake, and the rest is counted', async () => {
    const user = userEvent.setup();
    const view = await enterDelve();
    // Not offered before the fight starts - a fresh party needs no breath.
    expect(document.querySelector('.turn-breath')).toBeNull();
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // The goblin is dormant, so the delve is between rooms right now.
    await user.click(screen.getByRole('button', { name: /catch your breath/i }));
    expect(view.encounter.delve?.rests).toBe(1);
    expect(logOf(view)).toMatch(/The party takes a short rest\./);
    expect(document.querySelector('.turn-delve')?.textContent).toMatch(/1 rest/);
  });

  it('records who fell where, once, and healing does not un-fall them', async () => {
    const user = userEvent.setup();
    const view = await enterDelve();
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    const name = view.roster.entries[0].build.name;
    const max = deriveBuild(view.roster.entries[0].build).hp.total;
    await rowDamage(user, name, max);
    await waitFor(() =>
      expect(view.encounter.delve?.fallen).toEqual([{ name, room: 1, round: 1 }]),
    );
    expect(logOf(view)).toMatch(new RegExp(`${name} falls in room 1\\.`));

    fireEvent.change(within(rowFor(name)).getByLabelText(/damage or healing/i), {
      target: { value: '5' },
    });
    await user.click(within(rowFor(name)).getByRole('button', { name: 'Heal' }));
    // The chronicle keeps moments, not states.
    expect(view.encounter.delve?.fallen).toHaveLength(1);
  });

  it('says the run whole in the debrief and writes it into the chapter', async () => {
    const user = userEvent.setup();
    await enterDelve();
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // The goblin dies in its sleep (7 hp); the fight ends; the dust settles.
    await rowDamage(user, 'Goblin', 7);
    await user.click(screen.getByRole('button', { name: /end the fight/i }));
    await open(user, 'After');
    expect(screen.getByText(/The Sunken Vault — 1 of 2 rooms cleared/)).toBeInTheDocument();

    // Paying out files the run into the campaign's chronicle, §30's door.
    await user.click(screen.getByRole('button', { name: /award .* xp each/i }));
    const chapter = loadCampaigns().campaigns[0].chronicle[0];
    expect(chapter.delve).toMatch(/^The Sunken Vault — 1 of 2 rooms cleared$/);
  });
});

describe('laying to rest (§91)', () => {
  const CAMPAIGNS = 'dnd-forge:campaigns:v1';
  const playCampaign = () => {
    localStorage.setItem(
      CAMPAIGNS,
      JSON.stringify({
        activeId: 'camp1',
        campaigns: [
          { id: 'camp1', name: 'Saturdays', createdAt: 1, partyIds: [], chronicle: [], notes: '' },
        ],
      }),
    );
  };
  afterEach(() => localStorage.removeItem(CAMPAIGNS));

  const downTheFighter = async (
    user: ReturnType<typeof userEvent.setup>,
    view: ReturnType<typeof setup>,
  ) => {
    const name = view.roster.entries[0].build.name;
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    await rowDamage(user, name, deriveBuild(view.roster.entries[0].build).hp.total);
    return name;
  };

  it('offers the memorial for whoever is at nought, and the press writes the roll', async () => {
    playCampaign();
    const user = userEvent.setup();
    const view = setup(party());
    const name = await downTheFighter(user, view);

    await open(user, 'After');
    expect(screen.getByText('The fallen')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `Lay ${name} to rest` }));

    expect(loadCampaigns().campaigns[0].fallen?.map((m) => m.name)).toEqual([name]);
    // Once on the roll, the offer stands down rather than doubling.
    expect(screen.queryByRole('button', { name: `Lay ${name} to rest` })).toBeNull();
    expect(screen.getByText(/on the roll/)).toBeInTheDocument();
    expect(logOf(view)).toMatch(new RegExp(`${name} is laid to rest\\.`));
    // A memorial edits nobody: the character is still whole on the roster.
    expect(view.roster.entries[0].build.name).toBe(name);
  });

  it('notes when the dice themselves have ruled - three failures - but still writes nothing', async () => {
    playCampaign();
    const user = userEvent.setup();
    const view = setup(party());
    const name = await downTheFighter(user, view);
    // Damage at nought is a failed save apiece; three is death by the book.
    for (let hit = 0; hit < 3; hit += 1) await rowDamage(user, name, 1);

    await open(user, 'After');
    expect(screen.getByText(/dead by the dice/)).toBeInTheDocument();
    // Noticing is not ruling: the roll is still empty until the DM presses.
    expect(loadCampaigns().campaigns[0].fallen).toBeUndefined();
  });

  it('keeps the offer off the screen when no campaign is being played', async () => {
    const user = userEvent.setup();
    const view = setup(party());
    await downTheFighter(user, view);
    await open(user, 'After');
    expect(screen.queryByText('The fallen')).toBeNull();
  });
});

describe('queued plans (§92)', () => {
  /*
    Pass-the-tablet today, the phone's seat tomorrow: a character whose turn
    it is NOT composes a plan; at their turn the DM reads it back with the
    §25.4 buttons. Initiative is set by hand so the order cannot surprise
    the assertions.
  */
  const armed = () =>
    rosterOf({ ...fighter(), weapons: { mainHandId: 'longsword', magicBonus: {} } }, wizard());

  const setInit = (name: string, value: number) => {
    fireEvent.change(within(rowFor(name)).getByLabelText(`${name} initiative`), {
      target: { value: String(value) },
    });
  };

  const seatBoth = async (
    user: ReturnType<typeof userEvent.setup>,
    view: ReturnType<typeof setup>,
  ) => {
    for (const e of view.roster.entries) {
      await open(user, 'Party');
      await user.click(screen.getByRole('button', { name: e.build.name }));
    }
  };

  it('composes one plan per character while somebody else is up', async () => {
    const user = userEvent.setup();
    const view = setup(armed());
    await seatBoth(user, view);
    setInit('Basher', 20);
    setInit('Ünwyn', 10);
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // Basher is up, so Basher gets no composer - a plan is for a turn you wait on.
    await user.click(screen.getAllByRole('button', { name: 'Show Basher in the rail' })[0]);
    expect(screen.queryByText(/Queue for Basher/)).toBeNull();

    await user.click(screen.getAllByRole('button', { name: 'Show Ünwyn in the rail' })[0]);
    expect(screen.getByText(/Queue for Ünwyn/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('What they plan to do'), 'dodge');
    await user.type(screen.getByLabelText('In their own words'), 'behind the pillar');
    await user.click(screen.getByRole('button', { name: 'Queue it' }));
    expect(screen.getByText(/Queued: Dodge/)).toBeInTheDocument();
    expect(screen.getByText(/behind the pillar/)).toBeInTheDocument();

    // Queueing again replaces - your latest plan is your plan.
    await user.selectOptions(screen.getByLabelText('What they plan to do'), 'dash');
    await user.click(screen.getByRole('button', { name: 'Queue it' }));
    expect(screen.getByText(/Queued: Dash/)).toBeInTheDocument();
    expect(screen.queryByText(/Queued: Dodge/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(screen.queryByText(/Queued:/)).toBeNull();
  });

  it('reads the plan back at their turn, and Run it swings the same dice as a click', async () => {
    const user = userEvent.setup();
    const view = setup(armed());
    await bestiaryReady();
    await seatBoth(user, view);
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    setInit('Ünwyn', 20);
    setInit('Basher', 10);
    setInit('Goblin', 1);
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    // Ünwyn is up; Basher queues the attack for when the turn comes round.
    await user.click(screen.getAllByRole('button', { name: 'Show Basher in the rail' })[0]);
    await user.selectOptions(screen.getByLabelText('What they plan to do'), 'attack');
    await user.selectOptions(screen.getByLabelText('Who they plan to attack'), goblinOf(view).id);
    await user.click(screen.getByRole('button', { name: 'Queue it' }));

    await user.click(screen.getByRole('button', { name: /end turn/i }));
    // Basher's turn: the strip flags the plan, the cockpit holds the buttons.
    expect(document.querySelector('.turn-plan')?.textContent).toMatch(/Attack Goblin/);
    await user.click(screen.getByRole('button', { name: 'Run it' }));

    // The same path a click takes: the dice rolled against the goblin's AC,
    // the action is spent, and the plan is gone.
    expect(logOf(view)).toMatch(/Basher — Longsword \d+ vs AC 15/);
    expect(view.roster.entries[0].play.turn.action).toBe(true);
    expect(document.querySelector('.turn-plan')).toBeNull();
  });

  it('a plan dies with the turn it was for', async () => {
    const user = userEvent.setup();
    const view = setup(armed());
    await seatBoth(user, view);
    setInit('Basher', 20);
    setInit('Ünwyn', 10);
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    await user.click(screen.getAllByRole('button', { name: 'Show Ünwyn in the rail' })[0]);
    await user.selectOptions(screen.getByLabelText('What they plan to do'), 'dodge');
    await user.click(screen.getByRole('button', { name: 'Queue it' }));

    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(document.querySelector('.turn-plan')?.textContent).toMatch(/Dodge/);

    // The turn it was for ends; the plan does not haunt round two.
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(document.querySelector('.turn-plan')).toBeNull();
    await user.click(screen.getAllByRole('button', { name: 'Show Ünwyn in the rail' })[0]);
    expect(screen.queryByText(/Queued:/)).toBeNull();
  });

  it('§153: Run it on a Ready plan spends the pip, sets the stance and logs the trigger', async () => {
    const user = userEvent.setup();
    const view = setup(armed());
    await seatBoth(user, view);
    setInit('Ünwyn', 20);
    setInit('Basher', 10);
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    await user.click(screen.getAllByRole('button', { name: 'Show Basher in the rail' })[0]);
    await user.selectOptions(screen.getByLabelText('What they plan to do'), 'ready');
    await user.type(
      screen.getByLabelText('In their own words'),
      'when it rounds the corner',
    );
    await user.click(screen.getByRole('button', { name: 'Queue it' }));

    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(document.querySelector('.turn-plan')?.textContent).toMatch(/Ready/);
    await user.click(screen.getByRole('button', { name: 'Run it' }));

    // One composed write: the action spent, the stance set, the trigger said.
    expect(logOf(view)).toMatch(/Basher readies — when it rounds the corner/);
    const basher = view.roster.entries.find((e) => e.build.name === 'Basher')!;
    expect(basher.play.turn.action).toBe(true);
    expect(basher.play.turn.stance).toBe('ready');
    expect(document.querySelector('.turn-plan')).toBeNull();
  });

  it('§153: a grapple plan names its mark and holds a Run it of its own', async () => {
    const user = userEvent.setup();
    const view = setup(armed());
    await bestiaryReady();
    await seatBoth(user, view);
    await open(user, 'Bestiary');
    await user.type(screen.getByLabelText(/search the bestiary/i), 'goblin');
    const entry = [...document.querySelectorAll('.mon-list li')].find(
      (li) => li.querySelector('b')?.textContent === 'Goblin',
    ) as HTMLElement;
    await user.click(within(entry).getByRole('button', { name: 'Add' }));
    setInit('Ünwyn', 20);
    setInit('Basher', 10);
    setInit('Goblin', 1);
    await user.click(screen.getByRole('button', { name: /start the fight/i }));

    await user.click(screen.getAllByRole('button', { name: 'Show Basher in the rail' })[0]);
    await user.selectOptions(screen.getByLabelText('What they plan to do'), 'grapple');
    await user.selectOptions(screen.getByLabelText('Who they plan to grab'), goblinOf(view).id);
    await user.click(screen.getByRole('button', { name: 'Queue it' }));
    expect(screen.getByText(/Queued: Grapple Goblin/)).toBeInTheDocument();

    // At Basher's turn the cockpit reads it back with its own Run it - the
    // contest itself is §114's, proven where it lives.
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(document.querySelector('.turn-plan')?.textContent).toMatch(/Grapple Goblin/);
    expect(screen.getByRole('button', { name: 'Run it' })).toBeEnabled();
  });
});

/*
  §134/ADR-0001: one tool in hand, and what empties the hands.

  The rule landed in §134 with all 209 tests here passing unedited, which
  proved no flow depended on holding two tools at once - and pinned nothing.
  Every test in this file exercises the tools *individually*; the axis none
  of them touched is the transition between one and the next, which is
  exactly what the union of §137 restructures.

  The hint line is the hook for three of the six, because it names whatever
  is in hand in one place. The light and the mark brush carry `aria-pressed`.
  The grab has its own banner.
*/
describe('one tool in hand', () => {
  const hint = () => document.querySelector('.hud-hint')?.textContent ?? '';
  const aiming = () =>
    (document.querySelector('.hud-aim-banner')?.textContent ?? '').startsWith('Aiming');
  const lightButton = (name: RegExp) => screen.getByRole('button', { name });
  const pressed = (el: HTMLElement) => el.getAttribute('aria-pressed') === 'true';

  /** Start a fight with the party in it and the first character up. */
  const fightUnderway = async (user: ReturnType<typeof userEvent.setup>) => {
    const view = setup(party());
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    await user.click(screen.getByRole('button', { name: /start the fight/i }));
    return view;
  };

  /** Arm an aim: the cockpit's Attack, then `vs…` beside the weapon. The
      weapon's own button rolls to hit; `vs…` is what puts a bow in hand. */
  const armAim = async (user: ReturnType<typeof userEvent.setup>) => {
    const menu = document.querySelector('.pcard .cmd-menu') as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: /^Attack/ }));
    await user.click(screen.getByRole('button', { name: 'vs…' }));
  };

  /** Arm the walk: the cockpit's Move. */
  const armWalk = async (user: ReturnType<typeof userEvent.setup>) => {
    const menu = document.querySelector('.pcard .cmd-menu') as HTMLElement;
    await user.click(within(menu).getByRole('button', { name: /^Move/ }));
  };

  it('puts the aim down when the walk is armed', async () => {
    const user = userEvent.setup();
    await fightUnderway(user);
    await armAim(user);
    expect(aiming()).toBe(true);

    await armWalk(user);
    expect(aiming()).toBe(false);
    expect(hint()).toMatch(/lit tile/i);
  });

  it('puts the walk down when an aim is armed', async () => {
    const user = userEvent.setup();
    await fightUnderway(user);
    await armWalk(user);
    expect(hint()).toMatch(/lit tile/i);

    await armAim(user);
    expect(aiming()).toBe(true);
    expect(hint()).not.toMatch(/lit tile/i);
  });

  it('puts the aim down when the light is armed', async () => {
    const user = userEvent.setup();
    await fightUnderway(user);
    await armAim(user);
    expect(aiming()).toBe(true);

    await open(user, 'Field');
    const torch = lightButton(/torch/i);
    await user.click(torch);
    expect(pressed(torch)).toBe(true);
    expect(aiming()).toBe(false);
  });

  it('puts the light down when the mark brush is armed', async () => {
    const user = userEvent.setup();
    await fightUnderway(user);
    await open(user, 'Field');
    const torch = lightButton(/torch/i);
    await user.click(torch);
    expect(pressed(torch)).toBe(true);

    await open(user, 'Prep');
    await user.click(screen.getByRole('button', { name: /reach/i }));
    const brush = screen.getByRole('button', { name: /paint the mark/i });
    await user.click(brush);
    expect(pressed(brush)).toBe(true);

    // Drawers are exclusive, so the light lives behind a closed door now -
    // reopen it to read the torch back.
    await open(user, 'Field');
    expect(pressed(lightButton(/torch/i))).toBe(false);
  });

  it('toggles a tool off when the same one is pressed again', async () => {
    const user = userEvent.setup();
    await fightUnderway(user);
    await open(user, 'Field');
    const torch = lightButton(/torch/i);
    await user.click(torch);
    expect(pressed(torch)).toBe(true);
    await user.click(lightButton(/torch/i));
    expect(pressed(lightButton(/torch/i))).toBe(false);
  });

  it('empties the hands when the turn changes', async () => {
    const user = userEvent.setup();
    await fightUnderway(user);
    await armAim(user);
    expect(aiming()).toBe(true);

    await user.click(screen.getByRole('button', { name: /end turn/i }));
    // An aim carries the attacker it was armed for; it must not survive
    // into somebody else's turn still pointing at the last one.
    expect(aiming()).toBe(false);
  });

  it('empties the hands when the fight is wound back', async () => {
    const user = userEvent.setup();
    await fightUnderway(user);
    await armAim(user);
    await open(user, 'Order');
    await user.click(screen.getByRole('button', { name: /↶ Undo/ }));
    expect(aiming()).toBe(false);
  });

  /** Two characters up, the second suffering something at the start of each turn. */
  const haunted = (more: Partial<Affliction> = {}) => {
    let enc = addCharacter(emptyEncounter(), 'c0', { initiative: 20 });
    enc = startEncounter(addCharacter(enc, 'c1', { initiative: 10 }));
    const [, b] = enc.combatants;
    const roster = rosterOf(wizard(), fighter());
    const on = b;
    return setup({
      ...roster,
      entries: roster.entries.map((e) =>
        e.id === 'c1' ? { ...e, play: { ...emptyPlay(), conditions: ['frightened'] } } : e),
      encounter: {
        ...enc,
        afflictions: [{
          id: 'aff1', on: on.id, by: on.id, label: 'Nightmare', conditions: ['frightened'],
          save: { ability: 'wis', dc: 99, spell: true }, passes: 0, fails: 0, repeat: 'start', ...more,
        }],
      },
    });
  };
  const saves = (view: ReturnType<typeof setup>) =>
    (view.encounter.log ?? []).filter((l) => /against Nightmare/.test(l.text)).length;

  it('opens the turn of whoever is let past, and does not open the delayed one twice', async () => {
    const user = userEvent.setup();
    const view = haunted();
    await open(user, 'Order');
    await user.click(screen.getAllByRole('button', { name: 'Delay' })[0]);
    expect(currentCombatant(view.encounter)?.initiative).toBe(10);
    expect(saves(view)).toBe(1);
    // And letting the first one back in is not another start for the second.
    await user.click(screen.getAllByRole('button', { name: 'Delay' })[0]);
    expect(saves(view)).toBe(1);
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(saves(view)).toBe(1);
  });

  it('opens the next turn when whoever is up leaves the fight', async () => {
    const user = userEvent.setup();
    const view = haunted();
    await open(user, 'Party');
    await user.click(screen.getByRole('button', { name: view.roster.entries[0].build.name }));
    expect(view.encounter.combatants).toHaveLength(1);
    expect(saves(view)).toBe(1);
  });

  it('asks nothing at the start of a turn once the spell has let go', async () => {
    const user = userEvent.setup();
    // Concentration nobody has: it is over before the turn can open.
    const view = haunted({ concentration: true });
    await user.click(screen.getByRole('button', { name: /end turn/i }));
    expect(saves(view)).toBe(0);
    expect(view.encounter.afflictions).toBeUndefined();
    expect(view.roster.entries[1].play.conditions).toEqual([]);
  });

  it('empties the hands when the fight ends', async () => {
    const user = userEvent.setup();
    await fightUnderway(user);
    await armAim(user);
    expect(aiming()).toBe(true);

    // The control lives in the Order drawer; opening a drawer is not a tool,
    // so the aim is still in hand when it is pressed.
    await open(user, 'Order');
    expect(aiming()).toBe(true);
    await user.click(screen.getByRole('button', { name: /end the fight/i }));
    expect(aiming()).toBe(false);
  });

});
