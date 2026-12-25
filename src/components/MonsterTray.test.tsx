// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MonsterCommandMenu } from './MonsterTray';
import { addMonster, emptyEncounter } from '../encounter';
import type { MonsterCombatant } from '../encounter';
import fixture2024 from '../data/srd/srd-2024-monsters.json';
import type { Monster } from '../data/monsters';
import { fixtureMonster } from '../test/fight';

/** §169: a creature that cannot act is not offered actions. */
const menu = (conditions: string[], more: Partial<MonsterCombatant> = {}, id = 'ogre') => {
  const monster = fixtureMonster(id);
  const combatant = addMonster(emptyEncounter(), monster).combatants[0] as MonsterCombatant;
  render(
    <MonsterCommandMenu
      monster={monster} combatant={{ ...combatant, conditions, ...more }}
      onAim={vi.fn()} onUse={vi.fn()} onRecharge={vi.fn()} onLog={vi.fn()} onMove={vi.fn()}
      onHide={vi.fn()} onGrab={vi.fn()} onStance={vi.fn()} onEscapeGrapple={vi.fn()}
      running={false} onRefund={vi.fn()}
    />,
  );
  return screen.queryAllByRole('button').map((b) => b.textContent);
};

describe('a monster that cannot act', () => {
  it('is offered nothing while paralyzed, and told why', () => {
    expect(menu(['paralyzed'])).toEqual([]);
    expect(screen.getByText(/^Paralyzed: no actions/)).toBeTruthy();
  });

  it('can still walk when it is only incapacitated', () => {
    expect(menu(['incapacitated'])).toEqual(['Move']);
  });

  it('still rolls for its breath to come back', () => {
    expect(menu(['stunned'], { recharge: { 'Fire Breath': false } }, 'young-red-dragon'))
      .toEqual([expect.stringMatching(/Fire Breath.*: roll recharge/)]);
  });

  it('keeps its whole menu under a condition that leaves it its actions', () => {
    expect(menu(['poisoned'])).toEqual(expect.arrayContaining([expect.stringMatching(/^Attack/), 'Dodge']));
  });
});

/** §205: the spells an ability lists, with what is left of each. */
describe('a monster that casts', () => {
  it('opens its list, and says which slot is empty', () => {
    const monster = fixtureMonster('mage');
    const combatant = addMonster(emptyEncounter(), monster).combatants[0] as MonsterCombatant;
    const onSpell = vi.fn();
    const { container } = render(
      <MonsterCommandMenu
        monster={monster} combatant={{ ...combatant, usesSpent: { '5th-level slots': 1 } }}
        onAim={vi.fn()} onUse={vi.fn()} onRecharge={vi.fn()} onSpell={onSpell} running={false} onRefund={vi.fn()}
      />,
    );
    const press = (name: RegExp) => fireEvent.click(within(container).getByRole('button', { name }));
    press(/^Abilities/);
    press(/^Spellcasting/);
    const names = within(container).getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(expect.arrayContaining(['Fire Boltcantrip', 'Fireballlevel 33/3', 'Cone of Coldlevel 50/1']));
    // What it does with a reaction is asked for when there is something to react to.
    expect(names.join()).not.toMatch(/Counterspell|Shield/);
    expect((within(container).getByRole('button', { name: /^Cone of Cold/ }) as HTMLButtonElement).disabled).toBe(true);
    press(/^Fireball/);
    expect(onSpell).toHaveBeenCalledWith(expect.objectContaining({ name: 'Spellcasting' }), expect.objectContaining({ level: 3 }), 'actionSpent');
  });
});

/** §214: 5.2 puts a few spells behind a recharge. */
describe('a spell that recharges', () => {
  const from2024 = (id: string) => (fixture2024 as unknown as { records: Monster[] }).records.find((m) => m.id === `2024:${id}`)!;
  const show = (id: string, more: Partial<MonsterCombatant> = {}) => {
    const monster = from2024(id);
    const combatant = addMonster(emptyEncounter(), monster).combatants[0] as MonsterCombatant;
    const acts = { onSpell: vi.fn(), onUse: vi.fn() };
    const { container } = render(
      <MonsterCommandMenu
        monster={monster} combatant={{ ...combatant, ...more }} ruleset="2024" {...acts}
        onAim={vi.fn()} onRecharge={vi.fn()} running={false} onRefund={vi.fn()}
      />,
    );
    const press = (name: RegExp) => fireEvent.click(within(container).getByRole('button', { name }));
    press(/^Abilities/);
    return { ...acts, press, names: within(container).getAllByRole('button').map((b) => b.textContent) };
  };

  it('is cast like any other, for the bonus action the block says', () => {
    const { press, onSpell } = show('stone-golem');
    press(/^Slow/);
    press(/^Slow/);
    expect(onSpell).toHaveBeenCalledWith(expect.objectContaining({ name: 'Slow' }), expect.objectContaining({ level: 3 }), 'bonusActionSpent');
  });

  it('is rolled for once it is spent', () => {
    expect(show('stone-golem', { recharge: { Slow: false } }).names).toContain('Slow: roll recharge');
  });

  it('leaves a pit fiend its two Fireballs to do by hand', () => {
    const { press, onSpell, onUse } = show('pit-fiend');
    press(/^Hellfire Spellcasting/);
    expect(onUse).toHaveBeenCalled();
    expect(onSpell).not.toHaveBeenCalled();
  });
});

/** §207: 5.1's metallic dragons keep two breaths in one ability. */
describe('a dragon with two breaths', () => {
  it('offers each, resolves the one pressed, and spends them together', () => {
    const monster = fixtureMonster('adult-silver-dragon');
    const combatant = addMonster(emptyEncounter(), monster).combatants[0] as MonsterCombatant;
    const onCast = vi.fn();
    const onUse = vi.fn();
    const { container } = render(
      <MonsterCommandMenu
        monster={monster} combatant={combatant} onAim={vi.fn()} onUse={onUse} onCast={onCast}
        onRecharge={vi.fn()} running={false} onRefund={vi.fn()}
      />,
    );
    const press = (name: RegExp) => fireEvent.click(within(container).getByRole('button', { name }));
    press(/^Abilities/);
    expect(within(container).getByRole('button', { name: /^Paralyzing Breath/ })).toBeTruthy();
    press(/^Cold Breath/);
    expect(onCast).toHaveBeenCalledWith(expect.objectContaining({ label: 'Cold Breath', area: { shape: 'cone', feet: 60, self: true } }));
    expect(onUse).toHaveBeenCalledWith(expect.objectContaining({ name: 'Breath Weapons' }), expect.stringMatching(/Cold Breath — DC 20 CON, 13d8 cold/), 'actionSpent');
  });
});

/** §209: it hurts nobody, and it is still something to aim. */
it('aims a 2014 web with its other attacks, and not once it is spent', () => {
  const swings = (more: Partial<MonsterCombatant>) => {
    menu([], more, 'giant-spider');
    fireEvent.click(screen.getByRole('button', { name: /^Attack/ }));
    const web = screen.getByRole('button', { name: /^Web \+5/ }) as HTMLButtonElement;
    const { disabled } = web;
    cleanup();
    return disabled;
  };
  expect(swings({})).toBe(false);
  expect(swings({ recharge: { Web: false } })).toBe(true);
});
