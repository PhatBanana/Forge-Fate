// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { TableTab } from './TableTab';
import { addCharacter, addMonster, emptyEncounter, nextTurn, placeCombatant } from '../encounter';
import type { EncounterState, Square } from '../encounter';
import { activeEncounter, updateEncounter, updatePlay } from '../storage';
import type { Roster } from '../storage';
import type { StepAsk } from '../playersView';
import { claimSeat } from '../seats';
import { deriveBuild } from '../engine/character';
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

function table(initial: Roster, ruleset: '2014' | '2024' = '2014') {
  let roster = initial;
  let steps: StepAsk[] = [];
  let redraw = () => {};
  const draw = () => (
    <TableTab
      roster={roster}
      onChange={(next) => { roster = next; redraw(); }}
      bestiary={[]}
      ruleset={ruleset}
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

describe('§242: Withdraw', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });
  const slipping = (feet: number) => (r: Roster) =>
    updatePlay(r, 'c0', { ...r.entries[0].play, turn: { ...r.entries[0].play.turn, withdraw: feet } });

  it('is chosen on the DM\'s screen while aiming, and costs a die', async () => {
    const t = table(start([{ id: 'ogre', at: { x: 3, y: 2 } }], 'us', (r) => {
      const enc = activeEncounter(r);
      const friend = enc.combatants.find((c) => c.kind === 'character' && c.rosterId === 'c1')!.id;
      const [me, ...rest] = r.entries;
      const build = { ...me.build, ruleset: '2024' as const, classes: [{ classId: 'rogue' as const, level: 5 }],
        weapons: { mainHandId: 'rapier', magicBonus: {} }, defenses: { ...me.build.defenses, armorId: 'none', shield: false } };
      return updateEncounter({ ...r, entries: [{ ...me, build }, ...rest] }, placeCombatant(enc, friend, { x: 4, y: 2 }));
    }), '2024');
    await ready();
    const click = (name: RegExp) => fireEvent.click(screen.getAllByRole('button', { name })[0]);
    click(/^Attack/);
    click(/^Aim/);
    const trade = () => screen.getByRole('button', { name: /^Withdraw/ });
    click(/^Trip −/);
    fireEvent.click(trade());
    expect(trade().getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /^Trip −/ }).getAttribute('aria-pressed')).toBe('false');
    vi.spyOn(Math, 'random').mockReturnValue(0.75);
    click(/^Ogre\s*\d+%/);
    expect(t.log()).toMatch(/Sneak Attack 2d6 \+ Withdraw/);
    expect(t.play().turn.withdraw).toBe(15);
  });

  it('gets them away from an enemy with nobody swinging', async () => {
    const t = table(start([{ id: 'wolf', at: { x: 3, y: 2 } }], 'us', slipping(15)));
    await ready();
    await t.step({ x: 2, y: 5 });
    expect(t.at(0)).toEqual({ x: 2, y: 5 });
    expect(t.log()).not.toMatch(/opportunity attack/);
    expect(t.play().turn.withdraw ?? 0).toBe(0);
  });

  it('does not cover an enemy still beside them where those feet end', async () => {
    const t = table(start([{ id: 'wolf', at: { x: 3, y: 5 } }], 'us', slipping(15)));
    await ready();
    vi.spyOn(Math, 'random').mockReturnValue(0.02);
    await t.step({ x: 2, y: 8 });
    expect(t.log()).toMatch(/opportunity attack/);
  });
});

describe('§214: a warlock who answers back', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });
  const warlock = (r: Roster): Roster => ({
    ...r,
    entries: r.entries.map((e, i) => (i ? e : {
      ...e, build: {
        ...e.build, classes: [{ classId: 'warlock' as const, level: 9 }], spellIds: ['hellish-rebuke'],
        // A hand free, for the somatic component.
        weapons: { ...e.build.weapons, mainHandId: 'dagger', offHandId: undefined }, defenses: { ...e.build.defenses, shield: false },
      },
    })),
  });
  const prompt = () => screen.queryByRole('group', { name: 'Reactions' })!;
  const press = (name: RegExp) => fireEvent.click(within(prompt()).getAllByRole('button', { name })[0]);

  it('takes the mage’s reaction with it when the mage stops the fire', async () => {
    const t = table(start([{ id: 'goblin', at: { x: 3, y: 2 } }, { id: 'mage', at: { x: 1, y: 2 } }], 'us', warlock));
    await ready();
    vi.spyOn(Math, 'random').mockReturnValue(0.94);
    void t.step({ x: 2, y: 6 });
    await vi.waitFor(() => expect(prompt()?.textContent).toMatch(/Hellish Rebuke/));
    press(/^Hellish Rebuke/);
    await vi.waitFor(() => expect(prompt()?.textContent).toMatch(/Counterspell/));
    press(/^Counterspell/);
    await vi.waitFor(() => expect(t.at(0)).toEqual({ x: 2, y: 6 }));
    expect(t.log()).toMatch(/Mage casts Counterspell/);
    expect(t.log().match(/opportunity attack/g)).toHaveLength(1);
    expect(t.log()).not.toMatch(/Mage — Dagger/);
  });

  it('leaves nobody to swing the second claw', async () => {
    const t = table(start([{ id: 'brown-bear', at: { x: 3, y: 2 } }], 'them', (r) => {
      const enc = activeEncounter(r);
      return warlock(updateEncounter(r, { ...enc, combatants: enc.combatants.map((c) => (c.kind === 'monster' ? { ...c, hp: 1 } : c)) }));
    }));
    await ready();
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const menu = () => within(document.querySelector('.rail-monster .cmd-menu') as HTMLElement);
    const aim = () => document.querySelector('.hud-aim-row') as HTMLElement | null;
    fireEvent.click(menu().getByRole('button', { name: /^Attack/ }));
    fireEvent.click(menu().getByRole('button', { name: /^Multiattack/ }));
    fireEvent.click(within(aim()!).getByRole('button', { name: 'One swing at a time' }));
    fireEvent.click(within(aim()!).getByRole('button', { name: /Basher/ }));
    await vi.waitFor(() => expect(prompt()?.textContent).toMatch(/Hellish Rebuke/));
    press(/^Hellish Rebuke/);
    await vi.waitFor(() => expect(t.foe()).toMatchObject({ hp: 0, actionSpent: true }));
    expect(aim()).toBeNull();
  });

  it('§256: remembers the squares a monster ran', async () => {
    const t = table(start([{ id: 'brown-bear', at: { x: 9, y: 2 } }], 'them'));
    await ready();
    const map = document.querySelector('.dmap') as SVGSVGElement;
    const move = within(document.querySelector('.rail-monster .cmd-menu') as HTMLElement).queryByRole('button', { name: /^Move/ });
    if (move) fireEvent.click(move);
    fireEvent.keyDown(window, { key: '0' });
    map.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 270, right: 360, bottom: 270, x: 0, y: 0 }) as DOMRect;
    fireEvent.pointerDown(map, { clientX: 45, clientY: 25 });
    await vi.waitFor(() => expect(t.foe().at).toEqual({ x: 4, y: 2 }));
    expect(t.foe()).toMatchObject({ kind: 'monster', ran: [{ x: 9, y: 2 }, {}, {}, {}, {}, { x: 4, y: 2 }] });
  });

  it('§256: charges when "Run it" does the running', async () => {
    const t = table(start([{ id: 'boar', at: { x: 9, y: 2 } }], 'them'));
    await ready();
    vi.spyOn(Math, 'random').mockReturnValue(0.94);
    fireEvent.click(screen.getByRole('button', { name: /^Run it/ }));
    await vi.waitFor(() => expect(t.log()).toMatch(/Charge 1d6/));
  });

  it('starts the next fight without what the last one left running', async () => {
    const t = table(start([{ id: 'goblin', at: { x: 9, y: 2 } }], 'us', (r) => {
      const enc = activeEncounter(r);
      const [on, , by] = enc.combatants.map((c) => c.id);
      const slow = { on, by, conditions: [], save: { ability: 'con' as const, dc: 14, spell: false }, passes: 0, fails: 0, slowed: true as const, acPenalty: 2 };
      return updateEncounter(r, { ...enc, afflictions: [
        { ...slow, id: 'x1', label: 'Slowing Breath', clock: { at: 'end', left: 1 } },
        { ...slow, id: 'x2', label: 'Curse' },
      ] });
    }));
    await ready();
    // The rail reads what a roll would have to beat.
    expect(Number(within(document.querySelector('.pcard-vitals') as HTMLElement).getByText('Armor class').nextSibling!.textContent)).toBe(deriveBuild(fighter()).ac.total - 4);
    fireEvent.click(within(document.querySelector('.btl-bar') as HTMLElement).getByRole('button', { name: 'Initiative' }));
    fireEvent.click(await screen.findByRole('button', { name: 'End the fight' }));
    expect(t.enc().afflictions!.map((a) => a.label)).toEqual(['Curse']);
    expect(t.log()).toMatch(/Slowing Breath, the fight is over/);
  });
});
